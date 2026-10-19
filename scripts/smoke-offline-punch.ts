/**
 * Clock-in without signal, end to end: a punch recorded on the phone and
 * sent within the trusted window counts at the moment it was recorded; a
 * resend is harmless; one that arrives late is held for the manager, shows
 * in their Inbox and counts once approved; a punch from the future or more
 * than a day ago is refused. Uses Meera; her punches and requests from this
 * run are removed at the end.
 */
import { signInAs, setTestHeaders, formData as fd, check, section, report } from "./_test-bootstrap";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const MIN = 60_000;

async function main() {
  (globalThis as { React?: unknown }).React = await import("react");
  const time = await import("../apps/web/src/app/actions/time");
  const tr = await import("../apps/web/src/app/actions/time-requests");
  const { takeActionSources } = await import("../apps/web/src/app/(app)/inbox/_take/registry");
  const { viewerForUser } = await import("../apps/web/src/lib/context");
  const tenant = await prisma.tenant.findUniqueOrThrow({ where: { subdomain: "acme" } });
  const meera = await prisma.employee.findFirstOrThrow({ where: { tenantId: tenant.id, user: { email: "meera.krishnan@acme.test" } }, include: { reportingManager: { include: { user: true } } } });
  const manager = meera.reportingManager?.user;
  const since = new Date();
  // Times well clear of any real punch today.
  const base = Date.now() - 20 * MIN;

  console.log("\nOffline punches\n" + "=".repeat(72));
  try {
    setTestHeaders({ "x-forwarded-for": "198.51.100.71" });
    await signInAs("meera.krishnan@acme.test");

    section("Sent soon after");
    const quick = await time.syncOfflinePunchAction({ direction: "in", capturedAt: base + 12 * MIN });
    const log = await prisma.attendanceLog.findFirst({ where: { employeeId: meera.id, createdAt: { gte: since } }, orderBy: { createdAt: "desc" } });
    check("A punch sent within 15 minutes counts at once", quick.ok === true && quick.synced === true && log?.status === "VALID", quick.message);
    check("…at the moment it was recorded, from the phone", !!log && Math.abs(log.timestamp.getTime() - (base + 12 * MIN)) < 1000 && log.source === "MOBILE");
    const again = await time.syncOfflinePunchAction({ direction: "in", capturedAt: base + 12 * MIN });
    check("Sending it again is harmless", again.ok === true && again.synced === true && (await prisma.attendanceLog.count({ where: { employeeId: meera.id, createdAt: { gte: since } } })) === 1, again.message);

    section("Sent late");
    const late = await time.syncOfflinePunchAction({ direction: "out", capturedAt: Date.now() - 50 * MIN, comment: "Basement, no signal" });
    const held = await prisma.attendanceLog.findFirst({ where: { employeeId: meera.id, createdAt: { gte: since }, direction: 1 } });
    const req = held?.attendanceRequestId ? await prisma.attendanceRequest.findUnique({ where: { id: held.attendanceRequestId } }) : null;
    check("A punch arriving after 15 minutes waits for the manager", late.ok === true && held?.status === "PENDING" && req?.type === "OFFLINE_PUNCH", late.message);
    check("…with when it was recorded and how late it came", !!req && /Recorded offline at \d\d:\d\d, sent \d+ min later: Basement, no signal/.test(req.reason ?? ""), req?.reason ?? "");
    if (manager && req) {
      const v = await viewerForUser(manager.id);
      const sources = v ? await takeActionSources(v) : [];
      const lists = await Promise.all(sources.map((s) => s.list()));
      check("It is in the manager's Inbox", lists.flat().some((it) => it.id === req.id));
      await signInAs(manager.email);
      const ok = await tr.decideTimeRequestAction({}, fd({ entity: "AttendanceRequest", requestId: req.id, decision: "approve" }));
      check("Once the manager approves, the punch counts", ok.ok === true && (await prisma.attendanceLog.findUniqueOrThrow({ where: { id: held!.id } })).status === "VALID", ok.message);
      await signInAs("meera.krishnan@acme.test");
    } else {
      check("Meera has a manager to approve", false);
    }

    section("Refused");
    const future = await time.syncOfflinePunchAction({ direction: "in", capturedAt: Date.now() + 10 * MIN });
    check("A punch from the future is refused (and not retried)", future.ok === false && future.synced === true, future.message);
    const stale = await time.syncOfflinePunchAction({ direction: "in", capturedAt: Date.now() - 30 * 3_600_000 });
    check("A punch more than a day old is refused, pointing to a correction", stale.ok === false && /correction/.test(stale.message ?? ""), stale.message);
  } finally {
    setTestHeaders({});
    const logs = await prisma.attendanceLog.findMany({ where: { employeeId: meera.id, createdAt: { gte: since } }, select: { id: true, attendanceRequestId: true } });
    await prisma.attendanceLog.deleteMany({ where: { id: { in: logs.map((l) => l.id) } } });
    await prisma.attendanceRequest.deleteMany({ where: { employeeId: meera.id, type: "OFFLINE_PUNCH", createdAt: { gte: since } } });
    await prisma.notification.deleteMany({ where: { tenantId: tenant.id, createdAt: { gte: since }, OR: [{ title: { contains: "offline" } }, { body: { contains: "offline" } }] } });
    const { reprocessRange } = await import("@keka/services");
    const today = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate()));
    await reprocessRange(meera.id, new Date(today.getTime() - 86_400_000), today).catch(() => undefined);
    await prisma.$disconnect();
  }
  report("offline punches");
}

main().catch((e) => { console.error(e); process.exit(1); });
