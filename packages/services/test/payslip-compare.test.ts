import { test } from "node:test";
import assert from "node:assert/strict";
import { comparePayslips } from "../src/payslip-compare";

const a = [
  { code: "BASIC", name: "Basic", type: "EARNING", amount: 50000 },
  { code: "HRA", name: "HRA", type: "EARNING", amount: 20000 },
  { code: "PF", name: "PF", type: "DEDUCTION", amount: 1800 },
  { code: "TDS", name: "Income tax", type: "DEDUCTION", amount: 6000 },
  { code: "LTA", name: "Leave travel", type: "REIMBURSEMENT", amount: 5000 },
  { code: "PF_ER", name: "Employer PF", type: "EMPLOYER_CONTRIBUTION", amount: 1800 },
];
const b = [
  { code: "BASIC", name: "Basic", type: "EARNING", amount: 55000 },
  { code: "HRA", name: "HRA", type: "EARNING", amount: 20000 },
  { code: "BONUS", name: "Performance bonus", type: "EARNING", amount: 10000 },
  { code: "PF", name: "PF", type: "DEDUCTION", amount: 1800 },
  { code: "TDS", name: "Income tax", type: "DEDUCTION", amount: 9000 },
  { code: "PF_ER", name: "Employer PF", type: "EMPLOYER_CONTRIBUTION", amount: 1800 },
];

test("lines are matched by code, with new, gone, up, down and same", () => {
  const c = comparePayslips(a, b);
  const row = (code: string) => c.rows.find((r) => r.code === code)!;
  assert.deepEqual([row("BASIC").change, row("BASIC").diff, row("BASIC").pct], ["UP", 5000, 10]);
  assert.equal(row("BONUS").change, "NEW");
  assert.equal(row("LTA").change, "GONE");
  assert.equal(row("HRA").change, "SAME");
  assert.equal(row("TDS").diff, 3000);
});

test("totals: earnings, deductions and take-home", () => {
  const c = comparePayslips(a, b);
  assert.deepEqual(c.totals.earnings, [75000, 85000]);
  assert.deepEqual(c.totals.deductions, [7800, 10800]);
  assert.deepEqual(c.totals.net, [67200, 74200]);
});

test("notes explain the change in words, biggest first", () => {
  const c = comparePayslips(a, b);
  assert.match(c.notes[0], /₹7,000 higher/);
  assert.match(c.notes[1], /Performance bonus is new: ₹10,000/);
  assert.ok(c.notes.some((n) => /Basic went up by ₹5,000/.test(n)));
  assert.equal(c.notes.length, 4);
});

test("identical payslips", () => {
  const c = comparePayslips(a, a);
  assert.equal(c.notes[0], "Your take-home is the same.");
  assert.ok(c.rows.every((r) => r.change === "SAME"));
});
