import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  margin, billForMarkup, validateDays, timesheetTotals, staffWeekStart, staffRateOn, commission, permFee, invoiceTotals, invoiceNumber,
  checkCredentials, credentialsClear, matchScore, normaliseSkill, endingSoon, staffDaysUntil, redeploymentRate, fillRate,
} from "../src/staffing-math";

const d = (s: string) => new Date(`${s}T00:00:00Z`);

describe("placement economics", () => {
  test("mark-up and gross margin, as staffing firms define them", () => {
    // Pay ₹500/h, bill ₹750/h, 20% burden, ₹10/h other cost.
    const m = margin({ payRate: 500, billRate: 750, burdenPct: 20, otherCost: 10 });
    assert.equal(m.markup, 250);
    assert.equal(m.markupPct, 50);
    assert.equal(m.costPerUnit, 610); // 500 × 1.2 + 10
    assert.equal(m.marginPerUnit, 140); // 750 − 610
    assert.equal(m.marginPct, 18.67); // 140 / 750
  });
  test("a loss-making rate shows a negative margin rather than hiding it", () => {
    const m = margin({ payRate: 600, billRate: 650, burdenPct: 20 });
    assert.equal(m.marginPerUnit, -70);
    assert.ok((m.marginPct ?? 0) < 0);
  });
  test("zero pay or bill does not divide by zero", () => {
    assert.equal(margin({ payRate: 0, billRate: 100, burdenPct: 10 }).markupPct, null);
    assert.equal(margin({ payRate: 100, billRate: 0, burdenPct: 10 }).marginPct, null);
  });
  test("bill rate for a target mark-up", () => {
    assert.equal(billForMarkup(400, 35), 540);
  });
});

describe("timesheets", () => {
  test("daily entries are checked", () => {
    assert.equal(validateDays([8, 8, 8, 8, 8, 0, 0], "HOUR"), null);
    assert.match(validateDays([8, 8, 8], "HOUR") ?? "", /each day/);
    assert.match(validateDays([25, 0, 0, 0, 0, 0, 0], "HOUR") ?? "", /24/);
    assert.match(validateDays([-1, 0, 0, 0, 0, 0, 0], "HOUR") ?? "", /negative/);
    assert.match(validateDays([8.1, 0, 0, 0, 0, 0, 0], "HOUR") ?? "", /quarter/);
    assert.match(validateDays([1.5, 0, 0, 0, 0, 0, 0], "DAY") ?? "", /more than 1/);
    assert.equal(validateDays([1, 1, 0.5, 1, 1, 0, 0], "DAY"), null);
  });
  test("hours above the weekly threshold are overtime, paid and billed at their multipliers", () => {
    // 52 hours, threshold 48 → 4 OT. Pay 500, bill 750, OT pay ×2, bill ×1.5, burden 10%.
    const t = timesheetTotals([10, 10, 10, 10, 8, 4, 0], { payRate: 500, billRate: 750, burdenPct: 10 }, "HOUR", { otAfter: 48, otPayMultiplier: 2, otBillMultiplier: 1.5 });
    assert.equal(t.units, 52);
    assert.equal(t.regular, 48);
    assert.equal(t.overtime, 4);
    assert.equal(t.pay, 48 * 500 + 4 * 1000); // 28,000
    assert.equal(t.bill, 48 * 750 + 4 * 1125); // 40,500
    assert.equal(t.cost, 30800); // 28,000 × 1.1
    assert.equal(t.spread, 9700);
  });
  test("day-rated placements have no overtime", () => {
    const t = timesheetTotals([1, 1, 1, 1, 1, 1, 1], { payRate: 4000, billRate: 5500, burdenPct: 0 }, "DAY", { otAfter: 5, otPayMultiplier: 2, otBillMultiplier: 2 });
    assert.equal(t.overtime, 0);
    assert.equal(t.bill, 38500);
  });
  test("weeks start on Monday", () => {
    assert.equal(staffWeekStart(d("2026-10-29")).toISOString().slice(0, 10), "2026-10-26"); // Thursday
    assert.equal(staffWeekStart(d("2026-11-01")).toISOString().slice(0, 10), "2026-10-26"); // Sunday
    assert.equal(staffWeekStart(d("2026-10-26")).toISOString().slice(0, 10), "2026-10-26"); // Monday
  });
  test("the rate in force is the latest one effective on the day", () => {
    const rates = [{ effectiveFrom: d("2026-01-01"), pay: 1 }, { effectiveFrom: d("2026-06-01"), pay: 2 }, { effectiveFrom: d("2026-12-01"), pay: 3 }];
    assert.equal(staffRateOn(rates, d("2026-05-31"))?.pay, 1);
    assert.equal(staffRateOn(rates, d("2026-06-01"))?.pay, 2);
    assert.equal(staffRateOn(rates, d("2026-11-30"))?.pay, 2);
    assert.equal(staffRateOn(rates, d("2025-12-31")), null);
  });
});

