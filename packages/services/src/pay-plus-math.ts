/**
 * Arithmetic for the pay features taken from Gusto and ADP, kept pure so
 * each rule is tested on its own:
 * - earned wage access: how much of this month's earned net pay can be
 *   drawn early;
 * - pay splits / savings goals: dividing net pay across bank accounts;
 * - wage garnishments: what a court order may take, under the Code of
 *   Civil Procedure, s.60(1)(i) (first ₹1,000 and two-thirds of the rest
 *   are protected; a maintenance order may take up to one-third);
 * - payroll giving: the employer's match within its monthly cap;
 * - the "safe to pay" cash check;
 * - market pay benchmarks: compa-ratio and position in the market range.
 */

export const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const floorRupee = (n: number) => Math.floor(n + 1e-9);

// ---- Earned wage access ------------------------------------------------------------------

export interface EwaInput {
  /** Typical monthly net pay (the last finalised payslip's). */
  monthlyNet: number;
  daysInMonth: number;
  /** Days of the month completed so far (yesterday and before). */
  daysElapsed: number;
  /** Unpaid days so far (absent, loss of pay). */
  unpaidDays: number;
  maxPct: number;
  /** Already drawn (or waiting) this month, including fees. */
  alreadyTaken: number;
}

export interface EwaQuote { earned: number; limit: number; available: number }

/** Earned so far = net × (worked days / days in month); up to maxPct of it, less what is already taken, in whole rupees. */
export function ewaQuote(i: EwaInput): EwaQuote {
  const worked = Math.max(0, Math.min(i.daysInMonth, i.daysElapsed) - Math.max(0, i.unpaidDays));
  const earned = i.daysInMonth > 0 ? r2((i.monthlyNet * worked) / i.daysInMonth) : 0;
  const limit = floorRupee((earned * Math.max(0, Math.min(100, i.maxPct))) / 100);
  return { earned, limit, available: Math.max(0, floorRupee(limit - i.alreadyTaken)) };
}

// ---- Pay splits ---------------------------------------------------------------------------

export interface SplitRule { id: string; kind: "FIXED" | "PERCENT"; value: number; priority: number }
export interface Allocation { splitId: string | null; amount: number }

/**
 * Divide net pay: fixed amounts first (in priority order, each capped by
 * what is left), then percentages of the whole net (capped likewise), and
 * whatever remains goes to the primary account (splitId null). Paise are
 * kept exact: the allocations always add up to the net.
 */
export function splitPay(net: number, rules: SplitRule[]): Allocation[] {
  let left = r2(net);
  const out: Allocation[] = [];
  const ordered = [...rules].sort((a, b) => (a.kind === b.kind ? a.priority - b.priority : a.kind === "FIXED" ? -1 : 1));
  for (const r of ordered) {
    if (left <= 0) break;
    const want = r.kind === "FIXED" ? r.value : (net * r.value) / 100;
    const amt = r2(Math.min(left, Math.max(0, want)));
    if (amt > 0) { out.push({ splitId: r.id, amount: amt }); left = r2(left - amt); }
  }
  if (left > 0 || out.length === 0) out.push({ splitId: null, amount: left });
  return out;
}

export function checkSplits(rules: Array<{ kind: "FIXED" | "PERCENT"; value: number }>): string | null {
  if (rules.length > 5) return "Up to five splits.";
  for (const r of rules) {
    if (!(r.value > 0)) return "Each split needs an amount or percentage above zero.";
    if (r.kind === "PERCENT" && r.value > 100) return "A percentage cannot be over 100.";
  }
  const pct = rules.filter((r) => r.kind === "PERCENT").reduce((a, r) => a + r.value, 0);
  if (pct > 100) return "Percentages add up to more than 100.";
  return null;
}

// ---- Garnishments -------------------------------------------------------------------------

export type GarnishmentKindKey = "ATTACHMENT" | "MAINTENANCE" | "TAX_RECOVERY" | "OTHER";

/**
 * What a kind of order may take from a month's net salary.
 * CPC s.60(1)(i): the first ₹1,000 and two-thirds of the remainder are
 * protected, so (net − 1,000) / 3 is attachable. A maintenance decree may
 * take one-third of the salary (s.60(1)(ia)).
 */
export function attachableLimit(net: number, kind: GarnishmentKindKey): number {
  if (net <= 0) return 0;
  if (kind === "MAINTENANCE") return floorRupee(net / 3);
  return floorRupee(Math.max(0, net - 1000) / 3);
}

export interface GarnishmentOrder {
  id: string; kind: GarnishmentKindKey; priority: number;
  monthlyAmount: number | null; percentOfNet: number | null;
  /** Left to recover; null for open-ended (maintenance) orders. */
  remaining: number | null;
}
export interface GarnishmentTake { id: string; amount: number; capped: boolean }

/**
 * This month's deduction for each order. Maintenance first, then by
 * priority. Each order takes its instalment (fixed or % of net), never
 * more than what is left on it, and all orders together never take more
 * than the larger of the two legal limits; other orders only get what the
 * general limit still allows once maintenance has been taken.
 */
