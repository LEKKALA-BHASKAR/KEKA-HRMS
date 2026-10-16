import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  distanceMetres, evaluateGeofence, geoRefusalMessage, impossibleTravel, isValidCoordinate, assignmentReaches,
  formatDistance, type Fence, type GeoVerdict,
} from "../src/geofence-math";

// 0.001° of latitude is ~111 m anywhere on earth.
const HQ: Fence = { id: "hq", name: "Acme HQ", lat: 12.9352, lng: 77.6245, radiusM: 200 };
const SITE: Fence = { id: "site", name: "Whitefield site", lat: 12.9698, lng: 77.75, radiusM: 500 };
const at = (dLat: number, accuracyM: number | null = 10, base: Fence = HQ) => ({ lat: base.lat + dLat, lng: base.lng, accuracyM });
const judge = (fix: ReturnType<typeof at> | null, fences: Fence[] = [HQ], maxAccuracyM = 100) => evaluateGeofence({ fix, fences, maxAccuracyM });
const refused = (v: GeoVerdict) => { assert.equal(v.ok, false); return v as Extract<GeoVerdict, { ok: false }>; };

describe("Distance", () => {
  test("a thousandth of a degree of latitude is about 111 m", () => {
    assert.ok(Math.abs(distanceMetres(HQ, at(0.001)) - 111.2) < 0.5);
  });
  test("is symmetric and zero for the same point", () => {
    assert.equal(distanceMetres(HQ, HQ), 0);
    assert.equal(Math.round(distanceMetres(HQ, SITE)), Math.round(distanceMetres(SITE, HQ)));
  });
  test("distances read as metres, then kilometres", () => {
    assert.equal(formatDistance(349.6), "350 m");
    assert.equal(formatDistance(2224), "2.2 km");
  });
});

describe("Inside or outside", () => {
  test("inside the radius is accepted, naming the fence and the distance", () => {
    const v = judge(at(0.001));
    assert.equal(v.ok, true);
    if (v.ok) { assert.equal(v.fence.id, "hq"); assert.equal(v.distanceM, 111); }
  });
  test("outside the radius is refused with the nearest fence and how far", () => {
    const v = refused(judge(at(0.02)));
    assert.equal(v.outcome, "REJECTED_OUTSIDE");
    assert.equal(v.nearest?.id, "hq");
    assert.match(geoRefusalMessage(v, 100), /about 2\.2 km from Acme HQ.*within 200 m/);
  });
  test("any assigned fence will do, and the one actually containing the fix is reported", () => {
    const v = judge(at(0.001, 10, SITE), [HQ, SITE]);
    assert.equal(v.ok, true);
    if (v.ok) assert.equal(v.fence.id, "site");
  });
  test("between two fences, outside both, the nearer one is reported", () => {
    const v = refused(judge(at(0.01, 10, SITE), [HQ, SITE]));
    assert.equal(v.nearest?.id, "site");
  });
});

describe("Boundary uncertainty and accuracy", () => {
  test("just outside, within the fix's own accuracy, gets the benefit of the doubt", () => {
    // 278 m from the centre of a 200 m fence, accurate to 80 m: could be inside.
    assert.equal(judge(at(0.0025, 80)).ok, true);
  });
  test("the same spot with a sharp fix is refused — tolerance is the accuracy, no more", () => {
    assert.equal(refused(judge(at(0.0025, 10))).outcome, "REJECTED_OUTSIDE");
  });
  test("a fix vaguer than the threshold is refused as inaccurate, not judged", () => {
    const v = refused(judge(at(0, 350)));
    assert.equal(v.outcome, "REJECTED_INACCURATE");
    assert.match(geoRefusalMessage(v, 100), /about 350 m.*100 m or better/);
  });
  test("so a huge claimed accuracy can never stretch the fence", () => {
    assert.equal(refused(judge(at(0.004, 5000))).outcome, "REJECTED_INACCURATE");
  });
  test("the threshold is the policy's: a looser policy judges the same fix", () => {
    assert.equal(judge(at(0, 350), [HQ], 500).ok, true);
  });
  test("a fix with no accuracy gets no tolerance at the edge", () => {
    assert.equal(judge(at(0.0017, null)).ok, true);   // ~189 m: inside on its own
    assert.equal(refused(judge(at(0.0019, null))).outcome, "REJECTED_OUTSIDE"); // ~211 m
  });
});

describe("Never silently accepted", () => {
  test("no fence applying to the employee is a refusal, not a pass", () => {
    const v = refused(judge(at(0), []));
    assert.equal(v.outcome, "REJECTED_NO_GEOFENCE");
    assert.match(geoRefusalMessage(v, 100), /Ask HR/);
  });
  test("no location is a refusal that says how to fix it", () => {
    const v = refused(judge(null));
    assert.equal(v.outcome, "REJECTED_NO_LOCATION");
    assert.match(geoRefusalMessage(v, 100), /allow this site to use your location/);
  });
  test("an impossible coordinate is treated as no location", () => {
    assert.equal(refused(evaluateGeofence({ fix: { lat: 91, lng: 0, accuracyM: 5 }, fences: [HQ], maxAccuracyM: 100 })).outcome, "REJECTED_NO_LOCATION");
    assert.equal(isValidCoordinate(0, 0), false);
    assert.equal(isValidCoordinate(HQ.lat, HQ.lng), true);
  });
  test("a location the device itself says is simulated is refused even at the centre", () => {
    const v = refused(evaluateGeofence({ fix: { lat: HQ.lat, lng: HQ.lng, accuracyM: 5, mocked: true }, fences: [HQ], maxAccuracyM: 100 }));
    assert.equal(v.outcome, "REJECTED_MOCK_LOCATION");
  });
});

describe("Impossible travel", () => {
  const t0 = new Date("2026-10-16T03:30:00Z");
  const later = (min: number) => new Date(t0.getTime() + min * 60_000);
  test("Bengaluru to Mumbai in ten minutes is not a journey", () => {
    assert.equal(impossibleTravel({ lat: 12.97, lng: 77.59, at: t0 }, { lat: 19.07, lng: 72.87, at: later(10) }), true);
  });
  test("across town in an hour is", () => {
    assert.equal(impossibleTravel({ ...HQ, at: t0 }, { ...SITE, at: later(60) }), false);
  });
  test("a jump under a kilometre is GPS jitter, whatever the time", () => {
    assert.equal(impossibleTravel({ ...HQ, at: t0 }, { ...at(0.005), at: t0 }), false);
  });
});

describe("Who a fence reaches", () => {
  const meera = { employeeId: "e1", departmentId: "eng", businessUnitId: "bu1", locationId: "blr", reportingManagerId: "m1", shiftId: "gen" };
  const cases: Array<[string, string, boolean]> = [
    ["EVERYONE", "*", true], ["EMPLOYEE", "e1", true], ["EMPLOYEE", "e2", false], ["DEPARTMENT", "eng", true],
    ["BUSINESS_UNIT", "bu1", true], ["LOCATION", "mum", false], ["SHIFT", "gen", true], ["TEAM", "m1", true], ["TEAM", "e1", false],
  ];
  for (const [scope, targetId, expected] of cases) {
    test(`${scope} ${targetId} → ${expected ? "reaches" : "does not reach"}`, () => {
      assert.equal(assignmentReaches([{ scope, targetId }], meera), expected);
    });
  }
  test("no assignments reach nobody", () => assert.equal(assignmentReaches([], meera), false));
  test("an employee with no department is not reached by a department fence", () => {
    assert.equal(assignmentReaches([{ scope: "DEPARTMENT", targetId: "eng" }], { ...meera, departmentId: null }), false);
  });
});
