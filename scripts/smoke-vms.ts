/**
 * BOSS VMS (visitor management) end to end, through the real actions, pages
 * and routes:
 * - an employee invites a guest (who is emailed a pass) and decides walk-ins;
 *   only the front desk checks in and out, and only settings holders manage
 *   the watchlist, devices and kiosk;
 * - check-in honours the pass window, the agreement and ID requirements,
 *   issues a badge and tells the host;
 * - the watchlist blocks or alerts at invitation and at check-in;
 * - the lobby kiosk runs walk-in → host approval → self check-in;
 * - camera and door events check visitors in and out, record attendance
 *   from a recognised face, alert security and ignore resends;
 * - the roll-call counts visitors and employees on site; the log exports
 *   safely; missed visits become no-shows and old ones are purged;
 * - nothing crosses from one company to another.
 * Everything created is removed at the end.
 */
import { signInAs, setTestHeaders, formData as fd, check, section, report } from "./_test-bootstrap";
import { PrismaClient } from "@prisma/client";
import { NextRequest } from "next/server";

const prisma = new PrismaClient();
const TAG = "Smoke VMS";

async function denied(fn: () => Promise<unknown>) {
  try { await fn(); return false; } catch (e) { return /HTTP_ERROR_FALLBACK;40[34]/.test((e as { digest?: string }).digest ?? ""); }
}
async function redirected(fn: () => Promise<unknown>): Promise<string | null> {
  try { await fn(); return null; } catch (e) {
    const d = (e as { digest?: string }).digest ?? "";
    if (!d.startsWith("NEXT_REDIRECT")) throw e;
    return d.split(";")[2] ?? null;
  }
}
const istDate = (offsetDays = 0) => new Date(Date.now() + 330 * 60_000 + offsetDays * 86_400_000).toISOString().slice(0, 10);
// Date and time of the same instant an hour from now, so the test also works just before midnight.
const soon = () => { const s = new Date(Date.now() + 330 * 60_000 + 3_600_000).toISOString(); return { expectedDate: s.slice(0, 10), expectedTime: s.slice(11, 16) }; };

