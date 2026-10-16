import { prisma, type CaptureSource, type GeoPunchOutcome } from "@keka/db";
import {
  assignmentReaches, evaluateGeofence, impossibleTravel,
  type Fence, type FenceTargetFacts, type GeoFix, type GeoVerdict,
} from "./geofence-math";

/**
 * Geo-fenced attendance against the database: which fences apply to an
 * employee, judging a punch's location, the audit row every checked attempt
 * leaves, who each fence covers, and retention. The rules themselves are
 * pure and live in geofence-math.ts.
 */

const DAY = 86_400_000;
/** How far back an earlier fix is compared against, for impossible travel. */
const TRAVEL_LOOKBACK_MS = 6 * 3_600_000;

const fenceSelect = {
  id: true, name: true, latitude: true, longitude: true, radiusM: true,
  assignments: { select: { scope: true, targetId: true } },
} as const;

type LocationRow = { id: string; name: string; latitude: unknown; longitude: unknown; geofenceRadiusM: number | null };

/** An office location's own coordinates and radius, as a fence for the people based there. */
export function locationFence(loc: LocationRow | null | undefined): Fence | null {
  if (!loc || loc.latitude == null || loc.longitude == null || !loc.geofenceRadiusM) return null;
  return { id: `location:${loc.id}`, name: loc.name, lat: Number(loc.latitude), lng: Number(loc.longitude), radiusM: loc.geofenceRadiusM };
}

const toFence = (f: { id: string; name: string; latitude: unknown; longitude: unknown; radiusM: number }): Fence =>
  ({ id: f.id, name: f.name, lat: Number(f.latitude), lng: Number(f.longitude), radiusM: f.radiusM });

/**
 * The fences an employee may punch inside: the active workplaces assigned to
 * them — directly, or through their department, business unit, location,
 * shift or manager — plus their office location's own fence, if it has one.
 */
export async function fencesForEmployee(employeeId: string, opts: { shiftId?: string | null } = {}): Promise<Fence[]> {
  const emp = await prisma.employee.findUniqueOrThrow({
    where: { id: employeeId },
    select: {
      id: true, tenantId: true, departmentId: true, businessUnitId: true, locationId: true, reportingManagerId: true,
      location: { select: { id: true, name: true, latitude: true, longitude: true, geofenceRadiusM: true } },
    },
  });
  const facts: FenceTargetFacts = {
    employeeId: emp.id, departmentId: emp.departmentId, businessUnitId: emp.businessUnitId,
    locationId: emp.locationId, reportingManagerId: emp.reportingManagerId, shiftId: opts.shiftId ?? null,
  };
  const rows = await prisma.geofence.findMany({ where: { tenantId: emp.tenantId, isActive: true }, select: fenceSelect, orderBy: { name: "asc" } });
  const fences = rows.filter((f) => assignmentReaches(f.assignments, facts)).map(toFence);
  const own = locationFence(emp.location);
  return own ? [...fences, own] : fences;
}

/**
 * Judge a punch's location against the employee's fences. A jump from the
 * last fix that no journey could make marks the attempt as suspected
 * spoofing for review; only the device's own "mock location" flag refuses.
 */
export async function judgePunchLocation(input: {
  employeeId: string; at: Date; shiftId: string | null; maxAccuracyM: number; fix: GeoFix | null;
}): Promise<{ verdict: GeoVerdict; mockSuspected: boolean }> {
  const fences = await fencesForEmployee(input.employeeId, { shiftId: input.shiftId });
  const verdict = evaluateGeofence({ fix: input.fix, fences, maxAccuracyM: input.maxAccuracyM });
  let mockSuspected = !!input.fix?.mocked;
  if (input.fix && !mockSuspected) {
    const prev = await prisma.geoPunchAttempt.findFirst({
      where: {
        employeeId: input.employeeId, latitude: { not: null }, longitude: { not: null },
        at: { gte: new Date(input.at.getTime() - TRAVEL_LOOKBACK_MS), lt: input.at },
      },
      orderBy: { at: "desc" }, select: { latitude: true, longitude: true, at: true },
    });
    if (prev && impossibleTravel({ lat: Number(prev.latitude), lng: Number(prev.longitude), at: prev.at }, { ...input.fix, at: input.at })) {
      mockSuspected = true;
    }
  }
  return { verdict, mockSuspected };
}

/** The audit row a geo-fence-checked punch attempt leaves, whatever the outcome. */
export async function recordGeoAttempt(a: {
  tenantId: string; employeeId: string; at: Date; direction: number; source: CaptureSource;
  fix: GeoFix | null; outcome: GeoPunchOutcome; reason: string;
  fence?: Fence | null; distanceM?: number | null; mockSuspected?: boolean;
  attendanceLogId?: string | null; attendanceRequestId?: string | null;
  ipAddress?: string | null; userAgent?: string | null;
}): Promise<string> {
  const row = await prisma.geoPunchAttempt.create({
    data: {
      tenantId: a.tenantId, employeeId: a.employeeId, at: a.at, direction: a.direction, source: a.source,
      latitude: a.fix?.lat ?? null, longitude: a.fix?.lng ?? null,
      accuracyM: a.fix?.accuracyM != null && Number.isFinite(a.fix.accuracyM) ? Math.round(a.fix.accuracyM) : null,
      outcome: a.outcome, reason: a.reason.slice(0, 500),
      geofenceId: a.fence?.id ?? null, geofenceName: a.fence?.name ?? null, distanceM: a.distanceM ?? null,
      mockSuspected: a.mockSuspected ?? false,
      attendanceLogId: a.attendanceLogId ?? null, attendanceRequestId: a.attendanceRequestId ?? null,
      ipAddress: a.ipAddress ?? null, userAgent: a.userAgent?.slice(0, 300) ?? null,
    },
    select: { id: true },
  });
  return row.id;
}

