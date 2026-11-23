/**
 * Labour planning (ADP Workforce Manager), pure and tested:
 * - demand forecast: each day from the same weekday in recent weeks
 *   (recent weeks weigh more), adjusted by the last four weeks' trend, with
 *   an 80% range;
 * - required headcount: forecast volume ÷ (units one person handles an hour
 *   × shift hours), within the staffing rule's minimum and maximum;
 * - auto-schedule: fills minimums first, then the forecast while the labour
 *   budget allows, fairly (fewest days first), honouring leave, existing
 *   assignments, preferences, one day off in seven and 48 hours a week
 *   (Factories Act ss. 51–52), rest between shifts and night limits.
 */

const DAY = 86_400_000;
const r2 = (n: number) => Math.round(n * 100) / 100;
const dayNum = (iso: string) => Math.floor(Date.parse(`${iso}T00:00:00Z`) / DAY);
const isoOf = (n: number) => new Date(n * DAY).toISOString().slice(0, 10);
const weekday = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay();
/** Monday-start week key. */
const weekKey = (iso: string) => { const n = dayNum(iso); return isoOf(n - ((weekday(iso) + 6) % 7)); };

// ---- Forecast ---------------------------------------------------------------------------

export interface VolumePoint { date: string; volume: number }
export interface ForecastPoint { date: string; volume: number; low: number; high: number; basis: number }

/** Trend factor: last 28 days ÷ the 28 before, kept within 0.8–1.25; 1 without enough history. */
export function volumeTrend(history: VolumePoint[]): number {
  if (!history.length) return 1;
  const last = Math.max(...history.map((h) => dayNum(h.date)));
  const sum = (from: number, to: number) => history.filter((h) => { const n = dayNum(h.date); return n > from && n <= to; });
  const recent = sum(last - 28, last), prior = sum(last - 56, last - 28);
  if (recent.length < 14 || prior.length < 14) return 1;
  const a = recent.reduce((s, h) => s + h.volume, 0) / recent.length, b = prior.reduce((s, h) => s + h.volume, 0) / prior.length;
  if (b <= 0) return 1;
  return Math.min(1.25, Math.max(0.8, a / b));
}

export function forecastDemand(history: VolumePoint[], dates: string[], weeks = 8): ForecastPoint[] {
  const byDay = new Map(history.filter((h) => Number.isFinite(h.volume) && h.volume >= 0).map((h) => [dayNum(h.date), h.volume]));
  const trend = volumeTrend(history);
  const lastActual = history.length ? Math.max(...history.map((h) => dayNum(h.date))) : -Infinity;
  const recentMean = (() => { const v = [...byDay.entries()].filter(([n]) => n > lastActual - 28).map(([, x]) => x); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0; })();
  return dates.map((date) => {
    const n = dayNum(date);
    const obs: Array<{ v: number; w: number }> = [];
    // Same weekday, stepping back a week at a time from the last actual.
    let k = 0;
    for (let m = n - 7; obs.length < weeks && m > n - 7 * (weeks + 8); m -= 7) {
      if (m > lastActual) continue;
      const v = byDay.get(m);
      if (v !== undefined) obs.push({ v, w: 0.8 ** k });
      k++;
    }
    if (!obs.length) { const v = Math.round(recentMean * trend); return { date, volume: v, low: v, high: v, basis: 0 }; }
    const W = obs.reduce((s, o) => s + o.w, 0);
    const mean = obs.reduce((s, o) => s + o.v * o.w, 0) / W;
    const sd = Math.sqrt(obs.reduce((s, o) => s + o.w * (o.v - mean) ** 2, 0) / W);
    const f = mean * trend;
    return { date, volume: Math.round(f), low: Math.max(0, Math.round(f - 1.28 * sd)), high: Math.round(f + 1.28 * sd), basis: obs.length };
  });
}

/** People needed on a shift for a volume, at a productivity standard (units per person-hour). */
export function requiredHeadcount(volume: number, unitsPerStaffHour: number, shiftHours: number): number {
  if (!(unitsPerStaffHour > 0) || !(shiftHours > 0) || !(volume > 0)) return 0;
  return Math.ceil(volume / (unitsPerStaffHour * shiftHours) - 1e-9);
}

