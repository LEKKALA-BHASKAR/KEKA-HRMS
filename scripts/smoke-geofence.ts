/**
 * Geo-fenced attendance end to end, through the real actions and routes:
 * workplaces are configured only by attendance managers, validated, and
 * pinned to their tenant; a geo-fenced employee's punch is accepted only
 * inside an assigned, active workplace — refused with a reason when outside,
 * without a location, with a vague fix, with a simulated location, or with
 * no workplace assigned at all; a refused punch can go for approval with a
 * reason and counts once the manager approves; every checked attempt is
 * audited, exportable to those who may see it, and purged after retention.
 *
 * Uses Meera on a temporary policy, a temporary workplace far from every
 * real one, and a temporary rival tenant; everything is restored at the end.
 */
import { signInAs, formData as fd, check, section, report } from "./_test-bootstrap";
import { PrismaClient } from "@prisma/client";
import { NextRequest } from "next/server";

const prisma = new PrismaClient();
// A workplace in New Delhi, far from Acme's offices; 0.001° of latitude is ~111 m.
const SITE = { lat: 28.6139, lng: 77.209 };

async function denied(fn: () => Promise<unknown>) {
  try { await fn(); return false; } catch (e) { return /HTTP_ERROR_FALLBACK;403/.test((e as { digest?: string }).digest ?? ""); }
}
/** Run an action that ends in redirect(); return where it sent the browser. */
async function redirected(fn: () => Promise<unknown>): Promise<string | null> {
  try { await fn(); return null; } catch (e) {
    const d = (e as { digest?: string }).digest ?? "";
    if (!d.startsWith("NEXT_REDIRECT")) throw e;
    return d.split(";")[2] ?? null;
  }
}

