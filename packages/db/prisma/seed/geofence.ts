import type { PrismaClient } from "@prisma/client";

/**
 * Geo-fenced attendance demo: a workplace for each Acme office (real
 * coordinates), each assigned to the people based there; a client site for
 * Customer Success; and a "Geo-fenced attendance" policy — the default
 * policy with geo-fencing switched on — for two Chennai employees, so the
 * refusal and exception flow can be tried. Nobody else's policy changes, so
 * every other demo account clocks in as before.
 *
 * Idempotent: workplaces are upserted by name, assignments by their key, and
 * an employee already on the policy is left alone.
 */

const OFFICES: Record<string, { kind: "OFFICE" | "BRANCH"; lat: number; lng: number; radiusM: number; address: string }> = {
  "Bengaluru HQ": { kind: "OFFICE", lat: 12.9352, lng: 77.6245, radiusM: 200, address: "80 Feet Road, Koramangala, Bengaluru" },
  "Mumbai Office": { kind: "BRANCH", lat: 19.0596, lng: 72.8656, radiusM: 150, address: "G Block, Bandra Kurla Complex, Mumbai" },
  "Chennai Delivery Centre": { kind: "BRANCH", lat: 12.9611, lng: 80.242, radiusM: 250, address: "Rajiv Gandhi Salai, Perungudi, Chennai" },
  "Hyderabad Office": { kind: "BRANCH", lat: 17.4474, lng: 78.3762, radiusM: 200, address: "HITEC City, Madhapur, Hyderabad" },
};
const CLIENT_SITE = { name: "Client site — Guindy", kind: "CLIENT_SITE" as const, lat: 13.0067, lng: 80.2206, radiusM: 300, address: "SIDCO Industrial Estate, Guindy, Chennai" };
const POLICY = "Geo-fenced attendance";
/** Suresh Babu (Customer Success) and Shreya Banerjee, both in Chennai. */
const GEO_EMPLOYEES = ["ACM0017", "ACM0030"];

export async function seedGeofences(prisma: PrismaClient, ctx: { tenantId: string; today?: Date }) {
  const { tenantId } = ctx;
  const now = ctx.today ?? new Date();
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  let fences = 0, assignments = 0, onPolicy = 0;

  const fence = (f: { name: string; kind: "OFFICE" | "BRANCH" | "CLIENT_SITE"; lat: number; lng: number; radiusM: number; address: string }) => {
    const data = { kind: f.kind, latitude: f.lat, longitude: f.lng, radiusM: f.radiusM, address: f.address, isActive: true };
    fences++;
    return prisma.geofence.upsert({ where: { tenantId_name: { tenantId, name: f.name } }, create: { tenantId, name: f.name, ...data }, update: data });
  };
  const assign = async (geofenceId: string, scope: "LOCATION" | "DEPARTMENT", targetId: string) => {
    await prisma.geofenceAssignment.upsert({
      where: { geofenceId_scope_targetId: { geofenceId, scope, targetId } },
      create: { tenantId, geofenceId, scope, targetId }, update: {},
    });
    assignments++;
  };

  for (const loc of await prisma.location.findMany({ where: { tenantId }, select: { id: true, name: true } })) {
    const office = OFFICES[loc.name];
    if (!office) continue;
    const g = await fence({ name: loc.name, ...office });
    await assign(g.id, "LOCATION", loc.id);
  }
  const site = await fence(CLIENT_SITE);
  const cs = await prisma.department.findFirst({ where: { tenantId, name: "Customer Success" }, select: { id: true } });
  if (cs) await assign(site.id, "DEPARTMENT", cs.id);

  // The default policy's rules, with web and mobile clock-in fenced.
  const base = await prisma.attendancePolicy.findFirst({ where: { tenantId, isDefault: true } });
  let policy = await prisma.attendancePolicy.findFirst({ where: { tenantId, name: POLICY }, select: { id: true } });
  if (!policy) {
    const { id: _id, name: _name, isDefault: _d, createdAt: _c, updatedAt: _u, tenantId: _t, ipAllowList, ...rules } = base ?? ({} as NonNullable<typeof base>);
    policy = await prisma.attendancePolicy.create({
      data: {
        ...(base ? rules : {}),
        ...(Array.isArray(ipAllowList) ? { ipAllowList } : {}),
        tenantId, name: POLICY, isDefault: false, isActive: true,
        description: "Web and mobile clock-in only inside an assigned workplace. A refused punch can be sent to the manager with a reason.",
        allowWebClockIn: true, allowMobileClockIn: true,
        requireGeofence: true, geofenceMaxAccuracyM: 100, geofenceExceptionAllowed: true, geoAuditRetentionDays: 180,
      },
      select: { id: true },
    });
  }

  for (const number of GEO_EMPLOYEES) {
    const emp = await prisma.employee.findFirst({ where: { tenantId, employeeNumber: number }, select: { id: true } });
    if (!emp) continue;
    const current = await prisma.employeeTimePolicy.findFirst({
      where: { employeeId: emp.id, effectiveFrom: { lte: today }, OR: [{ effectiveTo: null }, { effectiveTo: { gte: today } }] },
      orderBy: { effectiveFrom: "desc" },
    });
    if (current?.attendancePolicyId === policy.id) { onPolicy++; continue; }
    // Same shift, weekly offs and holidays; only the attendance policy changes, from today.
    const keep = { shiftId: current?.shiftId ?? null, weeklyOffPolicyId: current?.weeklyOffPolicyId ?? null, holidayCalendarId: current?.holidayCalendarId ?? null, trackAttendance: current?.trackAttendance ?? true };
    if (current && current.effectiveFrom.getTime() === today.getTime()) {
      await prisma.employeeTimePolicy.update({ where: { id: current.id }, data: { attendancePolicyId: policy.id } });
    } else {
      if (current && current.effectiveTo === null) {
        await prisma.employeeTimePolicy.update({ where: { id: current.id }, data: { effectiveTo: new Date(today.getTime() - 86_400_000) } });
      }
      await prisma.employeeTimePolicy.create({ data: { employeeId: emp.id, attendancePolicyId: policy.id, effectiveFrom: today, ...keep } });
    }
    onPolicy++;
  }
  return { fences, assignments, onPolicy };
}