/** The target for a shift-day: the forecast need, never below the rule's minimum or above its maximum. */
export function shiftTarget(forecastNeed: number, min: number, max: number | null): number {
  const t = Math.max(min, forecastNeed);
  return max !== null && max >= min ? Math.min(t, max) : t;
}

// ---- Auto-schedule -----------------------------------------------------------------------

export interface PlanShift { id: string; start: string; end: string; hours: number; crossesMidnight: boolean }
export interface PlanPerson {
  id: string;
  hourlyCost: number;
  /** Dates (YYYY-MM-DD) they cannot work: leave, weekly off already rostered. */
  unavailable: Set<string>;
  /** Existing assignments, kept as they are and counted. date → shiftId */
  locked: Map<string, string>;
  /** Shifts they can work; empty = any. */
  canWork?: string[];
  preferred: string[];
  avoidWeekdays: number[];
  maxNightsPerWeek: number | null;
}
export interface Need { date: string; shiftId: string; min: number; target: number }
export interface PlanRules { maxDaysPerWeek: number; maxHoursPerWeek: number; minRestHours: number }
export const DEFAULT_PLAN_RULES: PlanRules = { maxDaysPerWeek: 6, maxHoursPerWeek: 48, minRestHours: 11 };

export interface Assignment { employeeId: string; date: string; shiftId: string }
export interface Unfilled { date: string; shiftId: string; short: number; belowMinimum: boolean; reason: "NO_ONE_AVAILABLE" | "BUDGET" }
export interface PlanResult {
  assignments: Assignment[];
  unfilled: Unfilled[];
  cost: number;
  lockedCost: number;
  overBudget: boolean;
  coveragePct: number;
  daysByPerson: Record<string, number>;
}

const mins = (hhmm: string) => { const [h, m] = hhmm.split(":").map(Number); return (h || 0) * 60 + (m || 0); };
export const isNightShift = (s: Pick<PlanShift, "start" | "crossesMidnight">) => s.crossesMidnight || mins(s.start) >= 20 * 60 || mins(s.start) < 5 * 60;