async function main() {
  const geo = await import("../apps/web/src/app/actions/geofence");
  const time = await import("../apps/web/src/app/actions/time");
  const tr = await import("../apps/web/src/app/actions/time-requests");
  const exportRoute = await import("../apps/web/src/app/(app)/time/geofences/audit/export/route");
  const svc = await import("@keka/services");
  const tenant = await prisma.tenant.findUniqueOrThrow({ where: { subdomain: "acme" } });
  const meera = await prisma.employee.findFirstOrThrow({ where: { tenantId: tenant.id, user: { email: "meera.krishnan@acme.test" } } });
  const since = new Date();
  const today = new Date(`${new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10)}T00:00:00Z`);
  await prisma.attendanceLog.deleteMany({ where: { employeeId: meera.id, timestamp: { gte: new Date(Date.now() - 120_000) } } });

  // Meera's own fences (the demo office) are switched off while the suite runs,
  // so the only workplace that can reach her is the one created here.
  const policy = await prisma.attendancePolicy.create({
    data: { tenantId: tenant.id, name: "Smoke geofence policy", allowWebClockIn: true, allowMobileClockIn: true, requireGeofence: true, geofenceExceptionAllowed: true, geofenceMaxAccuracyM: 100 },
  });
  const assignment = await prisma.employeeTimePolicy.create({ data: { employeeId: meera.id, attendancePolicyId: policy.id, effectiveFrom: new Date(today.getTime() - 86_400_000) } });
  const hers = (await svc.fencesForEmployee(meera.id)).filter((f) => !f.id.startsWith("location:")).map((f) => f.id);
  await prisma.geofence.updateMany({ where: { id: { in: hers } }, data: { isActive: false } });
  const loc = meera.locationId ? await prisma.location.findUnique({ where: { id: meera.locationId } }) : null;
  const locBefore = loc ? { latitude: loc.latitude, longitude: loc.longitude, geofenceRadiusM: loc.geofenceRadiusM } : null;
  if (loc) await prisma.location.update({ where: { id: loc.id }, data: { geofenceRadiusM: null } });

  await prisma.tenant.deleteMany({ where: { subdomain: "geo-rival-smoke" } });
  const rival = await prisma.tenant.create({ data: { subdomain: "geo-rival-smoke", name: "Geo Rival" } });
  const rivalFence = await prisma.geofence.create({ data: { tenantId: rival.id, name: "Rival office", latitude: SITE.lat, longitude: SITE.lng, radiusM: 200 } });
  const rivalDept = await prisma.department.create({ data: { tenantId: rival.id, name: "Rival department" } });
  const rivalAssign = await prisma.geofenceAssignment.create({ data: { tenantId: rival.id, geofenceId: rivalFence.id, scope: "EVERYONE", targetId: "*" } });

  let siteId: string | null = null;
  const punch = (fields: Record<string, string>) => time.clockAction({}, fd(fields));
  const at = (dLat: number, accuracy = "15") => ({ latitude: String(SITE.lat + dLat), longitude: String(SITE.lng), accuracy });
  const attempts = () => prisma.geoPunchAttempt.findMany({ where: { employeeId: meera.id, at: { gte: since } }, orderBy: { at: "asc" } });

  console.log("\nGeo-fenced attendance\n" + "=".repeat(72));
  try {
    // -----------------------------------------------------------------------
    section("Configuring workplaces");
    await signInAs("meera.krishnan@acme.test");
    check("An employee cannot create a workplace", await denied(() => geo.saveGeofenceAction({}, fd({ name: "Mine", kind: "OFFICE", latitude: String(SITE.lat), longitude: String(SITE.lng), radiusM: "200", isActive: "on" }))));
    await signInAs("vikram.menon@acme.test");
    const tiny = await geo.saveGeofenceAction({}, fd({ name: "Smoke site", kind: "PROJECT_SITE", latitude: String(SITE.lat), longitude: String(SITE.lng), radiusM: "5", isActive: "on" }));
    check("A radius under 25 m is refused", tiny.ok === false && !!tiny.errors?.radiusM, tiny.errors?.radiusM);
    const nowhere = await geo.saveGeofenceAction({}, fd({ name: "Smoke site", kind: "PROJECT_SITE", latitude: "0", longitude: "0", radiusM: "200", isActive: "on" }));
    check("Coordinates of 0, 0 are refused", nowhere.ok === false && !!nowhere.errors?.latitude, nowhere.errors?.latitude);
    const to = await redirected(() => geo.saveGeofenceAction({}, fd({ name: "Smoke site", kind: "PROJECT_SITE", address: "Connaught Place", latitude: String(SITE.lat), longitude: String(SITE.lng), radiusM: "150", isActive: "on" })));
    siteId = to?.match(/\/time\/geofences\/([^?]+)/)?.[1] ?? null;
    check("An attendance manager creates one and lands on its page", !!siteId && (await prisma.geofence.count({ where: { id: siteId, tenantId: tenant.id } })) === 1, to ?? "");
    const dup = await geo.saveGeofenceAction({}, fd({ name: "Smoke site", kind: "OFFICE", latitude: String(SITE.lat), longitude: String(SITE.lng), radiusM: "200", isActive: "on" }));
    check("A second workplace with the same name is refused", dup.ok === false && !!dup.errors?.name, dup.message);
    const edit = await geo.saveGeofenceAction({}, fd({ id: siteId!, name: "Smoke site", kind: "PROJECT_SITE", latitude: String(SITE.lat), longitude: String(SITE.lng), radiusM: "200", isActive: "on" }));
    const edited = await prisma.auditLog.findFirst({ where: { tenantId: tenant.id, entityType: "Geofence", entityId: siteId!, action: "UPDATE" }, orderBy: { createdAt: "desc" } });
    check("Editing the radius is saved and audited with old and new values", edit.ok === true && (edited?.oldValue as { radiusM?: number })?.radiusM === 150 && (edited?.newValue as { radiusM?: number })?.radiusM === 200, edit.message);

    section("Assignments stay inside the tenant");
    const ghost = await geo.addGeofenceAssignmentAction({}, fd({ geofenceId: siteId!, scope: "EMPLOYEE", targetId: "not-an-employee" }));
    check("An unknown employee cannot be assigned", ghost.ok === false && /not in your organisation/.test(ghost.message ?? ""), ghost.message);
    const foreign = await geo.addGeofenceAssignmentAction({}, fd({ geofenceId: siteId!, scope: "DEPARTMENT", targetId: rivalDept.id }));
    check("Another tenant's department cannot be assigned", foreign.ok === false && /not in your organisation/.test(foreign.message ?? ""), foreign.message);
    const steal = await geo.saveGeofenceAction({}, fd({ id: rivalFence.id, name: "Taken over", kind: "OFFICE", latitude: String(SITE.lat), longitude: String(SITE.lng), radiusM: "200", isActive: "on" }));
    check("Another tenant's workplace cannot be edited", steal.ok === false && /not found/i.test(steal.message ?? "") && (await prisma.geofence.findUniqueOrThrow({ where: { id: rivalFence.id } })).name === "Rival office", steal.message);
    const intoRival = await geo.addGeofenceAssignmentAction({}, fd({ geofenceId: rivalFence.id, scope: "EVERYONE" }));
    check("…nor assigned", intoRival.ok === false && /not found/i.test(intoRival.message ?? ""), intoRival.message);
    const unassignRival = await geo.removeGeofenceAssignmentAction({}, fd({ id: rivalAssign.id }));
    check("…nor have its assignments removed", unassignRival.ok === false && (await prisma.geofenceAssignment.count({ where: { id: rivalAssign.id } })) === 1, unassignRival.message);
    const delRival = await geo.deleteGeofenceAction({}, fd({ id: rivalFence.id }));
    check("…nor be deleted", delRival.ok === false && (await prisma.geofence.count({ where: { id: rivalFence.id } })) === 1, delRival.message);

    // -----------------------------------------------------------------------
    section("Never silently accepted");
    await signInAs("meera.krishnan@acme.test");
    const noFence = await punch({ direction: "in", ...at(0) });
    check("With no workplace assigned, clock-in is refused — not let through", noFence.ok !== true && /no workplace geo-fence is assigned/.test(noFence.message ?? "") && noFence.data?.geoOutcome === "REJECTED_NO_GEOFENCE", noFence.message);

    await signInAs("vikram.menon@acme.test");
    const add = await geo.addGeofenceAssignmentAction({}, fd({ geofenceId: siteId!, scope: "EMPLOYEE", targetId: meera.id }));
    check("Assigning the workplace to Meera", add.ok === true, add.message);
    const again = await geo.addGeofenceAssignmentAction({}, fd({ geofenceId: siteId!, scope: "EMPLOYEE", targetId: meera.id }));
    check("…once only", again.ok === false && /already assigned/.test(again.message ?? ""), again.message);

    await signInAs("meera.krishnan@acme.test");
    const noLoc = await punch({ direction: "in" });
    check("No location: refused, saying how to fix it", noLoc.ok !== true && /allow this site to use your location/.test(noLoc.message ?? "") && noLoc.data?.exceptionAllowed === true, noLoc.message);
    const vague = await punch({ direction: "in", ...at(0, "500") });
    check("A fix accurate only to 500 m: refused as too uncertain", vague.ok !== true && /accurate to about 500 m/.test(vague.message ?? ""), vague.message);
    const far = await punch({ direction: "in", ...at(0.02) });
    check("2.2 km away: refused with the distance and the workplace", far.ok !== true && /2\.2 km from Smoke site/.test(far.message ?? "") && far.data?.geoOutcome === "REJECTED_OUTSIDE", far.message);
    const fake = await punch({ direction: "in", ...at(0), mocked: "1" });
    check("A simulated location is refused even at the centre", fake.ok !== true && /simulated/.test(fake.message ?? "") && fake.data?.exceptionAllowed === false, fake.message);
    check("Nothing was recorded for any refusal", (await prisma.attendanceLog.count({ where: { employeeId: meera.id, createdAt: { gte: since } } })) === 0);

    // -----------------------------------------------------------------------
    section("Exception for approval");
    const noReason = await punch({ direction: "in", ...at(0.02), exception: "1" });
    check("An exception needs a reason", noReason.ok !== true && /Say why/.test(noReason.message ?? ""), noReason.message);
    const fakeEx = await punch({ direction: "in", ...at(0), mocked: "1", exception: "1", exceptionReason: "trust me" });
    check("A simulated location cannot be sent as an exception", fakeEx.ok !== true && /simulated/.test(fakeEx.message ?? ""), fakeEx.message);
    const ex = await punch({ direction: "in", ...at(0.02), exception: "1", exceptionReason: "Client workshop at their office" });
    const held = await prisma.attendanceLog.findFirst({ where: { employeeId: meera.id, createdAt: { gte: since } }, orderBy: { createdAt: "desc" } });
    const req = held?.attendanceRequestId ? await prisma.attendanceRequest.findUnique({ where: { id: held.attendanceRequestId } }) : null;
    check("With a reason it is sent for approval", ex.ok === true && /sent to your manager for approval/.test(ex.message ?? ""), ex.message);
    check("…held as a pending punch, keeping where it came from", held?.status === "PENDING" && Number(held.latitude) > 28.6, `${held?.status} ${held?.latitude}`);
    check("…under a geo-fence exception request that tells the approver how far and why", req?.type === "GEOFENCE_EXCEPTION" && /2\.2 km from Smoke site/.test(req.reason ?? "") && /Client workshop/.test(req.reason ?? ""), req?.reason ?? "");
    check("She cannot approve her own exception", (await tr.decideTimeRequestAction({}, fd({ entity: "AttendanceRequest", requestId: req!.id, decision: "approve" }))).ok !== true);
    await signInAs("ananya.ghosh@acme.test");
    const approve = await tr.decideTimeRequestAction({}, fd({ entity: "AttendanceRequest", requestId: req!.id, decision: "approve" }));
    const counted = await prisma.attendanceLog.findUniqueOrThrow({ where: { id: held!.id } });
    check("Her manager approves it, and the punch counts", approve.ok === true && counted.status === "VALID", `${approve.message} → ${counted.status}`);
    // Back-date it a few minutes, so the clock-ins below are not duplicates of it.
    await prisma.attendanceLog.update({ where: { id: held!.id }, data: { timestamp: new Date(held!.timestamp.getTime() - 5 * 60_000) } });

    // -----------------------------------------------------------------------
    section("Inside the fence");
    await signInAs("meera.krishnan@acme.test");
    const inside = await punch({ direction: "out", ...at(0.001, "20") });
    const log = await prisma.attendanceLog.findFirst({ where: { employeeId: meera.id, direction: 1, createdAt: { gte: since } }, orderBy: { createdAt: "desc" } });
    check("111 m from the centre of a 200 m fence: clocked out", inside.ok === true && /Clocked out/.test(inside.message ?? ""), inside.message);
    check("…recorded as a valid punch with its location", log?.status === "VALID" && !!log.latitude, `${log?.status}`);
    const edge = await punch({ direction: "in", ...at(0.0025, "80") });
    check("278 m away with 80 m accuracy: the benefit of the doubt", edge.ok === true, edge.message);
    const twice = await punch({ direction: "in", ...at(0.0025, "80") });
    check("The same punch a moment later is a duplicate", twice.ok !== true && /Already recorded/.test(twice.message ?? ""), twice.message);
    await prisma.geofence.update({ where: { id: siteId! }, data: { isActive: false } });
    const off = await punch({ direction: "out", ...at(0) });
    check("An inactive workplace admits no one", off.ok !== true && off.data?.geoOutcome === "REJECTED_NO_GEOFENCE", off.message);
    await prisma.geofence.update({ where: { id: siteId! }, data: { isActive: true } });

    // -----------------------------------------------------------------------
    section("Audit trail");
    const rows = await attempts();
    const outcomes = rows.map((r) => r.outcome);
    for (const o of ["REJECTED_NO_GEOFENCE", "REJECTED_NO_LOCATION", "REJECTED_INACCURATE", "REJECTED_OUTSIDE", "REJECTED_MOCK_LOCATION", "EXCEPTION_REQUESTED", "ACCEPTED", "REJECTED_DUPLICATE"] as const) {
      check(`Attempt recorded: ${o}`, outcomes.includes(o));
    }
    const acc = rows.find((r) => r.outcome === "ACCEPTED" && r.attendanceLogId === log?.id);
    check("An accepted attempt names the workplace, the distance and its punch", acc?.geofenceId === siteId && acc.geofenceName === "Smoke site" && acc.distanceM === 111, `${acc?.geofenceName} ${acc?.distanceM}`);
    const exRow = rows.find((r) => r.outcome === "EXCEPTION_REQUESTED");
    check("The exception attempt links to its request", exRow?.attendanceRequestId === req?.id);
    check("A refused attempt keeps its coordinates and accuracy", rows.some((r) => r.outcome === "REJECTED_INACCURATE" && r.accuracyM === 500 && !!r.latitude));
    check("The device's own mock flag marks the attempt", rows.some((r) => r.outcome === "REJECTED_MOCK_LOCATION" && r.mockSuspected));

    const exportCsv = async (q: string) => exportRoute.GET(new NextRequest(`http://acme.localhost/time/geofences/audit/export?${q}`));
    await signInAs("vikram.menon@acme.test");
    const res = await exportCsv(`q=${encodeURIComponent(meera.employeeNumber)}`);
    const csv = await res.text();
    check("An attendance manager exports the attempts as CSV", res.status === 200 && /^When \(IST\),Employee number/.test(csv) && csv.includes("Outside the geo-fence") && csv.includes("Smoke site"), String(res.status));
    check("…and the export is itself audited", (await prisma.auditLog.count({ where: { tenantId: tenant.id, action: "EXPORT", entityType: "GeoPunchAttempt", createdAt: { gte: since } } })) >= 1);
    const outcomeOnly = await (await exportCsv(`q=${meera.employeeNumber}&outcome=ACCEPTED`)).text();
    check("…filtered the same way as the page", !outcomeOnly.includes("Outside the geo-fence") && outcomeOnly.includes("Accepted"));
    await signInAs("aditya.verma@acme.test");
    check("An employee cannot export anyone's locations", (await exportCsv("")).status === 403);
    // A reporting manager views attendance for her own reporting line only.
    const ananya = await prisma.employee.findFirstOrThrow({ where: { tenantId: tenant.id, user: { email: "ananya.ghosh@acme.test" } }, select: { id: true } });
    const team = new Set<string>();
    for (let frontier = [ananya.id]; frontier.length;) {
      const next = await prisma.employee.findMany({ where: { reportingManagerId: { in: frontier } }, select: { id: true, employeeNumber: true } });
      frontier = next.filter((e) => !team.has(e.employeeNumber)).map((e) => { team.add(e.employeeNumber); return e.id; });
    }
    const outsider = await prisma.employee.findFirstOrThrow({ where: { tenantId: tenant.id, employeeNumber: { notIn: [...team] }, id: { not: ananya.id } }, select: { id: true, employeeNumber: true } });
    await prisma.geoPunchAttempt.create({ data: { tenantId: tenant.id, employeeId: outsider.id, direction: 0, source: "WEB", outcome: "REJECTED_OUTSIDE", reason: "Smoke: outside her team" } });
    await signInAs("ananya.ghosh@acme.test");
    const mgr = await exportCsv("");
    const mgrNumbers = svc.parseCsv(await mgr.text()).slice(1).map((r) => r[1]);
    check("A manager exports her own team's attempts only", mgr.status === 200 && mgrNumbers.includes(meera.employeeNumber) && mgrNumbers.every((n) => team.has(n)), `${mgr.status} ${[...new Set(mgrNumbers)].join(" ")}`);
    await prisma.geoPunchAttempt.deleteMany({ where: { employeeId: outsider.id, reason: "Smoke: outside her team" } });

    // -----------------------------------------------------------------------
    section("Retention");
    const old = await prisma.geoPunchAttempt.create({
      data: { tenantId: tenant.id, employeeId: meera.id, at: new Date(Date.now() - 400 * 86_400_000), direction: 0, source: "WEB", outcome: "ACCEPTED", reason: "Smoke: old attempt", latitude: SITE.lat, longitude: SITE.lng },
    });
    const purge = await svc.purgeGeoAttempts(tenant.id);
    check("Attempts older than the retention are deleted, coordinates and all", purge.deleted >= 1 && (await prisma.geoPunchAttempt.count({ where: { id: old.id } })) === 0, JSON.stringify(purge));
    check("…recent ones stay", (await attempts()).length === rows.length);
  } finally {
    // ---- Clean up, so the suite can run again ----
    await prisma.geoPunchAttempt.deleteMany({ where: { employeeId: meera.id, at: { gte: new Date(since.getTime() - 1000) } } });
    await prisma.geoPunchAttempt.deleteMany({ where: { employeeId: meera.id, reason: "Smoke: old attempt" } });
    await prisma.attendanceLog.deleteMany({ where: { employeeId: meera.id, createdAt: { gte: since } } });
    await prisma.attendanceRequest.deleteMany({ where: { employeeId: meera.id, type: "GEOFENCE_EXCEPTION", createdAt: { gte: since } } });
    if (siteId) await prisma.geofence.deleteMany({ where: { id: siteId } });
    await prisma.geofence.deleteMany({ where: { tenantId: tenant.id, name: "Smoke site" } });
    await prisma.geofence.updateMany({ where: { id: { in: hers } }, data: { isActive: true } });
    if (loc && locBefore) await prisma.location.update({ where: { id: loc.id }, data: locBefore });
    await prisma.employeeTimePolicy.delete({ where: { id: assignment.id } });
    await prisma.attendancePolicy.delete({ where: { id: policy.id } });
    await prisma.tenant.delete({ where: { id: rival.id } });
    await svc.processAttendance({ employeeIds: [meera.id], from: today, to: today });
    await prisma.notification.deleteMany({ where: { tenantId: tenant.id, createdAt: { gte: since }, body: { contains: "Client workshop" } } });
    await prisma.auditLog.deleteMany({ where: { tenantId: tenant.id, createdAt: { gte: since }, entityType: { in: ["Geofence", "GeofenceAssignment", "GeoPunchAttempt"] } } });
  }
  report("Geo-fenced attendance");
}

main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => prisma.$disconnect());
