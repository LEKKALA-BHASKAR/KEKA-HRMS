/**
 * The Compliance Hub's rules for Indian employers, kept pure and tested:
 * - which labour laws start to apply as headcount grows (per legal entity,
 *   per state, per workplace), with an "approaching" warning two people
 *   before a threshold;
 * - the statutory calendar: PF and ESI (15th), TDS (7th; 30 April for
 *   March), Form 24Q quarterly returns, Form 16, Professional Tax by state,
 *   Labour Welfare Fund, the statutory bonus deadline;
 * - the final-settlement deadline under the Code on Wages, 2019, s.17(2):
 *   wages of someone who leaves are due within two working days.
 * Thresholds follow the Acts and the 2020 Labour Codes as commonly applied;
 * each finding names its law so HR can check it.
 */

export type Severity = "danger" | "warning" | "info" | "ok";

export interface ThresholdRule {
  key: string;
  law: string;
  scope: "ENTITY" | "WORKPLACE" | "CONTRACT";
  threshold: number;
  /** What applies once the threshold is reached. */
  requirement: string;
  /** How BOSS HR can tell it is done (or null when HR must confirm it). */
  check: "PF_REGISTRATION" | "ESI_REGISTRATION" | null;
}

export const THRESHOLD_RULES: ThresholdRule[] = [
  { key: "EPF", law: "EPF & MP Act, 1952 (s.1(3)) / Code on Social Security", scope: "ENTITY", threshold: 20, requirement: "Register with EPFO and deduct and pay PF every month.", check: "PF_REGISTRATION" },
  { key: "ESI", law: "ESI Act, 1948 (s.1(5)) / Code on Social Security", scope: "ENTITY", threshold: 10, requirement: "Register with ESIC; cover employees earning up to ₹21,000 a month.", check: "ESI_REGISTRATION" },
  { key: "GRATUITY", law: "Payment of Gratuity Act, 1972 (s.1(3))", scope: "ENTITY", threshold: 10, requirement: "Gratuity is payable after 5 years' service; collect Form F nominations and provide for it.", check: null },
  { key: "BONUS", law: "Payment of Bonus Act, 1965 (s.1(3))", scope: "ENTITY", threshold: 20, requirement: "Pay a statutory bonus (8.33%–20%) to employees earning up to ₹21,000 a month, within 8 months of the year end.", check: null },
  { key: "APPRENTICES", law: "Apprentices Act, 1961 (s.8)", scope: "ENTITY", threshold: 30, requirement: "Engage apprentices at 2.5%–15% of the workforce.", check: null },
  { key: "STANDING_ORDERS", law: "Industrial Relations Code, 2020 (s.28)", scope: "ENTITY", threshold: 300, requirement: "Prepare and certify standing orders on conditions of employment.", check: null },
  { key: "POSH_IC", law: "POSH Act, 2013 (s.4)", scope: "WORKPLACE", threshold: 10, requirement: "Constitute an Internal Committee at this workplace and display its details.", check: null },
  { key: "CRECHE", law: "Maternity Benefit Act, 1961 (s.11A)", scope: "WORKPLACE", threshold: 50, requirement: "Provide a crèche facility (own or shared) within a prescribed distance.", check: null },
  { key: "CONTRACT_LABOUR", law: "OSH Code, 2020 (s.45) / CLRA Act, 1970", scope: "CONTRACT", threshold: 50, requirement: "Register as principal employer; contractors need a licence.", check: null },
];

export interface ThresholdFinding { rule: ThresholdRule; unit: string; headcount: number; status: "APPLIES" | "APPROACHING"; done: boolean | null }

/** Each rule against each unit's headcount: applies at or over, approaching within two. */
export function thresholdFindings(rules: ThresholdRule[], units: Array<{ scope: ThresholdRule["scope"]; unit: string; headcount: number; facts?: Partial<Record<NonNullable<ThresholdRule["check"]>, boolean>> }>): ThresholdFinding[] {
  const out: ThresholdFinding[] = [];
  for (const r of rules) {
    for (const u of units.filter((x) => x.scope === r.scope)) {
      if (u.headcount >= r.threshold) out.push({ rule: r, unit: u.unit, headcount: u.headcount, status: "APPLIES", done: r.check ? !!u.facts?.[r.check] : null });
      else if (u.headcount >= r.threshold - 2) out.push({ rule: r, unit: u.unit, headcount: u.headcount, status: "APPROACHING", done: null });
    }
  }
  return out;
}

// ---- Calendar ------------------------------------------------------------------------

export type DueKind = "PF" | "ESI" | "TDS" | "24Q" | "FORM16" | "PT" | "LWF" | "BONUS";
export interface DueItem { key: string; kind: DueKind; title: string; due: Date; period: string; state?: string }