describe("commission and fees", () => {
  test("commission is a share of margin, split recruiter / account manager", () => {
    const c = commission(9700, 10, 50);
    assert.deepEqual(c, { total: 970, recruiter: 485, sales: 485 });
    assert.deepEqual(commission(10000, 10, 70), { total: 1000, recruiter: 700, sales: 300 });
  });
  test("no commission on a loss", () => {
    assert.equal(commission(-500, 10, 50).total, 0);
  });
  test("a permanent placement's fee is a share of salary", () => {
    assert.equal(permFee(1_800_000, 8.33), 149940);
  });
});

describe("invoices", () => {
  test("totals with GST", () => {
    assert.deepEqual(invoiceTotals([{ amount: 40500 }, { amount: 38500 }], 18), { subtotal: 79000, tax: 14220, total: 93220 });
  });
  test("numbers are padded", () => {
    assert.equal(invoiceNumber("STF", 7), "STF-0007");
  });
});

describe("credentials", () => {
  const asOf = d("2026-11-01");
  test("each requirement is missing, unverified, expired, expiring or OK", () => {
    const checks = checkCredentials(
      ["Police verification", "Forklift licence", "First aid", "Medical fitness", "NDA"],
      [
        { name: "forklift  licence", expiresOn: d("2027-06-01"), verified: true },
        { name: "First aid", expiresOn: d("2026-10-01"), verified: true },
        { name: "Medical fitness", expiresOn: d("2026-11-20"), verified: true },
        { name: "NDA", expiresOn: null, verified: false },
      ],
      asOf, d("2026-12-31"),
    );
    assert.deepEqual(checks.map((c) => c.state), ["MISSING", "OK", "EXPIRED", "EXPIRING", "UNVERIFIED"]);
    assert.equal(credentialsClear(checks), false);
  });
  test("a renewed certificate replaces the expired one", () => {
    const checks = checkCredentials(["First aid"], [
      { name: "First aid", expiresOn: d("2026-01-01"), verified: true },
      { name: "First aid", expiresOn: d("2028-01-01"), verified: true },
    ], asOf, null);
    assert.equal(checks[0].state, "OK");
    assert.equal(credentialsClear(checks), true);
  });
  test("expiring ones still allow work", () => {
    assert.equal(credentialsClear([{ name: "x", state: "EXPIRING", expiresOn: null }]), true);
  });
});

describe("matching", () => {
  const job = { skills: ["React", "Node.js", "PostgreSQL", "AWS"], city: "Bengaluru", isRemote: false, minExperience: 3, maxExperience: 6, startDate: d("2026-11-15") };
  test("a strong fit scores high, with reasons", () => {
    const r = matchScore(job, { skills: ["reactjs", "nodejs", "postgres", "aws", "docker"], city: "bengaluru", experience: 4, availableFrom: d("2026-11-10") });
    assert.equal(r.score, 100);
    assert.deepEqual(r.missingSkills, []);
    assert.ok(r.reasons.some((x) => /4 of 4 skills/.test(x)));
  });
  test("missing skills, the wrong city, too much experience and late availability all cost points", () => {
    const r = matchScore(job, { skills: ["react"], city: "Pune", experience: 9, availableFrom: d("2026-12-31") });
    // skills 15 + location 0 + experience 0 (3 yrs over → 15 − 15) + availability 0
    assert.equal(r.score, 15);
    assert.deepEqual(r.missingSkills, ["node", "postgres", "aws"]);
  });
  test("remote roles ignore location", () => {
    const r = matchScore({ ...job, isRemote: true }, { skills: ["react", "node", "postgres", "aws"], city: "Kochi", experience: 5, availableFrom: null });
    assert.equal(r.score, 100);
  });
  test("aliases are understood", () => {
    assert.equal(normaliseSkill(" Node.JS "), "node");
    assert.equal(normaliseSkill("k8s"), "kubernetes");
  });
});

describe("redeployment and pipeline", () => {
  const today = d("2026-11-01");
  test("ending soon is inside the window and not yet past", () => {
    assert.equal(endingSoon(d("2026-12-13"), today, 42), true); // 42 days
    assert.equal(endingSoon(d("2026-12-14"), today, 42), false);
    assert.equal(endingSoon(d("2026-10-31"), today, 42), false);
    assert.equal(endingSoon(null, today, 42), false);
    assert.equal(staffDaysUntil(d("2026-11-03"), today), 2);
  });
  test("redeployment rate counts temps who start again within the window", () => {
    const ended = [{ candidateId: "a", endDate: d("2026-09-30") }, { candidateId: "b", endDate: d("2026-09-30") }, { candidateId: "c", endDate: d("2026-09-30") }];
    const starts = [{ candidateId: "a", startDate: d("2026-10-05") }, { candidateId: "b", startDate: d("2026-12-01") }, { candidateId: "c", startDate: d("2026-01-01") }];
    assert.equal(redeploymentRate(ended, starts, 30), 33.33);
    assert.equal(redeploymentRate([], starts), null);
  });
  test("fill rate never passes 100%", () => {
    assert.equal(fillRate(4, 3), 75);
    assert.equal(fillRate(2, 5), 100);
    assert.equal(fillRate(0, 0), null);
  });
});
