import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  ewaQuote, splitPay, checkSplits, attachableLimit, garnishmentTakes, givingMatch, safeToPay, marketCompaRatio, benchmarkBand,
  parseBenchmarkCsv, findBenchmark, incomeBand,
} from "../src/pay-plus-math";

describe("earned wage access", () => {
  test("half of what is earned so far, less what is already taken, in whole rupees", () => {
    // ₹60,000 net, 30-day month, 15 days done, 1 unpaid → 14/30 earned = ₹28,000; 50% = ₹14,000; ₹3,000 taken.
    assert.deepEqual(ewaQuote({ monthlyNet: 60000, daysInMonth: 30, daysElapsed: 15, unpaidDays: 1, maxPct: 50, alreadyTaken: 3000 }), { earned: 28000, limit: 14000, available: 11000 });
  });
  test("nothing on day one, never negative, capped at the month", () => {
    assert.equal(ewaQuote({ monthlyNet: 60000, daysInMonth: 30, daysElapsed: 0, unpaidDays: 0, maxPct: 50, alreadyTaken: 0 }).available, 0);
    assert.equal(ewaQuote({ monthlyNet: 60000, daysInMonth: 30, daysElapsed: 10, unpaidDays: 0, maxPct: 50, alreadyTaken: 99999 }).available, 0);
    assert.equal(ewaQuote({ monthlyNet: 60000, daysInMonth: 30, daysElapsed: 45, unpaidDays: 0, maxPct: 100, alreadyTaken: 0 }).earned, 60000);
  });
});

describe("pay splits", () => {
  test("fixed amounts first, then percentages of net, the rest to the primary account", () => {
    const a = splitPay(50000, [
      { id: "pct", kind: "PERCENT", value: 10, priority: 1 },
      { id: "rent", kind: "FIXED", value: 15000, priority: 1 },
      { id: "sip", kind: "FIXED", value: 5000, priority: 2 },
    ]);
    assert.deepEqual(a, [{ splitId: "rent", amount: 15000 }, { splitId: "sip", amount: 5000 }, { splitId: "pct", amount: 5000 }, { splitId: null, amount: 25000 }]);
    assert.equal(a.reduce((s, x) => s + x.amount, 0), 50000);
  });
  test("a split never takes more than is left", () => {
    assert.deepEqual(splitPay(8000, [{ id: "a", kind: "FIXED", value: 10000, priority: 1 }, { id: "b", kind: "PERCENT", value: 20, priority: 1 }]), [{ splitId: "a", amount: 8000 }]);
  });
  test("paise add up exactly", () => {
    const a = splitPay(33333.33, [{ id: "a", kind: "PERCENT", value: 33.33, priority: 1 }]);
    assert.equal(Math.round(a.reduce((s, x) => s + x.amount, 0) * 100), 3333333);
  });
  test("no rules → everything to the primary account", () => {
    assert.deepEqual(splitPay(1234.5, []), [{ splitId: null, amount: 1234.5 }]);
  });
  test("checks", () => {
    assert.equal(checkSplits([{ kind: "PERCENT", value: 60 }, { kind: "PERCENT", value: 50 }]), "Percentages add up to more than 100.");
    assert.match(checkSplits(Array(6).fill({ kind: "FIXED", value: 1 })) ?? "", /five/);
    assert.equal(checkSplits([{ kind: "FIXED", value: 100 }]), null);
  });
});