export interface GeofenceRosterRow {
  employeeId: string;
  name: string;
  employeeNumber: string;
  /** Their attendance policy requires the geo-fence. */
  requireGeofence: boolean;
  /** Their shift today and the policy's grace for a late arrival, for late / early checks. */
  shiftId: string | null;
  graceMinutes: number;
  /** Ids of the fences that apply (workplaces, and "location:<id>" for an office fence). */
  fenceIds: string[];
}

/**
 * Every current employee's fences, and whether their policy needs one —
 * resolved the way a punch is (an employee's own time-policy assignment,
 * else the tenant's default policy and first active shift), in a handful of
 * queries rather than one per employee.
 */
export async function geofenceRoster(tenantId: string, opts: { at?: Date; employeeIds?: string[] | null } = {}): Promise<{
  rows: GeofenceRosterRow[];
  fences: Array<Fence & { kind: string | null; isActive: boolean; assignmentCount: number }>;
}> {
  const at = opts.at ?? new Date();
  const [emps, assignments, defaultPolicy, defaultShift, fenceRows, locations] = await Promise.all([
    prisma.employee.findMany({
      where: { tenantId, status: { not: "EXITED" }, ...(opts.employeeIds ? { id: { in: opts.employeeIds } } : {}) },
      select: {
        id: true, displayName: true, firstName: true, lastName: true, employeeNumber: true,
        departmentId: true, businessUnitId: true, locationId: true, reportingManagerId: true,
      },
      orderBy: { firstName: "asc" },
    }),
    prisma.employeeTimePolicy.findMany({
      where: { employee: { tenantId }, effectiveFrom: { lte: at }, OR: [{ effectiveTo: null }, { effectiveTo: { gte: at } }] },
      orderBy: { effectiveFrom: "desc" },
      select: { employeeId: true, shiftId: true, attendancePolicy: { select: { requireGeofence: true, graceMinutes: true } } },
    }),
    prisma.attendancePolicy.findFirst({ where: { tenantId, isDefault: true, isActive: true }, select: { requireGeofence: true, graceMinutes: true } }),
    prisma.shift.findFirst({ where: { tenantId, isActive: true }, orderBy: { createdAt: "asc" }, select: { id: true } }),
    prisma.geofence.findMany({ where: { tenantId }, select: { ...fenceSelect, kind: true, isActive: true }, orderBy: { name: "asc" } }),
    prisma.location.findMany({ where: { tenantId }, select: { id: true, name: true, latitude: true, longitude: true, geofenceRadiusM: true } }),
  ]);
  const current = new Map<string, (typeof assignments)[number]>();
  for (const a of assignments) if (!current.has(a.employeeId)) current.set(a.employeeId, a);
  const officeFence = new Map(locations.map((l) => [l.id, locationFence(l)]));

  const rows = emps.map((e) => {
    const a = current.get(e.id);
    const facts: FenceTargetFacts = {
      employeeId: e.id, departmentId: e.departmentId, businessUnitId: e.businessUnitId, locationId: e.locationId,
      reportingManagerId: e.reportingManagerId, shiftId: a?.shiftId ?? defaultShift?.id ?? null,
    };
    const fenceIds = fenceRows.filter((f) => f.isActive && assignmentReaches(f.assignments, facts)).map((f) => f.id);
    const own = e.locationId ? officeFence.get(e.locationId) : null;
    if (own) fenceIds.push(own.id);
    const policy = a?.attendancePolicy ?? defaultPolicy;
    return {
      employeeId: e.id, name: e.displayName ?? `${e.firstName} ${e.lastName}`, employeeNumber: e.employeeNumber,
      requireGeofence: policy?.requireGeofence ?? false,
      shiftId: facts.shiftId, graceMinutes: policy?.graceMinutes ?? 15,
      fenceIds,
    };
  });
  const fences = [
    ...fenceRows.map((f) => ({ ...toFence(f), kind: f.kind as string, isActive: f.isActive, assignmentCount: f.assignments.length })),
    ...locations.flatMap((l) => {
      const f = locationFence(l);
      return f ? [{ ...f, kind: null, isActive: true, assignmentCount: 0 }] : [];
    }),
  ];
  return { rows, fences };
}

/**
 * Delete punch attempts, coordinates and all, older than the tenant's
 * retention: the longest `geoAuditRetentionDays` among its active attendance
 * policies, so no policy keeps less than it promises. Run nightly.
 */
export async function purgeGeoAttempts(tenantId: string, now: Date = new Date()): Promise<{ deleted: number; retentionDays: number }> {
  const agg = await prisma.attendancePolicy.aggregate({ where: { tenantId, isActive: true }, _max: { geoAuditRetentionDays: true } });
  const retentionDays = agg._max.geoAuditRetentionDays ?? 180;
  const res = await prisma.geoPunchAttempt.deleteMany({ where: { tenantId, at: { lt: new Date(now.getTime() - retentionDays * DAY) } } });
  return { deleted: res.count, retentionDays };
}
