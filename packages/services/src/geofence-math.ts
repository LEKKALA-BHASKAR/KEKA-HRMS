/**
 * Geo-fence decisions as pure functions: is a GPS fix inside any fence that
 * applies to an employee, and what to tell them when it is not. No database
 * here, so every rule is unit-tested (test/geofence.test.ts); geofence.ts
 * loads the fences and records the outcome.
 */

export interface Fence { id: string; name: string; lat: number; lng: number; radiusM: number }

export interface GeoFix {
  lat: number;
  lng: number;
  /** Reported accuracy in metres; null when the device gave none. */
  accuracyM: number | null;
  /** The device itself said the location is simulated (mobile apps can tell). */
  mocked?: boolean;
}

export type GeoRefusal =
  | "REJECTED_OUTSIDE"
  | "REJECTED_NO_LOCATION"
  | "REJECTED_INACCURATE"
  | "REJECTED_NO_GEOFENCE"
  | "REJECTED_MOCK_LOCATION";

export type GeoVerdict =
  | { ok: true; outcome: "ACCEPTED"; fence: Fence; distanceM: number }
  | { ok: false; outcome: GeoRefusal; nearest: Fence | null; distanceM: number | null; accuracyM: number | null };

/** The default accuracy threshold, and the range an admin may set. */
export const DEFAULT_MAX_ACCURACY_M = 100;
export const MAX_ACCURACY_RANGE = { min: 10, max: 1000 } as const;
/** The radius an admin may draw. Under ~25 m GPS noise alone would refuse people. */
export const RADIUS_RANGE = { min: 25, max: 10_000 } as const;

/** Great-circle distance in metres. */
export function distanceMetres(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6_371_000, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** A coordinate pair that is a real place, not a typo or a default (0, 0). */
export function isValidCoordinate(lat: number, lng: number): boolean {
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0);
}

/**
 * Judge a fix against the fences that apply. A fix inside any fence passes.
 * At the edge the fix's own accuracy is given as tolerance, so someone at the
 * door is not turned away; but a fix vaguer than `maxAccuracyM` is refused
 * outright, so the tolerance can never exceed it. A fix with no accuracy gets
 * no tolerance.
 */
export function evaluateGeofence(opts: { fix: GeoFix | null; fences: Fence[]; maxAccuracyM: number }): GeoVerdict {
  const { fix, fences } = opts;
  const maxAccuracy = Math.max(1, opts.maxAccuracyM);
  const refuse = (outcome: GeoRefusal, nearest: { fence: Fence; d: number } | null, accuracyM: number | null): GeoVerdict =>
    ({ ok: false, outcome, nearest: nearest?.fence ?? null, distanceM: nearest ? Math.round(nearest.d) : null, accuracyM });

  if (fences.length === 0) return refuse("REJECTED_NO_GEOFENCE", null, fix?.accuracyM ?? null);
  if (!fix || !isValidCoordinate(fix.lat, fix.lng)) return refuse("REJECTED_NO_LOCATION", null, null);

  let nearest: { fence: Fence; d: number } | null = null;
  for (const f of fences) {
    const d = distanceMetres(fix, f);
    if (!nearest || d < nearest.d) nearest = { fence: f, d };
  }
  const accuracy = fix.accuracyM != null && Number.isFinite(fix.accuracyM) && fix.accuracyM >= 0 ? fix.accuracyM : null;
  if (fix.mocked) return refuse("REJECTED_MOCK_LOCATION", nearest, accuracy);
  if (accuracy !== null && accuracy > maxAccuracy) return refuse("REJECTED_INACCURATE", nearest, accuracy);

  const slack = accuracy ?? 0;
  let inside: { fence: Fence; d: number } | null = null;
  for (const f of fences) {
    const d = distanceMetres(fix, f);
    if (d - slack <= f.radiusM && (!inside || d < inside.d)) inside = { fence: f, d };
  }
  if (inside) return { ok: true, outcome: "ACCEPTED", fence: inside.fence, distanceM: Math.round(inside.d) };
  return refuse("REJECTED_OUTSIDE", nearest, accuracy);
}