export function garnishmentTakes(net: number, orders: GarnishmentOrder[]): GarnishmentTake[] {
  const general = attachableLimit(net, "ATTACHMENT");
  const maintenance = attachableLimit(net, "MAINTENANCE");
  const hasMaint = orders.some((o) => o.kind === "MAINTENANCE");
  let total = hasMaint ? Math.max(general, maintenance) : general;
  let generalLeft = general;
  const sorted = [...orders].sort((a, b) => (a.kind === "MAINTENANCE" ? 0 : 1) - (b.kind === "MAINTENANCE" ? 0 : 1) || a.priority - b.priority);
  return sorted.map((o) => {
    const ask = o.monthlyAmount ?? (o.percentOfNet !== null ? (net * o.percentOfNet) / 100 : 0);
    let amt = floorRupee(Math.max(0, ask));
    if (o.remaining !== null) amt = Math.min(amt, floorRupee(o.remaining));
    const cap = o.kind === "MAINTENANCE" ? total : Math.min(total, generalLeft);
    const capped = amt > cap;
    amt = Math.max(0, Math.min(amt, cap));
    total -= amt;
    // Everything taken counts against the general limit, so other orders only get
    // what the general rule would still allow after maintenance (the protective reading).
    generalLeft = Math.max(0, generalLeft - amt);
    return { id: o.id, amount: amt, capped };
  });
}

// ---- Payroll giving -----------------------------------------------------------------------

/** The employer's match on a gift: matchPct of it, within what is left of the monthly cap (0 = no cap). */
export function givingMatch(amount: number, matchPct: number, capLeft: number | null): number {
  const m = (Math.max(0, amount) * Math.max(0, matchPct)) / 100;
  return r2(capLeft === null ? m : Math.max(0, Math.min(m, capLeft)));
}

// ---- Safe to pay --------------------------------------------------------------------------

export type SafeToPay = "HIGH" | "MEDIUM" | "LOW";

/** Cash on hand less bills due, against the payroll's need: HIGH at 1.25× cover or more, MEDIUM at 1×, else LOW. */
export function safeToPay(balance: number, bills: number, need: number): { status: SafeToPay; cover: number | null; shortfall: number } {
  const free = balance - bills;
  if (need <= 0) return { status: "HIGH", cover: null, shortfall: 0 };
  const cover = r2(free / need);
  return { status: cover >= 1.25 ? "HIGH" : cover >= 1 ? "MEDIUM" : "LOW", cover, shortfall: r2(Math.max(0, need - free)) };
}

// ---- Benchmarks ---------------------------------------------------------------------------

export type BenchmarkBand = "BELOW_P25" | "P25_P50" | "P50_P75" | "P75_P90" | "ABOVE_P90";
export interface MarketRange { p25: number; p50: number; p75: number; p90: number }

export function marketCompaRatio(pay: number, p50: number): number | null {
  return p50 > 0 ? r2(pay / p50) : null;
}

export function benchmarkBand(pay: number, m: MarketRange): BenchmarkBand {
  if (pay < m.p25) return "BELOW_P25";
  if (pay < m.p50) return "P25_P50";
  if (pay < m.p75) return "P50_P75";
  if (pay <= m.p90) return "P75_P90";
  return "ABOVE_P90";
}

export interface BenchmarkRow extends MarketRange { jobTitle: string; city: string | null }

/**
 * Market data from a survey export, one role per line:
 * job title, city (blank = all), p25, p50, p75, p90 — annual rupees.
 * A header line is skipped; bad lines are reported, not guessed at.
 */
export function parseBenchmarkCsv(text: string): { rows: BenchmarkRow[]; errors: string[] } {
  const rows: BenchmarkRow[] = [];
  const errors: string[] = [];
  const lines = text.replace(/^﻿/, "").split(/\r?\n/);
  lines.forEach((raw, i) => {
    const line = raw.trim();
    if (!line) return;
    const cells = splitCsv(line);
    if (i === 0 && /title/i.test(cells[0] ?? "")) return;
    if (cells.length < 6) { errors.push(`Line ${i + 1}: expected 6 columns (title, city, p25, p50, p75, p90).`); return; }
    const [title, city, ...nums] = cells;
    const v = nums.slice(0, 4).map((x) => Number(x.replace(/[₹,\s]/g, "")));
    if (!title.trim()) { errors.push(`Line ${i + 1}: job title is empty.`); return; }
    if (v.some((x) => !Number.isFinite(x) || x <= 0)) { errors.push(`Line ${i + 1}: percentiles must be positive numbers.`); return; }
    if (!(v[0] <= v[1] && v[1] <= v[2] && v[2] <= v[3])) { errors.push(`Line ${i + 1}: percentiles must rise from p25 to p90.`); return; }
    rows.push({ jobTitle: title.trim(), city: city.trim() || null, p25: v[0], p50: v[1], p75: v[2], p90: v[3] });
  });
  return { rows, errors };
}

function splitCsv(line: string): string[] {
  const out: string[] = [];
  let cur = "", q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') { if (q && line[i + 1] === '"') { cur += '"'; i++; } else q = !q; }
    else if (ch === "," && !q) { out.push(cur); cur = ""; }
    else cur += ch;
  }
  out.push(cur);
  return out.map((c) => c.trim());
}

const normTitle = (s: string) => s.toLowerCase().replace(/\b(sr|senior)\b\.?/g, "senior").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();

/** The market row for a role: same title in the same city first, then the title across all cities. */
export function findBenchmark<T extends BenchmarkRow>(rows: T[], jobTitle: string | null, city: string | null): T | null {
  if (!jobTitle) return null;
  const t = normTitle(jobTitle);
  const same = rows.filter((r) => normTitle(r.jobTitle) === t);
  return same.find((r) => r.city && city && r.city.toLowerCase() === city.toLowerCase()) ?? same.find((r) => !r.city) ?? null;
}

// ---- Employment verification -------------------------------------------------------------

/** An income band for verifiers who should not see the exact salary. */
export function incomeBand(annual: number): string {
  const bands = [3, 5, 7.5, 10, 15, 20, 30, 50, 75, 100];
  const lakh = annual / 100_000;
  let lo = 0;
  for (const b of bands) {
    if (lakh < b) return lo === 0 ? `Up to ₹${b} lakh a year` : `₹${lo}–${b} lakh a year`;
    lo = b;
  }
  return "Over ₹1 crore a year";
}
