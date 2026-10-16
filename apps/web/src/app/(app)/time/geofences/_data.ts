import "server-only";
import { prisma } from "@keka/db";
import { PERMISSIONS } from "@keka/rbac";
import { geofenceRoster, type GeofenceRosterRow } from "@keka/services";
import { can, type Viewer } from "@/lib/context";
import { scopedEmployeeIds } from "@/lib/scope";

const P = PERMISSIONS;
const IST = 330 * 60_000;
const DAY = 86_400_000;

/**
 * Who may open geo-fencing, and whose attendance they see. Every employee
 * holds attendance-view over their own record, so that alone does not
 * count: attendance managers may, and so may anyone whose attendance view
 * reaches beyond themselves — an HR role, or a manager for their team.
 * Returns null when the viewer may not; `scope` null means everyone.
 */
export async function geofenceAccess(viewer: Viewer): Promise<{ manage: boolean; scope: string[] | null } | null> {
  const manage = can(viewer, P.ATTENDANCE_MANAGE);
  const [managed, viewed] = await Promise.all([
    manage ? scopedEmployeeIds(viewer, P.ATTENDANCE_MANAGE) : Promise.resolve([] as string[]),
    can(viewer, P.ATTENDANCE_VIEW) ? scopedEmployeeIds(viewer, P.ATTENDANCE_VIEW) : Promise.resolve([] as string[]),
  ]);
  const scope = managed === null || viewed === null ? null : [...new Set([...managed, ...viewed])];
  const beyondSelf = scope === null || scope.some((id) => id !== viewer.employee?.id);
  return manage || beyondSelf ? { manage, scope } : null;
}

/** UTC instant of today's local (IST) midnight. */
export function istDayStart(now: Date): Date {
  const local = new Date(now.getTime() + IST);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - IST);
}
/** "09:42", IST. */
export const istTime = (d: Date) => new Date(d.getTime() + IST).toISOString().slice(11, 16);
/** A shift's "HH:MM" on the local day starting at `dayStart`, as a UTC instant. */
const shiftInstant = (dayStart: Date, hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return new Date(dayStart.getTime() + (h * 60 + m) * 60_000);
};

export interface LivePerson { employeeId: string; name: string; at: Date; lat: number | null; lng: number | null }
export interface LiveFence {
  id: string; name: string; kind: string | null; lat: number; lng: number; radiusM: number; isActive: boolean;
  assignmentCount: number; covered: number; insideNow: LivePerson[];
}

/**
 * Who is where, now: per workplace, the people clocked in inside it; the
 * people clocked in outside every fence on an exception awaiting approval;
 * today's refused attempts; and today's late arrivals, early departures and
 * yesterday's missing clock-outs among geo-fenced employees. Only employees
 * the viewer may see are counted.
 */