/** "350 m", "2.2 km". */
export function formatDistance(m: number): string {
  return m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`;
}

/** What the employee is told when the fence refuses a punch. */
export function geoRefusalMessage(v: Extract<GeoVerdict, { ok: false }>, maxAccuracyM: number): string {
  switch (v.outcome) {
    case "REJECTED_NO_GEOFENCE":
      return "Your attendance policy needs you to clock in at a workplace, but no workplace geo-fence is assigned to you. Ask HR to assign one.";
    case "REJECTED_NO_LOCATION":
      return "Your attendance policy needs your location to clock in. Turn on location services, allow this site to use your location, and try again.";
    case "REJECTED_MOCK_LOCATION":
      return "Your device reported a simulated location. Turn off mock locations and try again.";
    case "REJECTED_INACCURATE":
      return `Your location is only accurate to about ${formatDistance(v.accuracyM ?? 0)}, and clock-in needs ${maxAccuracyM} m or better. Move near a window or outdoors and try again.`;
    case "REJECTED_OUTSIDE":
      return `You are about ${formatDistance(v.distanceM ?? 0)} from ${v.nearest?.name ?? "your workplace"}. Clock in within ${v.nearest?.radiusM ?? 0} m of an assigned workplace.`;
  }
}

/** Faster than this between two fixes is not a journey but a spoof or a bad fix. */
export const MAX_TRAVEL_KMH = 300;

/**
 * Did the employee "move" faster than travel allows since their last fix?
 * Jumps under a kilometre are GPS jitter, not travel. Used to flag an attempt
 * for review — never to refuse it, since a cold GPS can jump too.
 */
export function impossibleTravel(
  prev: { lat: number; lng: number; at: Date },
  cur: { lat: number; lng: number; at: Date },
  maxKmh = MAX_TRAVEL_KMH,
): boolean {
  const km = distanceMetres(prev, cur) / 1000;
  if (km < 1) return false;
  const hours = Math.abs(cur.at.getTime() - prev.at.getTime()) / 3_600_000;
  return hours === 0 || km / hours > maxKmh;
}

export const GEOFENCE_KIND_LABEL: Record<string, string> = {
  OFFICE: "Office", BRANCH: "Branch", WAREHOUSE: "Warehouse", PROJECT_SITE: "Project site", CLIENT_SITE: "Client site", OTHER: "Other",
};

export const GEOFENCE_SCOPE_LABEL: Record<string, string> = {
  EVERYONE: "Everyone", EMPLOYEE: "Employee", DEPARTMENT: "Department", BUSINESS_UNIT: "Business unit",
  LOCATION: "Location", SHIFT: "Shift", TEAM: "Team",
};

export const GEO_OUTCOME_LABEL: Record<string, string> = {
  ACCEPTED: "Accepted",
  EXCEPTION_REQUESTED: "Sent for approval",
  REJECTED_OUTSIDE: "Outside the geo-fence",
  REJECTED_NO_LOCATION: "No location",
  REJECTED_INACCURATE: "Location too inaccurate",
  REJECTED_NO_GEOFENCE: "No geo-fence assigned",
  REJECTED_MOCK_LOCATION: "Simulated location",
  REJECTED_DUPLICATE: "Duplicate punch",
};

/** Who a fence reaches, as the facts about one employee that assignments match on. */
export interface FenceTargetFacts {
  employeeId: string;
  departmentId: string | null;
  businessUnitId: string | null;
  locationId: string | null;
  reportingManagerId: string | null;
  shiftId: string | null;
}

/** Does any of these assignments reach this employee? */
export function assignmentReaches(assignments: Array<{ scope: string; targetId: string }>, e: FenceTargetFacts): boolean {
  return assignments.some((a) => {
    switch (a.scope) {
      case "EVERYONE": return true;
      case "EMPLOYEE": return a.targetId === e.employeeId;
      case "DEPARTMENT": return a.targetId === e.departmentId;
      case "BUSINESS_UNIT": return a.targetId === e.businessUnitId;
      case "LOCATION": return a.targetId === e.locationId;
      case "SHIFT": return a.targetId === e.shiftId;
      case "TEAM": return a.targetId === e.reportingManagerId;
      default: return false;
    }
  });
}
