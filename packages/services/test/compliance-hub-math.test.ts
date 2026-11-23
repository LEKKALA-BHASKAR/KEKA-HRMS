import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { THRESHOLD_RULES, thresholdFindings, statutoryCalendar, ptDue, dueSeverity, addWorkingDays, finalSettlementDue } from "../src/compliance-hub-math";

const d = (s: string) => new Date(`${s}T00:00:00Z`);
const ymd = (x: Date) => x.toISOString().slice(0, 10);

describe("thresholds", () => {
  test("laws apply at their headcount, and warn two people before", () => {
    const f = thresholdFindings(THRESHOLD_RULES, [
      { scope: "ENTITY", unit: "Acme", headcount: 21, facts: { PF_REGISTRATION: true, ESI_REGISTRATION: false } },
      { scope: "WORKPLACE", unit: "Bengaluru HQ", headcount: 48 },
      { scope: "CONTRACT", unit: "Acme", headcount: 3 },
    ]);
    const get = (k: string, unit = "Acme") => f.find((x) => x.rule.key === k && x.unit === unit);
    assert.equal(get("EPF")?.status, "APPLIES");
    assert.equal(get("EPF")?.done, true);
    assert.equal(get("ESI")?.done, false);
    assert.equal(get("BONUS")?.status, "APPLIES");
    assert.equal(get("GRATUITY")?.done, null, "HR must confirm");
    assert.equal(get("APPRENTICES"), undefined, "21 is not near 30");
    assert.equal(get("CRECHE", "Bengaluru HQ")?.status, "APPROACHING");
    assert.equal(get("POSH_IC", "Bengaluru HQ")?.status, "APPLIES");
    assert.equal(get("CONTRACT_LABOUR"), undefined);
  });
  test("exactly at the threshold applies", () => {
    assert.equal(thresholdFindings(THRESHOLD_RULES, [{ scope: "ENTITY", unit: "x", headcount: 10 }]).find((x) => x.rule.key === "ESI")?.status, "APPLIES");
    assert.equal(thresholdFindings(THRESHOLD_RULES, [{ scope: "ENTITY", unit: "x", headcount: 8 }]).find((x) => x.rule.key === "ESI")?.status, "APPROACHING");
    assert.equal(thresholdFindings(THRESHOLD_RULES, [{ scope: "ENTITY", unit: "x", headcount: 7 }]).find((x) => x.rule.key === "ESI"), undefined);
  });
});

describe("statutory calendar", () => {
  const cal = statutoryCalendar(d("2026-11-01"), d("2026-12-31"), { pf: true, esi: true, bonus: true, ptStates: ["KA", "MH", "TN"], lwfStates: ["MH", "KA"] });
  const find = (key: string) => cal.find((i) => i.key === key);
  test("PF and ESI on the 15th, TDS on the 7th of the next month", () => {
    assert.equal(ymd(find("PF-2026-10")!.due), "2026-11-15");
    assert.equal(ymd(find("ESI-2026-11")!.due), "2026-12-15");
    assert.equal(ymd(find("TDS-2026-10")!.due), "2026-11-07");
  });
  test("March TDS is due on 30 April", () => {
    const c = statutoryCalendar(d("2027-04-01"), d("2027-04-30"), { pf: false, esi: false, bonus: false, ptStates: [], lwfStates: [] });
    assert.equal(ymd(c.find((i) => i.key === "TDS-2027-3")!.due), "2027-04-30");
  });
  test("bonus by 30 November; Form 24Q Q3 by 31 January", () => {
    assert.equal(ymd(find("BONUS-2025")!.due), "2026-11-30");
    const c = statutoryCalendar(d("2027-01-01"), d("2027-01-31"), { pf: false, esi: false, bonus: false, ptStates: [], lwfStates: ["KA"] });
    assert.equal(ymd(c.find((i) => i.key === "24Q-2026-3")!.due), "2027-01-31");
    assert.equal(ymd(c.find((i) => i.key === "LWF-KA-2026")!.due), "2027-01-15");
  });
  test("Professional Tax follows each state's rule", () => {
    assert.equal(ymd(ptDue("KA", 2026, 10)!), "2026-11-20");
    assert.equal(ymd(ptDue("MH", 2026, 11)!), "2026-11-30");
    assert.equal(ptDue("TN", 2026, 10), null);
    assert.equal(ymd(ptDue("TN", 2026, 9)!), "2026-09-30");
    assert.equal(ptDue("DL", 2026, 10), null, "Delhi has no PT");
  });
  test("the window is respected and sorted", () => {
    assert.ok(cal.every((i) => i.due >= d("2026-11-01") && i.due <= d("2026-12-31")));
    assert.ok(cal.every((x, i) => i === 0 || cal[i - 1].due <= x.due));
  });
  test("severity", () => {
    assert.equal(dueSeverity(d("2026-11-10"), d("2026-11-12"), false), "danger");
    assert.equal(dueSeverity(d("2026-11-15"), d("2026-11-12"), false), "warning");
    assert.equal(dueSeverity(d("2026-11-30"), d("2026-11-12"), false), "info");
    assert.equal(dueSeverity(d("2026-11-10"), d("2026-11-12"), true), "ok");
  });
});

describe("final settlement (Code on Wages s.17(2))", () => {
  test("two working days, skipping Sundays and holidays", () => {
    assert.equal(ymd(finalSettlementDue(d("2026-10-30"))), "2026-11-02"); // Fri → Sat, (Sun), Mon
    assert.equal(ymd(finalSettlementDue(d("2026-10-30"), new Set(["2026-10-31"]))), "2026-11-03");
    assert.equal(ymd(addWorkingDays(d("2026-11-02"), 0)), "2026-11-02");
  });
});
