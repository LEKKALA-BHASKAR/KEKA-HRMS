/**
 * Staffing arithmetic, kept pure so every number on a placement, timesheet,
 * invoice or commission statement can be tested on its own.
 *
 * Vocabulary (as staffing firms use it):
 * - pay rate: what the temp earns per unit (hour or day);
 * - bill rate: what the client is charged per unit;
 * - mark-up: bill − pay, and mark-up % = (bill − pay) / pay;
 * - burden: the employer's on-costs on pay (PF, ESI, gratuity, insurance…),
 *   as a % of pay, plus any other fixed cost per unit;
 * - gross margin (GM): bill − (pay × (1 + burden) + other cost);
 * - spread: GM × units worked;
 * - commission: GM × commission % (of GM), split between the recruiter and
 *   the account manager.
 * Money is rounded to the paisa only where it is shown or stored.
 */

export type RateUnit = "HOUR" | "DAY";
export type CredentialState = "OK" | "EXPIRING" | "EXPIRED" | "MISSING" | "UNVERIFIED";

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export interface PlacementEconomics {
  payRate: number;
  billRate: number;
  burdenPct: number;
  otherCost?: number;
}

export interface Margin {
  markup: number;
  markupPct: number | null;
  costPerUnit: number;
  marginPerUnit: number;
  marginPct: number | null;
}

/** Mark-up and gross margin per unit for a pay and bill rate. */
export function margin({ payRate, billRate, burdenPct, otherCost = 0 }: PlacementEconomics): Margin {
  const costPerUnit = payRate * (1 + burdenPct / 100) + otherCost;
  const marginPerUnit = billRate - costPerUnit;
  return {
    markup: round2(billRate - payRate),
    markupPct: payRate > 0 ? round2(((billRate - payRate) / payRate) * 100) : null,
    costPerUnit: round2(costPerUnit),
    marginPerUnit: round2(marginPerUnit),
    marginPct: billRate > 0 ? round2((marginPerUnit / billRate) * 100) : null,
  };
}

/** The bill rate that gives a target mark-up % on a pay rate. */
export function billForMarkup(payRate: number, markupPct: number): number {
  return round2(payRate * (1 + markupPct / 100));
}

// ---- Time --------------------------------------------------------------------------------

export interface OvertimeRule {
  /** Units in a week above which the rest is overtime (India: 48 hours under the Factories Act). */
  otAfter: number;
  otPayMultiplier: number;
  otBillMultiplier: number;
}

/** Validates seven daily entries (Mon..Sun): each 0–24 hours (or 0–1 day), quarter-unit steps. */
export function validateDays(days: number[], unit: RateUnit): string | null {
  if (days.length !== 7) return "Enter one figure for each day of the week.";
  const max = unit === "DAY" ? 1 : 24;
  for (const d of days) {
    if (!Number.isFinite(d) || d < 0) return "Time cannot be negative.";
    if (d > max) return unit === "DAY" ? "A day cannot be more than 1." : "A day cannot have more than 24 hours.";
    if (Math.abs(d * 4 - Math.round(d * 4)) > 1e-9) return "Use quarter steps (0.25).";
  }
  return null;
}

export interface TimesheetTotals {
  units: number;
  regular: number;
  overtime: number;
  pay: number;
  bill: number;
  cost: number;
  spread: number;
}

/**
 * A week's money: units over the threshold are overtime, paid and billed at
 * their multipliers; cost adds the burden on all pay and the other cost per
 * unit; spread is what is left for the firm.
 */
export function timesheetTotals(days: number[], rates: PlacementEconomics, unit: RateUnit, rule: OvertimeRule): TimesheetTotals {
  const units = days.reduce((a, d) => a + d, 0);
  // Overtime is counted in hours only; day-rated placements have none.
  const overtime = unit === "HOUR" ? Math.max(0, units - rule.otAfter) : 0;
  const regular = units - overtime;
  const pay = regular * rates.payRate + overtime * rates.payRate * rule.otPayMultiplier;
  const bill = regular * rates.billRate + overtime * rates.billRate * rule.otBillMultiplier;
  const cost = pay * (1 + rates.burdenPct / 100) + units * (rates.otherCost ?? 0);
  return { units: round2(units), regular: round2(regular), overtime: round2(overtime), pay: round2(pay), bill: round2(bill), cost: round2(cost), spread: round2(bill - cost) };
}

