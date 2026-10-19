import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { understand, tokens, suggestions, numbersIn, numbersGrounded, type AssistantIntent } from "../src/assistant-math";

const intentOf = (q: string) => understand(q).intent;
const cases: Array<[string, AssistantIntent]> = [
  ["How many leaves do I have?", "LEAVE_BALANCE"],
  ["what's my casual leave balance", "LEAVE_BALANCE"],
  ["leaves left", "LEAVE_BALANCE"],
  ["meri chutti kitni bachi hai", "LEAVE_BALANCE"],
  ["leave", "LEAVE_BALANCE"],
  ["Can I carry forward earned leave?", "LEAVE_POLICY"],
  ["what is the leave policy for sick leave", "LEAVE_POLICY"],
  ["how many sick leaves do we get per year", "LEAVE_POLICY"],
  ["I want to apply leave for friday", "APPLY_LEAVE"],
  ["When is the next holiday?", "HOLIDAYS"],
  ["holidays in november", "HOLIDAYS"],
  ["is diwali a holiday", "HOLIDAYS"],
  ["show my last payslip", "PAY"],
  ["what was my net pay", "PAY"],
  ["salary kab aayegi", "PAYDAY"],
  ["when will salary be credited", "PAYDAY"],
  ["how do I submit 80C proofs", "TAX"],
  ["how many late marks this month", "ATTENDANCE"],
  ["meri haazri", "ATTENDANCE"],
  ["what is my shift timing", "SHIFT"],
  ["who is my manager", "MANAGER"],
  ["how do I contact HR", "HR_CONTACT"],
  ["status of my leave request", "MY_REQUESTS"],
  ["what is waiting for my approval", "APPROVALS"],
  ["how many visitors are on site", "VISITORS"],
  ["who is on leave today", "WHO_IS_OUT"],
  ["what is our headcount", "HEADCOUNT"],
  ["what is my notice period", "NOTICE_PERIOD"],
  ["when does my probation end", "PROBATION"],
  ["hello", "GREETING"],
  ["what can you do", "HELP"],
  ["how do I book a meeting room", "KNOWLEDGE"],
];

describe("understanding questions", () => {
  for (const [q, want] of cases) test(`"${q}" → ${want}`, () => assert.equal(intentOf(q), want));

  test("a leave type named in the question is picked out", () => {
    assert.equal(understand("casual leave balance").leaveHint, "casual");
    assert.equal(understand("how many leaves do I have").leaveHint, null);
  });
  test("months are recognised in full or in short", () => {
    assert.equal(understand("holidays in November").month, 10);
    assert.equal(understand("holidays in sept").month, 8);
    assert.equal(understand("next holiday").month, null);
  });
  test("the words left over are kept for a knowledge search", () => {
    assert.deepEqual(understand("How do I book a meeting room?").terms, ["book", "meeting", "room"]);
  });
  test("punctuation and apostrophes do not get in the way", () => {
    assert.deepEqual(tokens("Who's out today?!"), ["whos", "out", "today"]);
    assert.equal(intentOf("Who's out today?"), "WHO_IS_OUT");
  });
});

describe("suggestions and grounding", () => {
  test("suggestions follow the asker's role", () => {
    const emp = suggestions({ employee: true, manager: false, desk: false, hr: false });
    assert.ok(emp.includes("How many leaves do I have?"));
    assert.ok(!emp.some((s) => /approval/.test(s)));
    assert.ok(suggestions({ employee: true, manager: true, desk: false, hr: false }).some((s) => /approval/.test(s)));
    assert.ok(suggestions({ employee: false, manager: false, desk: true, hr: true }).some((s) => /visitors/.test(s)));
  });
  test("numbers are compared without separators", () => {
    assert.deepEqual(numbersIn("₹1,23,456 on 12 Oct, 7.50 days"), ["123456", "12", "7.5"]);
  });
  test("an AI answer may only use numbers from its facts", () => {
    const facts = JSON.stringify({ casual: 4, sick: 6, net: "₹1,23,456" });
    assert.equal(numbersGrounded("You have 4 casual and 6 sick leaves; net pay ₹1,23,456.", facts), true);
    assert.equal(numbersGrounded("You have 5 casual leaves.", facts), false);
  });
});
