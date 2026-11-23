import { test } from "node:test";
import assert from "node:assert/strict";
import { turnoverProjection } from "../src/turnover-projection";

const rows = [
  { employeeId: "a", score: 80, band: "HIGH" as const, ctc: 2_000_000 },
  { employeeId: "b", score: 60, band: "HIGH" as const, ctc: 1_000_000 },
  { employeeId: "c", score: 40, band: "MEDIUM" as const, ctc: 1_500_000 },
  { employeeId: "d", score: 10, band: "LOW" as const, ctc: 800_000 },
];

test("expected leavers and cost (risk × replacement cost)", () => {
  const t = turnoverProjection(rows, { replacementPct: 50, raisePct: 10, riskCutPct: 30 });
  assert.equal(t.expectedLeavers, 1.9);
  // 0.8×1,000,000 + 0.6×500,000 + 0.4×750,000 + 0.1×400,000
  assert.equal(t.expectedCost, 1_440_000);
  assert.equal(t.byBand.HIGH.expectedCost, 1_100_000);
});

test("the retention-raise what-if weighs raises against avoided turnover", () => {
  const t = turnoverProjection(rows, { replacementPct: 50, raisePct: 10, riskCutPct: 30 });
  assert.deepEqual(t.whatIf, { people: 2, raiseCost: 300_000, avoidedCost: 330_000, net: 30_000, roi: 1.1 });
  const pricier = turnoverProjection(rows, { replacementPct: 150, raisePct: 10, riskCutPct: 30 });
  assert.equal(pricier.whatIf.avoidedCost, 990_000);
});

test("no high-risk people: nothing to spend", () => {
  const t = turnoverProjection(rows.filter((r) => r.band !== "HIGH"), { replacementPct: 50, raisePct: 10, riskCutPct: 30 });
  assert.deepEqual(t.whatIf, { people: 0, raiseCost: 0, avoidedCost: 0, net: 0, roi: null });
});