/** The Monday (UTC date) of the week containing a date. */
export function staffWeekStart(d: Date): Date {
  const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dow = (x.getUTCDay() + 6) % 7;
  x.setUTCDate(x.getUTCDate() - dow);
  return x;
}

/** The rate in force on a day: the latest row whose effective date is on or before it. */
export function staffRateOn<T extends { effectiveFrom: Date }>(rates: T[], day: Date): T | null {
  let best: T | null = null;
  for (const r of rates) if (r.effectiveFrom.getTime() <= day.getTime() && (!best || r.effectiveFrom > best.effectiveFrom)) best = r;
  return best;
}

// ---- Commission and fees -----------------------------------------------------------------

export interface Commission { total: number; recruiter: number; sales: number }

/** Commission on a spread: commission % of the margin, split recruiter / account manager. */
export function commission(spread: number, commissionPct: number, recruiterSplitPct: number): Commission {
  const total = Math.max(0, spread) * (commissionPct / 100);
  const recruiter = total * (recruiterSplitPct / 100);
  return { total: round2(total), recruiter: round2(recruiter), sales: round2(total - recruiter) };
}

/** A permanent placement's fee: a % of the first-year salary. */
export function permFee(annualSalary: number, feePct: number): number {
  return round2(annualSalary * (feePct / 100));
}

// ---- Invoices ----------------------------------------------------------------------------

export interface InvoiceLineInput { amount: number }
export interface InvoiceTotals { subtotal: number; tax: number; total: number }

export function invoiceTotals(lines: InvoiceLineInput[], taxPct: number): InvoiceTotals {
  const subtotal = round2(lines.reduce((a, l) => a + l.amount, 0));
  const tax = round2(subtotal * (taxPct / 100));
  return { subtotal, tax, total: round2(subtotal + tax) };
}

export function invoiceNumber(prefix: string, n: number): string {
  return `${prefix}-${String(n).padStart(4, "0")}`;
}

// ---- Credentials -------------------------------------------------------------------------

export interface CredentialHeld { name: string; expiresOn: Date | null; verified: boolean }
export interface CredentialCheck { name: string; state: CredentialState; expiresOn: Date | null }

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

/**
 * Each required credential against what the candidate holds, as of a day and
 * through to the placement's end: missing, unverified, expired, expiring
 * before the assignment ends (or within 30 days for open-ended ones), or OK.
 */
export function checkCredentials(required: string[], held: CredentialHeld[], asOf: Date, until: Date | null): CredentialCheck[] {
  const horizon = until ?? new Date(asOf.getTime() + 30 * 86_400_000);
  return required.map((name) => {
    const matches = held.filter((h) => norm(h.name) === norm(name));
    if (!matches.length) return { name, state: "MISSING", expiresOn: null };
    // The one that lasts longest wins (a renewed certificate replaces the old).
    const best = matches.sort((a, b) => (b.expiresOn?.getTime() ?? Infinity) - (a.expiresOn?.getTime() ?? Infinity))[0];
    if (!best.verified) return { name, state: "UNVERIFIED", expiresOn: best.expiresOn };
    if (best.expiresOn && best.expiresOn.getTime() < asOf.getTime()) return { name, state: "EXPIRED", expiresOn: best.expiresOn };
    if (best.expiresOn && best.expiresOn.getTime() < horizon.getTime()) return { name, state: "EXPIRING", expiresOn: best.expiresOn };
    return { name, state: "OK", expiresOn: best.expiresOn };
  });
}

/** Can the temp start or keep working? Only when nothing is missing, unverified or expired. */
export function credentialsClear(checks: CredentialCheck[]): boolean {
  return checks.every((c) => c.state === "OK" || c.state === "EXPIRING");
}

// ---- Matching ----------------------------------------------------------------------------

export interface MatchJob { skills: string[]; city: string | null; isRemote: boolean; minExperience: number | null; maxExperience: number | null; startDate: Date | null }
export interface MatchCandidate { skills: string[]; city: string | null; experience: number | null; availableFrom: Date | null }
export interface MatchResult { score: number; matchedSkills: string[]; missingSkills: string[]; reasons: string[] }

