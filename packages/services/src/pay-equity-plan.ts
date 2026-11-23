/**
 * Closing pay gaps within a budget (ADP's pay-equity storyboard): in each
 * cohort of comparable roles, the people of the lower-paid gender who earn
 * less than the other gender's median are candidates; the budget goes to
 * the widest relative gaps first, each person raised at most to that
 * median (the last one may get part of their gap). Pure and tested.
 */

export interface EquityPerson { id: string; gender: string | null; ctc: number }
export interface EquityCohortInput { cohortId: string; name: string; people: EquityPerson[] }
export interface EquityRaise { employeeId: string; cohortId: string; from: number; to: number; raise: number; target: number }
export interface CohortEffect { cohortId: string; name: string; gapBefore: number | null; gapAfter: number | null; raises: number }
export interface EquityPlan { raises: EquityRaise[]; used: number; budget: number; fullCost: number; cohorts: CohortEffect[] }

const r0 = (n: number) => Math.round(n);
const median = (xs: number[]) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

/** Mean gap of women's pay against men's, in % of men's (negative = women paid less). */
export function genderGapPct(people: EquityPerson[]): number | null {
  const m = mean(people.filter((p) => p.gender === "MALE").map((p) => p.ctc));
  const f = mean(people.filter((p) => p.gender === "FEMALE").map((p) => p.ctc));
  return m && f !== null ? Math.round(((f - m) / m) * 1000) / 10 : null;
}

export function planEquityRaises(cohorts: EquityCohortInput[], budget: number): EquityPlan {
  const candidates: Array<EquityRaise & { ratio: number }> = [];
  for (const c of cohorts) {
    const men = c.people.filter((p) => p.gender === "MALE"), women = c.people.filter((p) => p.gender === "FEMALE");
    if (!men.length || !women.length) continue;
    const gap = genderGapPct(c.people);
    if (gap === null || gap === 0) continue;
    const [low, high] = gap < 0 ? [women, men] : [men, women];
    const target = median(high.map((p) => p.ctc))!;
    for (const p of low) if (p.ctc < target) candidates.push({ employeeId: p.id, cohortId: c.cohortId, from: p.ctc, to: target, raise: r0(target - p.ctc), target, ratio: p.ctc / target });
  }
  candidates.sort((a, b) => a.ratio - b.ratio || b.raise - a.raise || a.employeeId.localeCompare(b.employeeId));
  const fullCost = candidates.reduce((a, c) => a + c.raise, 0);
  let left = Math.max(0, Math.floor(budget));
  const raises: EquityRaise[] = [];
  for (const c of candidates) {
    if (left <= 0) break;
    const give = Math.min(c.raise, left);
    raises.push({ employeeId: c.employeeId, cohortId: c.cohortId, from: c.from, to: c.from + give, raise: give, target: c.target });
    left -= give;
  }
  const cohortsOut = cohorts.map((c) => {
    const after = c.people.map((p) => { const r = raises.find((x) => x.employeeId === p.id && x.cohortId === c.cohortId); return r ? { ...p, ctc: r.to } : p; });
    return { cohortId: c.cohortId, name: c.name, gapBefore: genderGapPct(c.people), gapAfter: genderGapPct(after), raises: raises.filter((r) => r.cohortId === c.cohortId).length };
  });
  return { raises, used: Math.floor(budget) - left, budget: Math.floor(budget), fullCost, cohorts: cohortsOut };
}
