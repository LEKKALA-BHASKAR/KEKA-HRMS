import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  makePassCode, normalisePassCode, formatPassCode, PASS_ALPHABET, PASS_LENGTH, PASS_QR_PREFIX,
  normalisePhone, normaliseEmail, nameKey, watchlistMatches, strongestAction, badgeLabel,
  passWindow, endOfIstDay, canCheckIn, canCheckOut, isOverstay, isNoShow, minutesOnSite, formatMinutes,
  onSiteFromPunches, rollCallTotals, sortRollCall, type WatchEntry, type RollCallPerson,
} from "../src/vms-math";

// 10:00 IST on 20 Oct 2026 = 04:30 UTC.
const T = (iso: string) => new Date(iso);
const TEN_IST = T("2026-10-20T04:30:00Z");
const entry = (over: Partial<WatchEntry>): WatchEntry => ({
  id: "w", fullName: "Ravi Kumar", phone: null, email: null, idLast4: null, company: null, action: "BLOCK", active: true, ...over,
});

describe("pass codes", () => {
  test("are eight characters from an alphabet without look-alikes", () => {
    const code = makePassCode(new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]));
    assert.equal(code.length, PASS_LENGTH);
    for (const c of code) assert.ok(PASS_ALPHABET.includes(c));
    for (const bad of ["0", "O", "1", "I", "L"]) assert.ok(!PASS_ALPHABET.includes(bad), bad);
  });
  test("need enough random bytes", () => {
    assert.throws(() => makePassCode(new Uint8Array(3)));
  });
  test("are read back however they are typed or scanned", () => {
    assert.equal(normalisePassCode("abcd-2345"), "ABCD2345");
    assert.equal(normalisePassCode(" ABCD 2345 "), "ABCD2345");
    assert.equal(normalisePassCode(`${PASS_QR_PREFIX}ABCD2345`), "ABCD2345");
  });
  test("refuse anything that cannot be a pass", () => {
    assert.equal(normalisePassCode("ABCD234"), null);
    assert.equal(normalisePassCode("ABCD0O1I"), null);
    assert.equal(normalisePassCode(42), null);
    assert.equal(normalisePassCode("https://evil.example/ABCD2345"), null);
  });
  test("are shown in two halves, and badges carry the prefix", () => {
    assert.equal(formatPassCode("ABCD2345"), "ABCD-2345");
    assert.equal(badgeLabel("V", 1001), "V-1001");
    assert.equal(badgeLabel("  ", 7), "V-7");
  });
});

describe("matching people", () => {
  test("phones compare on the last ten digits", () => {
    assert.equal(normalisePhone("+91 98450 12345"), "9845012345");
    assert.equal(normalisePhone("09845012345"), "9845012345");
    assert.equal(normalisePhone("12345"), null);
    assert.equal(normaliseEmail(" Ravi@Example.COM "), "ravi@example.com");
    assert.equal(normaliseEmail("not-an-email"), null);
    assert.equal(nameKey("  Dr. Ravi  K. Kumar "), "dr ravi k kumar");
  });
  test("a phone or email match on the watchlist is decisive", () => {
    const list = [entry({ fullName: "Someone Else", phone: "+91-9845012345" }), entry({ id: "e", fullName: "X", email: "bad@x.com" })];
    assert.equal(watchlistMatches({ fullName: "Ravi", phone: "9845012345" }, list).length, 1);
    assert.equal(watchlistMatches({ fullName: "Ravi", email: "BAD@x.com" }, list)[0].id, "e");
  });
  test("a name match counts unless both IDs are known and differ", () => {
    assert.equal(watchlistMatches({ fullName: "ravi kumar" }, [entry({})]).length, 1);
    assert.equal(watchlistMatches({ fullName: "Ravi Kumar", idLast4: "1234" }, [entry({ idLast4: "1234" })]).length, 1);
    assert.equal(watchlistMatches({ fullName: "Ravi Kumar", idLast4: "9999" }, [entry({ idLast4: "1234" })]).length, 0);
  });
  test("inactive entries never match, and BLOCK beats ALERT", () => {
    assert.equal(watchlistMatches({ fullName: "Ravi Kumar" }, [entry({ active: false })]).length, 0);
    assert.equal(strongestAction([{ action: "ALERT" }, { action: "BLOCK" }]), "BLOCK");
    assert.equal(strongestAction([{ action: "ALERT" }]), "ALERT");
    assert.equal(strongestAction([]), null);
  });
});

