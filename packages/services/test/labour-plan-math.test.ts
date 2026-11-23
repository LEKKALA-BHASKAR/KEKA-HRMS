import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { forecastDemand, volumeTrend, requiredHeadcount, shiftTarget, autoSchedule, isNightShift, proratedBudget, type PlanPerson, type PlanShift } from "../src/labour-plan-math";

const DAY = 86_400_000;
const iso = (n: number) => new Date(Date.UTC(2026, 8, 7) + n * DAY).toISOString().slice(0, 10); // day 0 = Mon 7 Sep 2026

describe("demand forecast", () => {
  // Eight weeks: weekdays 100, Saturdays 300, Sundays 40.
  const flat = Array.from({ length: 56 }, (_, i) => ({ date: iso(i), volume: [100, 100, 100, 100, 100, 300, 40][i % 7] }));
  test("follows the weekly shape", () => {
    const f = forecastDemand(flat, [iso(56), iso(61), iso(62)]);
    assert.deepEqual(f.map((x) => x.volume), [100, 300, 40]);
    assert.equal(f[0].basis, 8);
    assert.equal(f[0].low, f[0].high, "no spread when every week is the same");
  });
  test("a rising month lifts the forecast, within limits", () => {
    const rising = flat.map((h, i) => ({ ...h, volume: i >= 28 ? h.volume * 1.1 : h.volume }));
    assert.ok(Math.abs(volumeTrend(rising) - 1.1) < 1e-9);
    assert.ok(forecastDemand(rising, [iso(56)])[0].volume > 105);
    const boom = flat.map((h, i) => ({ ...h, volume: i >= 28 ? h.volume * 3 : h.volume }));
    assert.equal(volumeTrend(boom), 1.25);
  });
  test("noisy weeks give a range; no history gives zero", () => {
    const noisy = flat.map((h, i) => ({ ...h, volume: i % 7 === 0 ? (i % 14 === 0 ? 80 : 120) : h.volume }));
    const f = forecastDemand(noisy, [iso(56)])[0];
    assert.ok(f.low < f.volume && f.volume < f.high);
    assert.deepEqual(forecastDemand([], [iso(0)])[0], { date: iso(0), volume: 0, low: 0, high: 0, basis: 0 });
  });
});

describe("headcount", () => {
  test("volume ÷ (rate × hours), rounded up, within the rule", () => {
    assert.equal(requiredHeadcount(300, 10, 8), 4);
    assert.equal(requiredHeadcount(320, 10, 8), 4);
    assert.equal(requiredHeadcount(321, 10, 8), 5);
    assert.equal(requiredHeadcount(100, 0, 8), 0);
    assert.equal(shiftTarget(1, 2, null), 2);
    assert.equal(shiftTarget(9, 2, 6), 6);
  });
  test("night shifts", () => {
    assert.ok(isNightShift({ start: "22:00", crossesMidnight: true }));
    assert.ok(!isNightShift({ start: "09:00", crossesMidnight: false }));
  });
  test("budget pro-rated by month days", () => {
    assert.equal(proratedBudget([{ year: 2026, month: 9, amount: 30000 }], "2026-09-29", 7), 2000); // 2 Sept days; October has no budget
    assert.equal(proratedBudget([], "2026-09-01", 7), null);
  });
});

describe("auto-schedule", () => {
  const morning: PlanShift = { id: "M", start: "06:00", end: "14:00", hours: 8, crossesMidnight: false };
  const night: PlanShift = { id: "N", start: "22:00", end: "06:00", hours: 8, crossesMidnight: true };
  const person = (id: string, extra: Partial<PlanPerson> = {}): PlanPerson => ({ id, hourlyCost: 200, unavailable: new Set(), locked: new Map(), preferred: [], avoidWeekdays: [], maxNightsPerWeek: null, ...extra });
  const week = Array.from({ length: 7 }, (_, i) => iso(i));

  test("fills minimums and targets fairly, one day off in seven", () => {
    const people = ["a", "b", "c"].map((id) => person(id));
    const r = autoSchedule({ shifts: [morning], people, needs: week.map((d) => ({ date: d, shiftId: "M", min: 2, target: 2 })), budget: null });
    assert.equal(r.assignments.length, 14);
    assert.equal(r.coveragePct, 100);
    for (const p of people) assert.ok(r.daysByPerson[p.id]! <= 6 && r.daysByPerson[p.id]! >= 4, "spread evenly");
  });
  test("leave and existing roster are respected and counted", () => {
    const people = [person("a", { unavailable: new Set([iso(0)]) }), person("b", { locked: new Map([[iso(0), "M"]]) }), person("c")];
    const r = autoSchedule({ shifts: [morning], people, needs: [{ date: iso(0), shiftId: "M", min: 2, target: 2 }], budget: null });
    assert.deepEqual(r.assignments, [{ employeeId: "c", date: iso(0), shiftId: "M" }]);
    assert.equal(r.lockedCost, 1600);
  });
  test("no morning straight after a night (11 hours' rest)", () => {
    const people = [person("a", { locked: new Map([[iso(0), "N"]]) })];
    const r = autoSchedule({ shifts: [morning, night], people, needs: [{ date: iso(1), shiftId: "M", min: 1, target: 1 }], budget: null });
    assert.equal(r.assignments.length, 0);
    assert.deepEqual(r.unfilled[0], { date: iso(1), shiftId: "M", short: 1, belowMinimum: true, reason: "NO_ONE_AVAILABLE" });
  });
  test("48 hours a week and night limits", () => {
    const long: PlanShift = { ...morning, id: "L", hours: 10 };
    const r = autoSchedule({ shifts: [long], people: [person("a")], needs: week.map((d) => ({ date: d, shiftId: "L", min: 1, target: 1 })), budget: null });
    assert.equal(r.assignments.length, 4, "a fifth 10-hour day would pass 48 hours");
    const n = autoSchedule({ shifts: [night], people: [person("a", { maxNightsPerWeek: 2 })], needs: week.map((d) => ({ date: d, shiftId: "N", min: 1, target: 1 })), budget: null });
    assert.equal(n.assignments.length, 2);
  });
  test("the budget caps the forecast top-up, never the minimum", () => {
    const people = ["a", "b", "c", "d"].map((id) => person(id));
    const needs = week.slice(0, 5).map((d) => ({ date: d, shiftId: "M", min: 1, target: 3 }));
    const r = autoSchedule({ shifts: [morning], people, needs, budget: 1600 * 8 });
    assert.equal(r.assignments.length, 8);
    assert.ok(!r.overBudget);
    assert.ok(r.unfilled.some((u) => u.reason === "BUDGET"));
    const tight = autoSchedule({ shifts: [morning], people, needs, budget: 1600 * 2 });
    assert.equal(tight.assignments.length, 5, "every minimum is still covered");
    assert.ok(tight.overBudget);
  });
  test("preferences and avoided weekdays steer who is picked", () => {
    const people = [person("a", { avoidWeekdays: [1] }), person("b")];
    const r = autoSchedule({ shifts: [morning], people, needs: [{ date: iso(0), shiftId: "M", min: 1, target: 1 }], budget: null });
    assert.equal(r.assignments[0].employeeId, "b");
    const only = autoSchedule({ shifts: [morning], people: [person("a", { canWork: ["N"] }), person("b")], needs: [{ date: iso(0), shiftId: "M", min: 1, target: 1 }], budget: null });
    assert.equal(only.assignments[0].employeeId, "b");
  });
});