export async function liveGeofenceStatus(viewer: Viewer, scope: string[] | null, now = new Date()) {
  const { rows, fences } = await geofenceRoster(viewer.tenantId, { at: now, employeeIds: scope });
  const geoRows = rows.filter((r) => r.requireGeofence || r.fenceIds.length > 0);
  const byId = new Map(geoRows.map((r) => [r.employeeId, r]));
  const ids = geoRows.map((r) => r.employeeId);
  const today = istDayStart(now);
  const yesterday = new Date(today.getTime() - DAY);

  const [logs, attempts, shifts] = await Promise.all([
    ids.length ? prisma.attendanceLog.findMany({
      where: { tenantId: viewer.tenantId, employeeId: { in: ids }, timestamp: { gte: yesterday, lte: now }, status: { in: ["VALID", "PENDING"] } },
      orderBy: { timestamp: "asc" },
      select: { id: true, employeeId: true, timestamp: true, direction: true, status: true, latitude: true, longitude: true },
    }) : [],
    ids.length ? prisma.geoPunchAttempt.findMany({
      where: { tenantId: viewer.tenantId, employeeId: { in: ids }, at: { gte: today } },
      orderBy: { at: "desc" },
      select: { id: true, employeeId: true, at: true, direction: true, outcome: true, reason: true, geofenceId: true, geofenceName: true, distanceM: true, attendanceLogId: true, mockSuspected: true },
    }) : [],
    prisma.shift.findMany({ where: { tenantId: viewer.tenantId }, select: { id: true, startTime: true, endTime: true, crossesMidnight: true } }),
  ]);
  const shiftById = new Map(shifts.map((s) => [s.id, s]));
  const attemptByLog = new Map(attempts.filter((a) => a.attendanceLogId).map((a) => [a.attendanceLogId!, a]));
  const name = (id: string) => byId.get(id)?.name ?? "—";

  // Each employee's punches, split into yesterday and today.
  const todayLogs = new Map<string, typeof logs>();
  const yesterdayLogs = new Map<string, typeof logs>();
  for (const l of logs) {
    const bucket = l.timestamp >= today ? todayLogs : yesterdayLogs;
    bucket.set(l.employeeId, [...(bucket.get(l.employeeId) ?? []), l]);
  }

  const insideByFence = new Map<string, LivePerson[]>();
  const outsidePending: LivePerson[] = [];
  const notChecked: LivePerson[] = [];
  const late: Array<LivePerson & { minutes: number }> = [];
  const early: Array<LivePerson & { minutes: number }> = [];
  const missingOut: LivePerson[] = [];

  for (const r of geoRows) {
    const mine = todayLogs.get(r.employeeId) ?? [];
    const valid = mine.filter((l) => l.status === "VALID");
    const last = mine[mine.length - 1];
    if (last && last.direction === 0) {
      const person: LivePerson = { employeeId: r.employeeId, name: r.name, at: last.timestamp, lat: num(last.latitude), lng: num(last.longitude) };
      const attempt = attemptByLog.get(last.id);
      if (last.status === "PENDING") outsidePending.push(person);
      else if (attempt?.outcome === "ACCEPTED" && attempt.geofenceId) insideByFence.set(attempt.geofenceId, [...(insideByFence.get(attempt.geofenceId) ?? []), person]);
      else notChecked.push(person);
    }
    const shift = r.shiftId ? shiftById.get(r.shiftId) : undefined;
    const firstIn = valid.find((l) => l.direction === 0);
    if (shift && firstIn) {
      const lateBy = Math.round((firstIn.timestamp.getTime() - shiftInstant(today, shift.startTime).getTime()) / 60_000);
      if (lateBy > r.graceMinutes) late.push({ employeeId: r.employeeId, name: r.name, at: firstIn.timestamp, lat: null, lng: null, minutes: lateBy });
    }
    const lastValid = valid[valid.length - 1];
    if (shift && !shift.crossesMidnight && lastValid?.direction === 1) {
      const earlyBy = Math.round((shiftInstant(today, shift.endTime).getTime() - lastValid.timestamp.getTime()) / 60_000);
      if (earlyBy > 0) early.push({ employeeId: r.employeeId, name: r.name, at: lastValid.timestamp, lat: null, lng: null, minutes: earlyBy });
    }
    const y = (yesterdayLogs.get(r.employeeId) ?? []).filter((l) => l.status === "VALID");
    if (y.length && y[y.length - 1].direction === 0 && !(shift?.crossesMidnight)) {
      missingOut.push({ employeeId: r.employeeId, name: r.name, at: y[y.length - 1].timestamp, lat: null, lng: null });
    }
  }

  const covered = new Map<string, number>();
  for (const r of geoRows) for (const f of r.fenceIds) covered.set(f, (covered.get(f) ?? 0) + 1);
  const liveFences: LiveFence[] = fences.map((f) => ({
    ...f, covered: covered.get(f.id) ?? 0, insideNow: insideByFence.get(f.id) ?? [],
  }));

  const refused = attempts.filter((a) => a.outcome.startsWith("REJECTED_"));
  return {
    fences: liveFences,
    roster: geoRows,
    /** Geo-fenced employees with no fence they could clock in at. */
    stranded: geoRows.filter((r) => r.requireGeofence && r.fenceIds.length === 0),
    geofencedCount: geoRows.filter((r) => r.requireGeofence).length,
    outsidePending, notChecked, late, early, missingOut,
    refused: refused.map((a) => ({ ...a, name: name(a.employeeId) })),
    suspected: attempts.filter((a) => a.mockSuspected).map((a) => ({ ...a, name: name(a.employeeId) })),
    insideCount: [...insideByFence.values()].reduce((n, l) => n + l.length, 0),
  };
}

export type LiveStatus = Awaited<ReturnType<typeof liveGeofenceStatus>>;
export type { GeofenceRosterRow };

const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