describe("garnishments (CPC s.60)", () => {
  test("the first ₹1,000 and two-thirds of the rest are protected", () => {
    assert.equal(attachableLimit(31000, "ATTACHMENT"), 10000);
    assert.equal(attachableLimit(900, "ATTACHMENT"), 0);
  });
  test("a maintenance order may take a third", () => {
    assert.equal(attachableLimit(30000, "MAINTENANCE"), 10000);
  });
  test("an instalment is capped by the legal limit and by what is left", () => {
    // Net 31,000 → general limit 10,000.
    const t = garnishmentTakes(31000, [
      { id: "court", kind: "ATTACHMENT", priority: 1, monthlyAmount: 8000, percentOfNet: null, remaining: 50000 },
      { id: "tax", kind: "TAX_RECOVERY", priority: 2, monthlyAmount: 6000, percentOfNet: null, remaining: 4500 },
    ]);
    assert.deepEqual(t, [{ id: "court", amount: 8000, capped: false }, { id: "tax", amount: 2000, capped: true }]);
  });
  test("maintenance goes first and may use the larger limit", () => {
    // Net 60,000: general 19,666; maintenance 20,000.
    const t = garnishmentTakes(60000, [
      { id: "court", kind: "ATTACHMENT", priority: 1, monthlyAmount: 15000, percentOfNet: null, remaining: null },
      { id: "maint", kind: "MAINTENANCE", priority: 9, monthlyAmount: null, percentOfNet: 25, remaining: null },
    ]);
    assert.deepEqual(t, [{ id: "maint", amount: 15000, capped: false }, { id: "court", amount: 4666, capped: true }]);
    assert.ok(t.reduce((a, x) => a + x.amount, 0) <= 20000);
  });
  test("nothing comes out of a tiny salary", () => {
    assert.deepEqual(garnishmentTakes(800, [{ id: "a", kind: "ATTACHMENT", priority: 1, monthlyAmount: 500, percentOfNet: null, remaining: 1000 }]), [{ id: "a", amount: 0, capped: true }]);
  });
});

describe("payroll giving", () => {
  test("the employer matches within its cap", () => {
    assert.equal(givingMatch(1000, 100, null), 1000);
    assert.equal(givingMatch(1000, 50, 300), 300);
    assert.equal(givingMatch(1000, 50, 0), 0);
  });
});

describe("safe to pay", () => {
  test("cover bands", () => {
    assert.deepEqual(safeToPay(1_500_000, 200_000, 1_000_000), { status: "HIGH", cover: 1.3, shortfall: 0 });
    assert.equal(safeToPay(1_150_000, 100_000, 1_000_000).status, "MEDIUM");
    assert.deepEqual(safeToPay(800_000, 100_000, 1_000_000), { status: "LOW", cover: 0.7, shortfall: 300_000 });
  });
});

describe("benchmarks", () => {
  const m = { p25: 900_000, p50: 1_100_000, p75: 1_350_000, p90: 1_600_000 };
  test("compa-ratio and band", () => {
    assert.equal(marketCompaRatio(990_000, 1_100_000), 0.9);
    assert.equal(benchmarkBand(850_000, m), "BELOW_P25");
    assert.equal(benchmarkBand(1_100_000, m), "P50_P75");
    assert.equal(benchmarkBand(1_600_000, m), "P75_P90");
    assert.equal(benchmarkBand(1_700_000, m), "ABOVE_P90");
  });
  test("survey CSV: header skipped, bad lines reported", () => {
    const { rows, errors } = parseBenchmarkCsv("Job title,City,P25,P50,P75,P90\nSoftware Engineer,Bengaluru,\"9,00,000\",1100000,1350000,1600000\nSoftware Engineer,,800000,1000000,1200000,1500000\nBroken,Pune,5,4,3,2\nShort,line");
    assert.equal(rows.length, 2);
    assert.equal(rows[0].p25, 900000);
    assert.equal(rows[1].city, null);
    assert.equal(errors.length, 2);
  });
  test("a city match wins over the all-India row", () => {
    const rows = [{ jobTitle: "Software Engineer", city: null, ...m }, { jobTitle: "software engineer", city: "Bengaluru", p25: 1, p50: 2, p75: 3, p90: 4 }];
    assert.equal(findBenchmark(rows, "Software Engineer", "bengaluru")?.p50, 2);
    assert.equal(findBenchmark(rows, "Software Engineer", "Pune")?.p50, 1_100_000);
    assert.equal(findBenchmark(rows, "Sr. Software Engineer", "Pune"), null);
  });
});

describe("income bands", () => {
  test("bands hide the exact salary", () => {
    assert.equal(incomeBand(250_000), "Up to ₹3 lakh a year");
    assert.equal(incomeBand(1_200_000), "₹10–15 lakh a year");
    assert.equal(incomeBand(20_000_000), "Over ₹1 crore a year");
  });
});