const d = (y: number, m: number, day: number) => new Date(Date.UTC(y, m - 1, day));
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const MONTH = ["", "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const next = (y: number, m: number) => (m === 12 ? { y: y + 1, m: 1 } : { y, m: m + 1 });

/** Professional Tax due dates by state, for a salary month (simplified to each state's rule). */
export function ptDue(state: string, y: number, m: number): Date | null {
  const n = next(y, m);
  switch (state) {
    case "KA": return d(n.y, n.m, 20);
    case "MH": return d(y, m, lastDay(y, m));
    case "WB": return d(n.y, n.m, 21);
    case "AP": case "TS": return d(n.y, n.m, 10);
    case "GJ": return d(n.y, n.m, 15);
    case "MP": return d(n.y, n.m, 10);
    case "TN": return m === 9 ? d(y, 9, 30) : m === 3 ? d(y, 3, 31) : null; // half-yearly
    default: return null;
  }
}

/** Every statutory due date falling in [from, to], for the given states. */
export function statutoryCalendar(from: Date, to: Date, opts: { pf: boolean; esi: boolean; bonus: boolean; ptStates: string[]; lwfStates: string[] }): DueItem[] {
  const items: DueItem[] = [];
  // Salary months whose deadlines can land in the window.
  for (let t = Date.UTC(from.getUTCFullYear(), from.getUTCMonth() - 2, 1); t <= to.getTime(); t = Date.UTC(new Date(t).getUTCFullYear(), new Date(t).getUTCMonth() + 1, 1)) {
    const y = new Date(t).getUTCFullYear(), m = new Date(t).getUTCMonth() + 1;
    const n = next(y, m);
    const label = `${MONTH[m]} ${y}`;
    if (opts.pf) items.push({ key: `PF-${y}-${m}`, kind: "PF", title: "PF challan and ECR", due: d(n.y, n.m, 15), period: label });
    if (opts.esi) items.push({ key: `ESI-${y}-${m}`, kind: "ESI", title: "ESI contribution", due: d(n.y, n.m, 15), period: label });
    items.push({ key: `TDS-${y}-${m}`, kind: "TDS", title: "TDS deposit (salaries)", due: m === 3 ? d(y, 4, 30) : d(n.y, n.m, 7), period: label });
    for (const s of opts.ptStates) {
      const due = ptDue(s, y, m);
      if (due) items.push({ key: `PT-${s}-${y}-${m}`, kind: "PT", title: `Professional Tax — ${s}`, due, period: s === "TN" ? `half-year to ${label}` : label, state: s });
    }
  }
  for (let y = from.getUTCFullYear() - 1; y <= to.getUTCFullYear() + 1; y++) {
    // Form 24Q: Q1 Apr–Jun → 31 Jul, Q2 → 31 Oct, Q3 → 31 Jan (next year), Q4 → 31 May (next year).
    items.push({ key: `24Q-${y}-1`, kind: "24Q", title: "Form 24Q, Q1", due: d(y, 7, 31), period: `Apr–Jun ${y}` });
    items.push({ key: `24Q-${y}-2`, kind: "24Q", title: "Form 24Q, Q2", due: d(y, 10, 31), period: `Jul–Sep ${y}` });
    items.push({ key: `24Q-${y}-3`, kind: "24Q", title: "Form 24Q, Q3", due: d(y + 1, 1, 31), period: `Oct–Dec ${y}` });
    items.push({ key: `24Q-${y}-4`, kind: "24Q", title: "Form 24Q, Q4", due: d(y + 1, 5, 31), period: `Jan–Mar ${y + 1}` });
    items.push({ key: `FORM16-${y}`, kind: "FORM16", title: "Form 16 to employees", due: d(y + 1, 6, 15), period: `FY ${y}–${String(y + 1).slice(-2)}` });
    if (opts.bonus) items.push({ key: `BONUS-${y}`, kind: "BONUS", title: "Statutory bonus paid", due: d(y + 1, 11, 30), period: `FY ${y}–${String(y + 1).slice(-2)}` });
    for (const s of opts.lwfStates) {
      if (s === "MH") { items.push({ key: `LWF-MH-${y}-6`, kind: "LWF", title: "Labour Welfare Fund — MH", due: d(y, 7, 15), period: `Jan–Jun ${y}`, state: s }); items.push({ key: `LWF-MH-${y}-12`, kind: "LWF", title: "Labour Welfare Fund — MH", due: d(y + 1, 1, 15), period: `Jul–Dec ${y}`, state: s }); }
      if (s === "KA") items.push({ key: `LWF-KA-${y}`, kind: "LWF", title: "Labour Welfare Fund — KA", due: d(y + 1, 1, 15), period: `${y}`, state: s });
      if (s === "TN") items.push({ key: `LWF-TN-${y}`, kind: "LWF", title: "Labour Welfare Fund — TN", due: d(y + 1, 1, 31), period: `${y}`, state: s });
    }
  }
  return items.filter((i) => i.due >= from && i.due <= to).sort((a, b) => a.due.getTime() - b.due.getTime() || a.title.localeCompare(b.title));
}

/** How urgent a not-yet-done due item is today. */
export function dueSeverity(due: Date, today: Date, done: boolean): Severity {
  if (done) return "ok";
  const days = Math.round((due.getTime() - today.getTime()) / 86_400_000);
  if (days < 0) return "danger";
  if (days <= 3) return "warning";
  return "info";
}

// ---- Final settlement ------------------------------------------------------------------

/** Adds working days (Mon–Sat; Sundays and the given holidays skipped). */
export function addWorkingDays(start: Date, days: number, holidays: Set<string> = new Set()): Date {
  const x = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate()));
  let left = days;
  while (left > 0) {
    x.setUTCDate(x.getUTCDate() + 1);
    if (x.getUTCDay() === 0 || holidays.has(x.toISOString().slice(0, 10))) continue;
    left--;
  }
  return x;
}

/** The Code on Wages deadline: two working days after the last working day. */
export function finalSettlementDue(lastWorkingDay: Date, holidays?: Set<string>): Date {
  return addWorkingDays(lastWorkingDay, 2, holidays);
}
