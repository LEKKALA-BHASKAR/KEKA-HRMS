/**
 * Turnover cost and savings (ADP's turnover storyboard), pure and tested.
 * Each person's attrition risk score (0–100) is read as their chance of
 * leaving in the next year; replacing someone costs a share of their annual
 * CTC (50% by default — the common rule of thumb is 50%–200%). The
 * what-if gives a retention raise to the high-risk band and assumes it cuts
 * their risk by a set share, then weighs the raises against the turnover
 * cost they avoid.
 */

export interface RiskRow { employeeId: string; score: number; band: "LOW" | "MEDIUM" | "HIGH"; ctc: number }
export interface TurnoverOptions { replacementPct: number; raisePct: number; riskCutPct: number }
export interface TurnoverProjection {
  people: number; expectedLeavers: number; expectedCost: number;
  byBand: Record<"LOW" | "MEDIUM" | "HIGH", { people: number; expectedLeavers: number; expectedCost: number }>;
  whatIf: { people: number; raiseCost: number; avoidedCost: number; net: number; roi: number | null };
}

const r2 = (n: number) => Math.round(n * 100) / 100;
const r0 = (n: number) => Math.round(n);

export function turnoverProjection(rows: RiskRow[], o: TurnoverOptions): TurnoverProjection {
  const p = (r: RiskRow) => Math.max(0, Math.min(100, r.score)) / 100;
  const repl = (r: RiskRow) => r.ctc * (o.replacementPct / 100);
  const byBand = { LOW: { people: 0, expectedLeavers: 0, expectedCost: 0 }, MEDIUM: { people: 0, expectedLeavers: 0, expectedCost: 0 }, HIGH: { people: 0, expectedLeavers: 0, expectedCost: 0 } };
  for (const r of rows) {
    const b = byBand[r.band];
    b.people++; b.expectedLeavers += p(r); b.expectedCost += p(r) * repl(r);
  }
  for (const b of Object.values(byBand)) { b.expectedLeavers = r2(b.expectedLeavers); b.expectedCost = r0(b.expectedCost); }
  const high = rows.filter((r) => r.band === "HIGH");
  const raiseCost = r0(high.reduce((a, r) => a + r.ctc * (o.raisePct / 100), 0));
  const avoidedCost = r0(high.reduce((a, r) => a + p(r) * (o.riskCutPct / 100) * repl(r), 0));
  return {
    people: rows.length,
    expectedLeavers: r2(rows.reduce((a, r) => a + p(r), 0)),
    expectedCost: r0(rows.reduce((a, r) => a + p(r) * repl(r), 0)),
    byBand,
    whatIf: { people: high.length, raiseCost, avoidedCost, net: avoidedCost - raiseCost, roi: raiseCost > 0 ? r2(avoidedCost / raiseCost) : null },
  };
}
