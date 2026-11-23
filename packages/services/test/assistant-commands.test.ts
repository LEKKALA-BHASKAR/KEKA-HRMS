import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { parseCommand, parseDay } from "../src/assistant-commands";

const today = new Date("2026-11-04T00:00:00Z"); // a Wednesday
const ymd = (d: Date) => d.toISOString().slice(0, 10);

describe("dates", () => {
  test("relative words and weekdays", () => {
    assert.equal(ymd(parseDay("today", today)!), "2026-11-04");
    assert.equal(ymd(parseDay("tomorrow", today)!), "2026-11-05");
    assert.equal(ymd(parseDay("day after tomorrow", today)!), "2026-11-06");
    assert.equal(ymd(parseDay("friday", today)!), "2026-11-06");
    assert.equal(ymd(parseDay("next monday", today)!), "2026-11-09");
    assert.equal(ymd(parseDay("wednesday", today)!), "2026-11-11", "a weekday means the next one, not today");
  });
  test("calendar dates, with and without a year", () => {
    assert.equal(ymd(parseDay("5 Nov", today)!), "2026-11-05");
    assert.equal(ymd(parseDay("5th november", today)!), "2026-11-05");
    assert.equal(ymd(parseDay("nov 20", today)!), "2026-11-20");
    assert.equal(ymd(parseDay("2 Jan", today)!), "2027-01-02", "a past date without a year is next year's");
    assert.equal(ymd(parseDay("15/12", today)!), "2026-12-15");
    assert.equal(ymd(parseDay("2026-12-24", today)!), "2026-12-24");
    assert.equal(parseDay("31 feb", today), null);
    assert.equal(parseDay("someday", today), null);
  });
});

describe("apply leave", () => {
  test("one day, with the leave type", () => {
    const c = parseCommand("apply casual leave tomorrow", today);
    assert.equal(c?.kind, "APPLY_LEAVE");
    if (c?.kind === "APPLY_LEAVE") { assert.equal(c.leaveHint, "casual"); assert.equal(ymd(c.from), "2026-11-05"); assert.equal(ymd(c.to), "2026-11-05"); assert.equal(c.portion, "FULL_DAY"); }
  });
  test("a range, with a reason", () => {
    const c = parseCommand("I want to take sick leave from 5 Nov to 7 Nov because fever", today);
    assert.ok(c?.kind === "APPLY_LEAVE" && ymd(c.from) === "2026-11-05" && ymd(c.to) === "2026-11-07" && c.leaveHint === "sick" && c.reason === "fever");
  });
  test("'10 to 12 dec' carries the month back", () => {
    const c = parseCommand("book earned leave 10 to 12 dec", today);
    assert.ok(c?.kind === "APPLY_LEAVE" && ymd(c.from) === "2026-12-10" && ymd(c.to) === "2026-12-12");
  });
  test("half days", () => {
    const a = parseCommand("half day leave on friday", today);
    const b = parseCommand("need leave friday second half", today);
    assert.ok(a?.kind === "APPLY_LEAVE" && a.portion === "FIRST_HALF" && ymd(a.from) === "2026-11-06");
    assert.ok(b?.kind === "APPLY_LEAVE" && b.portion === "SECOND_HALF");
  });
  test("questions are not commands", () => {
    assert.equal(parseCommand("how many casual leaves do I have", today), null);
    assert.equal(parseCommand("what is the leave policy", today), null);
    assert.equal(parseCommand("apply leave", today), null, "no date: ask the form instead");
    assert.equal(parseCommand("apply leave from 9 nov to 5 nov", today), null, "backwards range");
  });
});

describe("decide leave", () => {
  test("approve one person's leave", () => {
    const c = parseCommand("approve Meera's leave", today);
    assert.deepEqual(c, { kind: "DECIDE_LEAVE", decision: "APPROVE", who: "meera", all: false, note: null });
  });
  test("approve everything pending", () => {
    const c = parseCommand("approve all leave requests", today);
    assert.ok(c?.kind === "DECIDE_LEAVE" && c.all && c.decision === "APPROVE");
  });
  test("reject with a reason", () => {
    const c = parseCommand("reject Rohan Sethi's leave because release week", today);
    assert.deepEqual(c, { kind: "DECIDE_LEAVE", decision: "REJECT", who: "rohan sethi", all: false, note: "release week" });
  });
});