export function autoSchedule(input: { shifts: PlanShift[]; people: PlanPerson[]; needs: Need[]; rules?: PlanRules; budget: number | null }): PlanResult {
  const rules = input.rules ?? DEFAULT_PLAN_RULES;
  const shift = new Map(input.shifts.map((s) => [s.id, s]));
  const window = (date: string, s: PlanShift) => { const st = dayNum(date) * 1440 + mins(s.start); let en = dayNum(date) * 1440 + mins(s.end); if (s.crossesMidnight || en <= st) en += 1440; return [st, en] as const; };
  // Each person's working days: date → shiftId (locked first).
  const plan = new Map(input.people.map((p) => [p.id, new Map(p.locked)]));
  const costOf = (p: PlanPerson, s: PlanShift) => p.hourlyCost * s.hours;
  let lockedCost = 0;
  for (const p of input.people) for (const sid of p.locked.values()) { const s = shift.get(sid); if (s) lockedCost += costOf(p, s); }
  let cost = lockedCost;
  const covered = new Map<string, number>();
  const key = (d: string, s: string) => `${d}|${s}`;
  for (const p of input.people) for (const [d, sid] of p.locked) covered.set(key(d, sid), (covered.get(key(d, sid)) ?? 0) + 1);
  const out: Assignment[] = [];
  const days: Record<string, number> = Object.fromEntries(input.people.map((p) => [p.id, [...p.locked.keys()].length]));

  const eligible = (p: PlanPerson, date: string, s: PlanShift): boolean => {
    const mine = plan.get(p.id)!;
    if (mine.has(date) || p.unavailable.has(date)) return false;
    if (p.canWork?.length && !p.canWork.includes(s.id)) return false;
    const wk = weekKey(date);
    const inWeek = [...mine.entries()].filter(([d]) => weekKey(d) === wk);
    if (inWeek.length + 1 > rules.maxDaysPerWeek) return false;
    if (inWeek.reduce((h, [, sid]) => h + (shift.get(sid)?.hours ?? 0), 0) + s.hours > rules.maxHoursPerWeek + 1e-9) return false;
    if (isNightShift(s) && p.maxNightsPerWeek !== null && inWeek.filter(([, sid]) => { const x = shift.get(sid); return x && isNightShift(x); }).length + 1 > p.maxNightsPerWeek) return false;
    // Rest from the shift before and to the shift after.
    const [st, en] = window(date, s);
    for (const nb of [isoOf(dayNum(date) - 1), isoOf(dayNum(date) + 1)]) {
      const sid = mine.get(nb); const o = sid ? shift.get(sid) : null;
      if (!o) continue;
      const [ost, oen] = window(nb, o);
      const gap = nb < date ? st - oen : ost - en;
      if (gap < rules.minRestHours * 60) return false;
    }
    return true;
  };
  const score = (p: PlanPerson, date: string, s: PlanShift) =>
    days[p.id]! * 10 + (p.preferred.length && !p.preferred.includes(s.id) ? 4 : 0) + (p.avoidWeekdays.includes(weekday(date)) ? 8 : 0) + p.hourlyCost / 1000;

  const needs = [...input.needs].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const unfilledMap = new Map<string, Unfilled>();
  const fill = (n: Need, upTo: number, pass: "min" | "target") => {
    const s = shift.get(n.shiftId);
    if (!s) return;
    while ((covered.get(key(n.date, n.shiftId)) ?? 0) < upTo) {
      const pool = input.people.filter((p) => eligible(p, n.date, s)).sort((a, b) => score(a, n.date, s) - score(b, n.date, s) || (a.id < b.id ? -1 : 1));
      const have = covered.get(key(n.date, n.shiftId)) ?? 0;
      const pick = pool[0];
      if (!pick) { unfilledMap.set(key(n.date, n.shiftId), { date: n.date, shiftId: n.shiftId, short: upTo - have, belowMinimum: have < n.min, reason: "NO_ONE_AVAILABLE" }); return; }
      // Minimums are filled even past the budget (flagged); the forecast top-up stops at it.
      if (pass === "target" && input.budget !== null && cost + costOf(pick, s) > input.budget + 1e-9) { unfilledMap.set(key(n.date, n.shiftId), { date: n.date, shiftId: n.shiftId, short: upTo - have, belowMinimum: false, reason: "BUDGET" }); return; }
      plan.get(pick.id)!.set(n.date, s.id);
      covered.set(key(n.date, n.shiftId), have + 1);
      days[pick.id]!++;
      cost += costOf(pick, s);
      out.push({ employeeId: pick.id, date: n.date, shiftId: s.id });
    }
  };
  // Pass 1: every minimum, tightest days first within a date.
  for (const n of needs) fill(n, n.min, "min");
  // Pass 2: up to the forecast, date by date, while the budget lasts.
  for (const n of needs) if (!unfilledMap.has(key(n.date, n.shiftId))) fill(n, n.target, "target");

  const totalTarget = needs.reduce((a, n) => a + n.target, 0);
  const totalCovered = needs.reduce((a, n) => a + Math.min(n.target, covered.get(key(n.date, n.shiftId)) ?? 0), 0);
  return {
    assignments: out,
    unfilled: [...unfilledMap.values()],
    cost: r2(cost), lockedCost: r2(lockedCost),
    overBudget: input.budget !== null && cost > input.budget + 1e-9,
    coveragePct: totalTarget ? Math.round((totalCovered / totalTarget) * 100) : 100,
    daysByPerson: days,
  };
}

/** The labour budget for a planning window: a month's budget pro-rated by the days of that month in the window. */
export function proratedBudget(monthly: Array<{ year: number; month: number; amount: number }>, from: string, days: number): number | null {
  if (!monthly.length) return null;
  let total = 0, any = false;
  for (let i = 0; i < days; i++) {
    const d = new Date(Date.parse(`${from}T00:00:00Z`) + i * DAY);
    const y = d.getUTCFullYear(), m = d.getUTCMonth() + 1;
    const b = monthly.find((x) => x.year === y && x.month === m);
    if (!b) continue;
    any = true;
    total += b.amount / new Date(Date.UTC(y, m, 0)).getUTCDate();
  }
  return any ? r2(total) : null;
}