describe("when a pass works", () => {
  const visit = { status: "INVITED" as const, expectedAt: TEN_IST, expectedUntil: T("2026-10-20T06:30:00Z") };
  test("from three hours early to the end of the expected day in India", () => {
    const w = passWindow(visit.expectedAt, visit.expectedUntil);
    assert.equal(w.from.toISOString(), "2026-10-20T01:30:00.000Z");
    assert.equal(w.to.toISOString(), "2026-10-20T18:30:00.000Z"); // midnight IST
    assert.equal(endOfIstDay(T("2026-10-20T19:00:00Z")).toISOString(), "2026-10-21T18:30:00.000Z");
  });
  test("a multi-day visit runs to its expected end", () => {
    const until = T("2026-10-22T12:00:00Z");
    assert.equal(passWindow(TEN_IST, until).to.toISOString(), until.toISOString());
  });
  test("check-in is allowed inside the window only", () => {
    assert.deepEqual(canCheckIn(visit, T("2026-10-20T05:00:00Z")), { ok: true });
    assert.equal(canCheckIn(visit, T("2026-10-19T20:00:00Z")).ok, false);
    assert.equal(canCheckIn(visit, T("2026-10-20T19:00:00Z")).ok, false);
  });
  test("each closed or waiting state explains itself", () => {
    for (const status of ["PENDING_APPROVAL", "CHECKED_IN", "CHECKED_OUT", "CANCELLED", "DENIED", "NO_SHOW"] as const) {
      const v = canCheckIn({ ...visit, status }, T("2026-10-20T05:00:00Z"));
      assert.equal(v.ok, false, status);
      assert.ok(!v.ok && v.reason.length > 10, status);
    }
    assert.deepEqual(canCheckOut("CHECKED_IN"), { ok: true });
    assert.equal(canCheckOut("INVITED").ok, false);
  });
  test("no-shows are open visits whose window has closed", () => {
    assert.equal(isNoShow(visit, T("2026-10-20T19:00:00Z")), true);
    assert.equal(isNoShow(visit, T("2026-10-20T10:00:00Z")), false);
    assert.equal(isNoShow({ ...visit, status: "CHECKED_IN" }, T("2026-10-21T10:00:00Z")), false);
  });
});

describe("on site", () => {
  const inAt = T("2026-10-20T04:40:00Z");
  test("an overstay is past the expected end plus grace", () => {
    const v = { status: "CHECKED_IN" as const, checkedInAt: inAt, expectedUntil: T("2026-10-20T06:30:00Z") };
    assert.equal(isOverstay(v, T("2026-10-20T06:50:00Z"), 30), false);
    assert.equal(isOverstay(v, T("2026-10-20T07:01:00Z"), 30), true);
    assert.equal(isOverstay({ ...v, status: "CHECKED_OUT" }, T("2026-10-20T09:00:00Z"), 30), false);
  });
  test("time on site", () => {
    assert.equal(minutesOnSite(inAt, T("2026-10-20T06:15:00Z"), new Date()), 95);
    assert.equal(minutesOnSite(null, null, new Date()), 0);
    assert.equal(formatMinutes(95), "1 h 35 min");
    assert.equal(formatMinutes(45), "45 min");
    assert.equal(formatMinutes(120), "2 h");
  });
  test("an employee is on site when the day's last punch is an office IN", () => {
    const p = (dir: number, iso: string, remote = false) => ({ direction: dir, at: T(iso), remote });
    assert.deepEqual(onSiteFromPunches([p(0, "2026-10-20T03:30:00Z")]), { onSite: true, since: T("2026-10-20T03:30:00Z") });
    assert.equal(onSiteFromPunches([p(0, "2026-10-20T03:30:00Z"), p(1, "2026-10-20T12:00:00Z")]).onSite, false);
    assert.equal(onSiteFromPunches([p(0, "2026-10-20T03:30:00Z", true)]).onSite, false);
    assert.equal(onSiteFromPunches([p(1, "2026-10-20T12:00:00Z"), p(0, "2026-10-20T03:30:00Z")]).onSite, false, "order of input does not matter");
    assert.equal(onSiteFromPunches([]).onSite, false);
  });
  test("the roll-call lists visitors first and counts their guests", () => {
    const people: RollCallPerson[] = [
      { kind: "EMPLOYEE", id: "e1", name: "Zara", detail: "", since: inAt, extra: 0 },
      { kind: "VISITOR", id: "v1", name: "Bina", detail: "", since: inAt, extra: 2 },
      { kind: "EMPLOYEE", id: "e2", name: "Arun", detail: "", since: inAt, extra: 0 },
    ];
    assert.deepEqual(sortRollCall(people).map((p) => p.id), ["v1", "e2", "e1"]);
    assert.deepEqual(rollCallTotals(people), { employees: 2, visitors: 1, guests: 2, total: 5 });
  });
});