const SKILL_ALIASES: Record<string, string> = {
  js: "javascript", "node.js": "node", nodejs: "node", reactjs: "react", "react.js": "react", ts: "typescript",
  "ms excel": "excel", "microsoft excel": "excel", k8s: "kubernetes", postgresql: "postgres", golang: "go",
};
export function normaliseSkill(s: string): string {
  const k = norm(s);
  return SKILL_ALIASES[k] ?? k;
}

/**
 * How well a candidate fits a job order, 0–100, with the reasons:
 * skills 60 (share of the job's skills the candidate has), location 15
 * (same city, or the job is remote), experience 15 (inside the range is
 * full marks, losing 5 per year outside it), availability 10 (free by the
 * start date, or within a fortnight of it for half).
 */
export function matchScore(job: MatchJob, c: MatchCandidate): MatchResult {
  const want = [...new Set(job.skills.map(normaliseSkill).filter(Boolean))];
  const have = new Set(c.skills.map(normaliseSkill));
  const matchedSkills = want.filter((s) => have.has(s));
  const missingSkills = want.filter((s) => !have.has(s));
  const reasons: string[] = [];

  const skills = want.length ? (matchedSkills.length / want.length) * 60 : 30;
  if (want.length) reasons.push(`${matchedSkills.length} of ${want.length} skills`);

  let location = 0;
  if (job.isRemote) { location = 15; reasons.push("remote role"); }
  else if (job.city && c.city && norm(job.city) === norm(c.city)) { location = 15; reasons.push(`in ${c.city}`); }
  else if (!job.city) location = 8;

  let experience = 8;
  if (c.experience !== null && (job.minExperience !== null || job.maxExperience !== null)) {
    const lo = job.minExperience ?? 0, hi = job.maxExperience ?? Infinity;
    const off = c.experience < lo ? lo - c.experience : c.experience > hi ? c.experience - hi : 0;
    experience = Math.max(0, 15 - off * 5);
    reasons.push(off === 0 ? `${c.experience} yrs fits` : `${c.experience} yrs (${off} outside range)`);
  }

  let availability = 5;
  if (job.startDate && c.availableFrom) {
    const late = (c.availableFrom.getTime() - job.startDate.getTime()) / 86_400_000;
    availability = late <= 0 ? 10 : late <= 14 ? 5 : 0;
    reasons.push(late <= 0 ? "available by start" : `available ${Math.ceil(late)} days after start`);
  } else if (job.startDate && !c.availableFrom) availability = 10;

  return { score: Math.round(skills + location + experience + availability), matchedSkills, missingSkills, reasons };
}

// ---- Redeployment ------------------------------------------------------------------------

/** Days from a day to an end date (negative once it has passed). */
export function staffDaysUntil(end: Date, from: Date): number {
  const a = Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate());
  const b = Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate());
  return Math.round((b - a) / 86_400_000);
}

/** An assignment is "ending soon" inside the window (Bullhorn's default is six weeks). */
export function endingSoon(end: Date | null, today: Date, windowDays: number): boolean {
  if (!end) return false;
  const d = staffDaysUntil(end, today);
  return d >= 0 && d <= windowDays;
}

/**
 * Redeployment rate: of the assignments that ended, how many temps started
 * another placement within `withinDays` of the end.
 */
export function redeploymentRate(ended: Array<{ candidateId: string; endDate: Date }>, starts: Array<{ candidateId: string; startDate: Date }>, withinDays = 30): number | null {
  if (!ended.length) return null;
  let redeployed = 0;
  for (const e of ended) {
    const next = starts.some((s) => s.candidateId === e.candidateId && s.startDate.getTime() > e.endDate.getTime() && staffDaysUntil(s.startDate, e.endDate) <= withinDays);
    if (next) redeployed++;
  }
  return round2((redeployed / ended.length) * 100);
}

/** Fill rate: openings filled by a placement, over all openings. */
export function fillRate(openings: number, filled: number): number | null {
  return openings > 0 ? round2((Math.min(filled, openings) / openings) * 100) : null;
}