async function main() {
  const act = await import("../apps/web/src/app/actions/visitors");
  const kiosk = await import("../apps/web/src/app/visitor-kiosk/[token]/actions");
  const deskPage = await import("../apps/web/src/app/(app)/visitors/page");
  const visitPage = await import("../apps/web/src/app/(app)/visitors/[id]/page");
  const exportRoute = await import("../apps/web/src/app/(app)/visitors/log/export/route");
  const eventsRoute = await import("../apps/web/src/app/api/v1/vms/events/route");
  const svc = await import("@keka/services");

  const tenant = await prisma.tenant.findUniqueOrThrow({ where: { subdomain: "acme" } });
  const user = (email: string) => prisma.user.findFirstOrThrow({ where: { email } });
  const [vikramU, meeraU, arjunU] = await Promise.all([user("vikram.menon@acme.test"), user("meera.krishnan@acme.test"), user("arjun.nair@acme.test")]);
  const meera = await prisma.employee.findFirstOrThrow({ where: { userId: meeraU.id } });
  const settingsBefore = await svc.vmsSettings(tenant.id);
  const since = new Date();

  await prisma.tenant.deleteMany({ where: { subdomain: "vms-rival-smoke" } });
  const rival = await prisma.tenant.create({ data: { subdomain: "vms-rival-smoke", name: "VMS Rival" } });
  const rivalHost = await prisma.employee.create({ data: { tenantId: rival.id, employeeNumber: "R0001", firstName: "Rival", lastName: "Host", dateOfJoining: new Date("2024-01-01"), status: "CONFIRMED" } });
  const rivalVisit = await svc.createVisit(rival.id, { fullName: `${TAG} Rival guest`, hostEmployeeId: rivalHost.id, expectedAt: new Date() }, { source: "INVITE", actor: { userId: null, via: "SYSTEM" } });
  const rivalDevice = await prisma.vmsDevice.create({ data: { tenantId: rival.id, name: "Rival cam", serial: "RIVAL-CAM-1" } });

  const visitsMade: string[] = [];
  const keyIds: string[] = [];
  console.log("\nVisitor management\n" + "=".repeat(72));
  try {
    section("Who may do what");
    await signInAs("meera.krishnan@acme.test");
    check("An employee cannot open the front desk", await denied(() => deskPage.default({ searchParams: Promise.resolve({}) })));
    check("…check a visitor in", (await act.checkInAction({}, fd({ passCode: "ABCD2345" }))).message === "You do not have access to do that.");
    check("…change visitor settings", (await act.saveVmsSettingsAction({}, fd({ badgePrefix: "X" }))).ok === false);
    check("…or add to the watchlist", (await act.saveWatchlistAction({}, fd({ fullName: "X", reason: "test", action: "BLOCK" }))).ok === false);

    section("An employee invites a guest");
    const where = await redirected(() => act.inviteVisitorAction({}, fd({
      fullName: `${TAG} Ravi Guest`, phone: "+91 98450 00001", email: "ravi.guest@example.com", company: "Guest Co",
      hostEmployeeId: vikramU.id, purpose: "MEETING", ...soon(), durationMinutes: "90", guests: "1",
    })));
    const invited = await prisma.visit.findFirst({ where: { tenantId: tenant.id, visitor: { fullName: `${TAG} Ravi Guest` } }, include: { visitor: true } });
    if (invited) visitsMade.push(invited.id);
    check("The invitation lands on My visitors", !!where && where.startsWith("/me/visitors?invited="), where ?? "");
    check("She is the host, whatever host the form named", invited?.hostEmployeeId === meera.id);
    check("The visit is expected, with an 8-character pass", invited?.status === "INVITED" && /^[A-Z2-9]{8}$/.test(invited.passCode));
    check("The phone is kept as its last ten digits", invited?.visitor.phone === "9845000001");
    const mail = invited ? await prisma.emailOutbox.findFirst({ where: { relatedType: "Visit", relatedId: invited.id } }) : null;
    check("The guest is emailed the pass code and pass link", !!mail && mail.toAddress === "ravi.guest@example.com" && mail.textBody.includes(svc.formatPassCode(invited!.passCode)) && mail.textBody.includes("/visit/"));
    check("A time already past is refused", (await act.inviteVisitorAction({}, fd({ fullName: `${TAG} Late`, purpose: "MEETING", expectedDate: istDate(-2), expectedTime: "10:00" }))).ok === false);
    check("A short phone number is refused", (await act.inviteVisitorAction({}, fd({ fullName: `${TAG} Bad phone`, phone: "12345", purpose: "MEETING", ...soon() }))).errors?.phone !== undefined);

    section("The front desk checks the guest in and out");
    await signInAs("vikram.menon@acme.test");
    const lower = svc.formatPassCode(invited!.passCode).toLowerCase();
    const inRes = await act.checkInAction({}, fd({ passCode: lower }));
    const afterIn = await prisma.visit.findUniqueOrThrow({ where: { id: invited!.id } });
    check("A typed code, however written, checks the guest in", inRes.ok === true && afterIn.status === "CHECKED_IN", inRes.message);
    check("…with a badge number", /^V-\d+$/.test(afterIn.badgeNumber ?? ""), afterIn.badgeNumber ?? "");
    const told = await prisma.notification.findFirst({ where: { userId: meeraU.id, kind: "VISITOR", createdAt: { gte: since }, title: { contains: "has arrived" } } });
    check("The host is told their visitor has arrived", !!told, told?.title ?? "");
    check("Checking in twice is refused", (await act.checkInAction({}, fd({ visitId: invited!.id }))).ok === false);
    check("The check-in is in the audit log", (await prisma.auditLog.count({ where: { tenantId: tenant.id, module: "VISITOR", entityId: invited!.id, summary: { startsWith: "Checked in" } } })) === 1);
    await signInAs("arjun.nair@acme.test");
    check("Another employee cannot open someone else's visit", await denied(() => visitPage.default({ params: Promise.resolve({ id: invited!.id }), searchParams: Promise.resolve({}) })));
    await signInAs("vikram.menon@acme.test");
    const outRes = await act.checkOutAction({}, fd({ visitId: invited!.id }));
    check("Checking out closes the visit", outRes.ok === true && (await prisma.visit.findUniqueOrThrow({ where: { id: invited!.id } })).status === "CHECKED_OUT", outRes.message);
    check("A used pass cannot check in again", /used/.test((await act.checkInAction({}, fd({ visitId: invited!.id }))).message ?? ""));

    section("Agreement and ID requirements");
    await prisma.vmsSettings.update({ where: { tenantId: tenant.id }, data: { requireNda: true, ndaText: "Keep it confidential.", requireIdProof: true } });
    const v2 = await svc.createVisit(tenant.id, { fullName: `${TAG} Nda Guest`, hostEmployeeId: meera.id, expectedAt: new Date() }, { source: "INVITE", actor: { userId: meeraU.id, via: "HOST" } });
    if (v2.ok) visitsMade.push(v2.visitId);
    check("Without the agreement, check-in waits", /agreement/.test((await act.checkInAction({}, fd({ visitId: v2.ok ? v2.visitId : "" }))).message ?? ""));
    check("The visitor accepts it from their pass page", v2.ok && (await svc.acceptAgreementByToken(v2.passToken)).ok);
    const atKiosk = v2.ok ? await svc.checkInVisit(tenant.id, { passCode: v2.passCode }, { userId: null, via: "KIOSK" }) : null;
    check("At the kiosk, a missing ID sends them to the desk", !!atKiosk && !atKiosk.ok && /photo ID/.test(atKiosk.message), atKiosk && !atKiosk.ok ? atKiosk.message : "");
    const withId = await act.checkInAction({}, fd({ visitId: v2.ok ? v2.visitId : "", idType: "PAN", idLast4: "123k" }));
    const v2v = v2.ok ? await prisma.visit.findUniqueOrThrow({ where: { id: v2.visitId }, include: { visitor: true } }) : null;
    check("The desk records the ID and checks them in", withId.ok === true && v2v?.status === "CHECKED_IN" && v2v.visitor.idLast4 === "123K" && v2v.visitor.idType === "PAN", withId.message);
    await prisma.vmsSettings.update({ where: { tenantId: tenant.id }, data: { requireNda: false, requireIdProof: false } });

    section("Watchlist");
    const wl = await act.saveWatchlistAction({}, fd({ fullName: `${TAG} Banned`, phone: "9845000099", reason: "Trespass in August", action: "BLOCK" }));
    check("Security adds a person to the watchlist", wl.ok === true, wl.message);
    await signInAs("meera.krishnan@acme.test");
    const blockedInvite = await act.inviteVisitorAction({}, fd({ fullName: "Someone Else Entirely", phone: "098450 00099", purpose: "MEETING", ...soon() }));
    check("An invitation matching a BLOCK entry is refused, without saying why", blockedInvite.ok === false && /cannot be registered/.test(blockedInvite.message ?? ""), blockedInvite.message);
    check("…and the front desk is alerted", (await prisma.notification.count({ where: { userId: vikramU.id, kind: "VISITOR_ALERT", createdAt: { gte: since }, title: { startsWith: "Blocked visitor" } } })) >= 1);
    await signInAs("vikram.menon@acme.test");
    await act.saveWatchlistAction({}, fd({ fullName: `${TAG} Watched`, reason: "Ex-contractor, escort only", action: "ALERT" }));
    const alerted = await svc.createVisit(tenant.id, { fullName: `${TAG} Watched`, hostEmployeeId: meera.id, expectedAt: new Date() }, { source: "INVITE", actor: { userId: meeraU.id, via: "HOST" } });
    if (alerted.ok) visitsMade.push(alerted.visitId);
    check("An ALERT entry lets the visit through, flagged", alerted.ok && alerted.watch === "ALERT" && (await prisma.visit.findUniqueOrThrow({ where: { id: alerted.visitId } })).watchlistHit);
    const later = await svc.createVisit(tenant.id, { fullName: `${TAG} Later Banned`, hostEmployeeId: meera.id, expectedAt: new Date() }, { source: "INVITE", actor: { userId: meeraU.id, via: "HOST" } });
    if (later.ok) visitsMade.push(later.visitId);
    await act.saveWatchlistAction({}, fd({ fullName: `${TAG} Later Banned`, reason: "Added after the invitation", action: "BLOCK" }));
    const lateIn = await act.checkInAction({}, fd({ visitId: later.ok ? later.visitId : "" }));
    check("Someone blocked after being invited is refused at check-in", lateIn.ok === false && later.ok && (await prisma.visit.findUniqueOrThrow({ where: { id: later.visitId } })).status === "DENIED", lateIn.message);

    section("Lobby kiosk: walk-in, host approval, self check-in");
    check("A kiosk that is not switched on refuses", (await kiosk.kioskCheckInAction("not-a-real-kiosk-token-xx", "ABCD2345", false)).message.includes("switched off"));
    const token = await svc.rotateKioskToken(tenant.id);
    const hits = await kiosk.kioskHostSearchAction(token, "Mee");
    check("Visitors find their host by name", hits.some((h) => h.id === meera.id), hits.map((h) => h.name).join(", "));
    check("…but not from another company", !(await kiosk.kioskHostSearchAction(token, "Rival")).some((h) => h.id === rivalHost.id));
    const walk = await kiosk.kioskWalkInAction(token, { fullName: `${TAG} Walk In`, phone: "9845000002", company: "Walk Co", hostId: meera.id, purpose: "VENDOR", guests: 0 });
    const walkVisit = walk.code ? await prisma.visit.findFirst({ where: { tenantId: tenant.id, passCode: walk.code } }) : null;
    if (walkVisit) visitsMade.push(walkVisit.id);
    check("A walk-in waits for the host", walk.ok && walk.kind === "waiting" && walkVisit?.status === "PENDING_APPROVAL", walk.message);
    check("…who is asked to approve", (await prisma.notification.count({ where: { userId: meeraU.id, createdAt: { gte: since }, title: { contains: "is at reception" } } })) >= 1);
    check("The kiosk sees it is still waiting", (await kiosk.kioskStatusAction(token, walk.code!)) === "waiting");
    check("Waiting visitors cannot check themselves in", (await kiosk.kioskCheckInAction(token, walk.code!, false)).ok === false);
    await signInAs("arjun.nair@acme.test");
    check("Another employee cannot approve someone else's visitor", (await act.decideVisitAction({}, fd({ visitId: walkVisit!.id, decision: "APPROVE" }))).ok === false);
    await signInAs("meera.krishnan@acme.test");
    check("Declining needs a reason", (await act.decideVisitAction({}, fd({ visitId: walkVisit!.id, decision: "DENY" }))).ok === false);
    check("The host approves", (await act.decideVisitAction({}, fd({ visitId: walkVisit!.id, decision: "APPROVE" }))).ok === true);
    check("The kiosk sees the approval", (await kiosk.kioskStatusAction(token, walk.code!)) === "approved");
    const self = await kiosk.kioskCheckInAction(token, walk.code!, false);
    check("The visitor checks themselves in and gets a badge", self.ok && /^V-\d+$/.test(self.badge ?? ""), self.message);
    check("…and checks out at the kiosk", (await kiosk.kioskCheckOutAction(token, walk.code!)).ok);
    check("The kiosk cannot use another company's pass", rivalVisit.ok && !(await kiosk.kioskCheckInAction(token, rivalVisit.passCode, false)).ok);

    section("Camera and door events");
    await signInAs("vikram.menon@acme.test");
    const dev = await act.saveDeviceAction({}, fd({ name: `${TAG} gate cam`, serial: "SMOKE-CAM-1", kind: "CAMERA", zone: "Main gate", punchesAttendance: "on", active: "on" }));
    check("Security registers a camera that counts attendance", dev.ok === true, dev.message);
    const key = await svc.createApiKey({ tenantId: tenant.id, name: `${TAG} key`, scopes: ["vms:events"], createdBy: vikramU.id });
    const wrongKey = await svc.createApiKey({ tenantId: tenant.id, name: `${TAG} wrong`, scopes: ["attendance:write"], createdBy: vikramU.id });
    if (!key.ok || !wrongKey.ok) throw new Error("Could not create API keys for the test.");
    keyIds.push(key.id, wrongKey.id);
    const post = (k: string | null, body: unknown) => eventsRoute.POST(new NextRequest("http://acme.localhost/api/v1/vms/events", { method: "POST", headers: { ...(k ? { authorization: `Bearer ${k}` } : {}), "content-type": "application/json" }, body: JSON.stringify(body) }));
    check("No key is refused", (await post(null, { events: [] })).status === 401);
    check("A key without the vms:events scope is refused", (await post(wrongKey.key, { events: [{}] })).status === 403);
    const gate = await svc.createVisit(tenant.id, { fullName: `${TAG} Gate Guest`, hostEmployeeId: meera.id, expectedAt: new Date() }, { source: "INVITE", actor: { userId: meeraU.id, via: "HOST" } });
    if (gate.ok) visitsMade.push(gate.visitId);
    const nowIso = new Date().toISOString();
    const r1 = await post(key.key, { events: [
      { deviceSerial: "SMOKE-CAM-1", kind: "ENTRY", passCode: gate.ok ? gate.passCode : "", occurredAt: nowIso, externalId: "smoke-1" },
      { deviceSerial: "SMOKE-CAM-1", kind: "FACE_MATCH", employeeCode: meera.employeeNumber, occurredAt: nowIso, confidence: 0.97, externalId: "smoke-2" },
      { deviceSerial: "SMOKE-CAM-1", kind: "WATCHLIST_MATCH", personName: "Unknown man", occurredAt: nowIso, externalId: "smoke-3" },
      { deviceSerial: "NOT-REGISTERED", kind: "ENTRY", occurredAt: nowIso },
      { deviceSerial: "RIVAL-CAM-1", kind: "ENTRY", occurredAt: nowIso },
      { deviceSerial: "SMOKE-CAM-1", kind: "TELEPORT", occurredAt: nowIso },
    ] });
    const b1 = await r1.json() as { accepted: number; duplicates: number; rejected: Array<{ index: number; error: string }>; outcomes: Array<{ index: number; outcome: string }> };
    check("Good events are accepted, bad ones rejected by index", r1.status === 200 && b1.accepted === 3 && b1.rejected.map((x) => x.index).join(",") === "3,4,5", JSON.stringify(b1.rejected));
    check("An ENTRY with a live pass checks the visitor in", gate.ok && (await prisma.visit.findUniqueOrThrow({ where: { id: gate.visitId } })).status === "CHECKED_IN" && /Checked in/.test(b1.outcomes.find((o) => o.index === 0)?.outcome ?? ""));
    check("A recognised employee's face records an attendance punch", /Attendance punch/.test(b1.outcomes.find((o) => o.index === 1)?.outcome ?? "") && (await prisma.attendanceLog.count({ where: { employeeId: meera.id, createdAt: { gte: since } } })) >= 1, JSON.stringify(b1.outcomes));
    check("A watchlist match alerts security", /alerted/.test(b1.outcomes.find((o) => o.index === 2)?.outcome ?? "") && (await prisma.notification.count({ where: { userId: vikramU.id, kind: "VISITOR_ALERT", createdAt: { gte: since }, title: { startsWith: "Watchlist match" } } })) >= 1);
    check("A device from another company is not known here", /not registered/.test(b1.rejected.find((x) => x.index === 4)?.error ?? ""));
    const r2 = await post(key.key, { events: [{ deviceSerial: "SMOKE-CAM-1", kind: "ENTRY", passCode: gate.ok ? gate.passCode : "", occurredAt: nowIso, externalId: "smoke-1" }] });
    check("A resent event is a duplicate, not a second action", ((await r2.json()) as { duplicates: number }).duplicates === 1);

    section("Roll-call");
    const roll = await svc.rollCall(tenant.id, null);
    check("Visitors on site are on the roll-call", gate.ok && roll.some((p) => p.kind === "VISITOR" && p.id === gate.visitId));
    check("…and so is an employee whose last punch today is an office IN", roll.some((p) => p.kind === "EMPLOYEE" && p.id === meera.id), roll.filter((p) => p.kind === "EMPLOYEE").map((p) => p.name).join(", "));
    const exitEv = await post(key.key, { events: [{ deviceSerial: "SMOKE-CAM-1", kind: "EXIT", passCode: gate.ok ? gate.passCode : "", occurredAt: new Date().toISOString(), externalId: "smoke-4" }] });
    check("An EXIT checks the visitor out", exitEv.status === 200 && gate.ok && (await prisma.visit.findUniqueOrThrow({ where: { id: gate.visitId } })).status === "CHECKED_OUT");

    section("Company isolation");
    check("The desk cannot check in another company's pass", rivalVisit.ok && /No visit matches/.test((await act.checkInAction({}, fd({ passCode: rivalVisit.passCode }))).message ?? ""));
    check("…or open another company's visit", rivalVisit.ok && await denied(() => visitPage.default({ params: Promise.resolve({ id: rivalVisit.visitId }), searchParams: Promise.resolve({}) })));
    check("…or check it out by id", rivalVisit.ok && (await act.checkOutAction({}, fd({ visitId: rivalVisit.visitId }))).ok === false);

    section("Visitor log export");
    const tricky = await svc.createVisit(tenant.id, { fullName: `=HYPERLINK("x") ${TAG}`, hostEmployeeId: meera.id, expectedAt: new Date() }, { source: "INVITE", actor: { userId: meeraU.id, via: "HOST" } });
    if (tricky.ok) visitsMade.push(tricky.visitId);
    const csv = await exportRoute.GET(new Request(`http://acme.localhost/visitors/log/export?q=${encodeURIComponent(TAG)}`));
    const text = await csv.text();
    check("The desk exports the log as CSV", csv.status === 200 && text.startsWith('"Visitor","Company"') && text.includes(`${TAG} Ravi Guest`));
    check("A cell that looks like a formula is neutralised", text.includes(`"'=HYPERLINK(""x"")`), text.split("\n").find((l) => l.includes("HYPERLINK")) ?? "");
    check("…and the export is audited", (await prisma.auditLog.count({ where: { tenantId: tenant.id, module: "VISITOR", action: "EXPORT", createdAt: { gte: since } } })) >= 1);
    await signInAs("meera.krishnan@acme.test");
    check("An employee cannot export the log", (await exportRoute.GET(new Request("http://acme.localhost/visitors/log/export"))).status === 403);

    section("Housekeeping");
    const old = await svc.createVisit(tenant.id, { fullName: `${TAG} Never Came`, hostEmployeeId: meera.id, expectedAt: new Date(Date.now() - 3 * 86_400_000) }, { source: "INVITE", actor: { userId: null, via: "SYSTEM" } });
    if (old.ok) visitsMade.push(old.visitId);
    check("A visit whose day passed becomes a no-show", (await svc.markNoShows()) >= 1 && old.ok && (await prisma.visit.findUniqueOrThrow({ where: { id: old.visitId } })).status === "NO_SHOW");
    if (old.ok) await prisma.$executeRaw`UPDATE vms_visits SET "updatedAt" = now() - interval '400 days' WHERE id = ${old.visitId}`;
    const purged = await svc.purgeVisits();
    check("Closed visits past retention are deleted", purged.visits >= 1 && old.ok && !(await prisma.visit.findUnique({ where: { id: old.visitId } })));
    const again = await svc.syncSystemRoles(tenant.id);
    check("Built-in roles are already in step with the code", again.rolesCreated === 0 && again.permissionsGranted === 0, JSON.stringify(again));
  } finally {
    setTestHeaders({});
    await prisma.vmsEvent.deleteMany({ where: { tenantId: tenant.id, createdAt: { gte: since } } });
    await prisma.vmsDevice.deleteMany({ where: { tenantId: tenant.id, serial: "SMOKE-CAM-1" } });
    await prisma.visit.deleteMany({ where: { tenantId: tenant.id, OR: [{ id: { in: visitsMade } }, { visitor: { fullName: { contains: TAG } } }] } });
    await prisma.visitor.deleteMany({ where: { tenantId: tenant.id, OR: [{ fullName: { contains: TAG } }, { fullName: "Someone Else Entirely" }], visits: { none: {} } } });
    await prisma.visitorWatchlist.deleteMany({ where: { tenantId: tenant.id, fullName: { startsWith: TAG } } });
    await prisma.apiKey.deleteMany({ where: { id: { in: keyIds } } });
    await prisma.emailOutbox.deleteMany({ where: { tenantId: tenant.id, relatedType: "Visit", createdAt: { gte: since } } });
    // The alerts and host messages this run caused, so the demo inbox stays clean.
    await prisma.notification.deleteMany({ where: { tenantId: tenant.id, kind: { in: ["VISITOR", "VISITOR_ALERT"] }, createdAt: { gte: since } } });
    await prisma.emailOutbox.deleteMany({ where: { tenantId: tenant.id, createdAt: { gte: since }, OR: [{ subject: { contains: TAG } }, { subject: { startsWith: "Watchlist" } }, { subject: { startsWith: "Blocked" } }, { subject: { startsWith: "Tailgating" } }] } });
    await prisma.attendanceLog.deleteMany({ where: { employeeId: meera.id, createdAt: { gte: since } } });
    await prisma.vmsSettings.update({ where: { tenantId: tenant.id }, data: { requireNda: settingsBefore.requireNda, ndaText: settingsBefore.ndaText, requireIdProof: settingsBefore.requireIdProof, kioskToken: settingsBefore.kioskToken, nextBadgeNumber: settingsBefore.nextBadgeNumber } });
    await prisma.tenant.deleteMany({ where: { id: rival.id } });
    void rivalDevice;
    await prisma.$disconnect();
  }
  report("visitor management");
}

main().catch((e) => { console.error(e); process.exit(1); });
