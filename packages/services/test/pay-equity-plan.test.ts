import { test } from "node:test";
import assert from "node:assert/strict";
import { planEquityRaises, genderGapPct } from "../src/pay-equity-plan";

const cohort = {
  cohortId: "eng", name: "Engineers",
  people: [
    { id: "m1", gender: "MALE", ctc: 1_200_000 }, { id: "m2", gender: "MALE", ctc: 1_400_000 }, { id: "m3", gender: "MALE", ctc: 1_300_000 },
    { id: "f1", gender: "FEMALE", ctc: 1_000_000 }, { id: "f2", gender: "FEMALE", ctc: 1_250_000 }, { id: "f3", gender: "FEMALE", ctc: 1_350_000 },
  ],
};

test("the gap is women's mean against men's", () => {
  assert.equal(genderGapPct(cohort.people), -7.7); // 1,200,000 vs 1,300,000
});

test("with enough budget, everyone below the other median reaches it", () => {
  const p = planEquityRaises([cohort], 10_000_000);
  // Men's median 1,300,000: f1 +300,000, f2 +50,000; f3 is already above.
  assert.deepEqual(p.raises.map((r) => [r.employeeId, r.raise]), [["f1", 300000], ["f2", 50000]]);
  assert.equal(p.used, 350000);
  assert.equal(p.fullCost, 350000);
  assert.ok((p.cohorts[0].gapAfter ?? -99) > (p.cohorts[0].gapBefore ?? 0));
});

test("a small budget goes to the widest gap first, partly", () => {
  const p = planEquityRaises([cohort], 200_000);
  assert.deepEqual(p.raises, [{ employeeId: "f1", cohortId: "eng", from: 1_000_000, to: 1_200_000, raise: 200000, target: 1_300_000 }]);
  assert.equal(p.used, 200000);
});

test("cohorts with one gender only, or no gap, get nothing", () => {
  const p = planEquityRaises([{ cohortId: "x", name: "x", people: [{ id: "a", gender: "MALE", ctc: 1 }, { id: "b", gender: "MALE", ctc: 2 }] }], 1_000_000);
  assert.equal(p.raises.length, 0);
});

test("men paid less than women are raised the same way", () => {
  const p = planEquityRaises([{ cohortId: "y", name: "y", people: [{ id: "m", gender: "MALE", ctc: 800 }, { id: "f", gender: "FEMALE", ctc: 1000 }] }], 1000);
  assert.deepEqual(p.raises.map((r) => [r.employeeId, r.raise]), [["m", 200]]);
});
