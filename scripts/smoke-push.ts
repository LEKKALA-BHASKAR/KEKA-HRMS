/**
 * Push notifications and the offline app, end to end against the database:
 * turning a device on (and what is refused), which notifications are
 * stamped for a push and when, delivery (once only, readable only by the
 * device it was meant for), what happens when the push service says a
 * device is gone or a person's sessions are revoked, a second person on the
 * same device, and offline punches staying with whoever recorded them.
 *
 * No message leaves the machine: delivery runs with a stand-in for the push
 * service that records what it is handed, and stand-in browsers that decrypt
 * it. Everything this run creates is removed at the end.
 */
import { signInAs, setTestHeaders, check, section, report } from "./_test-bootstrap";
import { PrismaClient } from "@prisma/client";
import fs from "node:fs";
import path from "node:path";
import { testBrowser, type TestBrowser } from "../packages/services/test/_push-browser";
import type { PushRequest } from "../packages/services/src/web-push";

const prisma = new PrismaClient();
const TITLE = "Push smoke";

/** A stand-in push service: records each request and answers as told. */
function pushService(status: number | ((req: PushRequest) => number) = 201) {
  const got: PushRequest[] = [];
  return { got, send: async (req: PushRequest) => { got.push(req); return { status: typeof status === "function" ? status(req) : status }; } };
}

async function redirected(fn: () => Promise<unknown>): Promise<boolean> {
  try { await fn(); return false; } catch (err) {
    const d = (err as { digest?: string })?.digest ?? "";
    if (!d.startsWith("NEXT_REDIRECT")) throw err;
    return true;
  }
}

async function main() {
  (globalThis as { React?: unknown }).React = await import("react");
  const saved = { mode: process.env.PUSH_MODE, pub: process.env.VAPID_PUBLIC_KEY, priv: process.env.VAPID_PRIVATE_KEY, sub: process.env.VAPID_SUBJECT };
  delete process.env.VAPID_PUBLIC_KEY; delete process.env.VAPID_PRIVATE_KEY; delete process.env.PUSH_MODE;

  const svc = await import("@keka/services");
  const push = await import("../apps/web/src/app/actions/push");
  const auth = await import("../apps/web/src/app/actions/auth");
  const time = await import("../apps/web/src/app/actions/time");
  const profileRoute = await import("../apps/web/src/app/api/me/offline-profile/route");
  const { OFFLINE_QUEUE_KEY, OFFLINE_PROFILE_KEY, OFFLINE_QUEUE_MAX } = await import("../apps/web/src/lib/offline-queue");

  const tenant = await prisma.tenant.findUniqueOrThrow({ where: { subdomain: "acme" } });
  const user = (email: string) => prisma.user.findFirstOrThrow({ where: { tenantId: tenant.id, email } });
  const meera = await user("meera.krishnan@acme.test"), ramesh = await user("ramesh.iyer@acme.test");
  const meeraEmp = await prisma.employee.findFirstOrThrow({ where: { userId: meera.id } });
  const since = new Date();
  const mine = (userId: string) => prisma.pushSubscription.findMany({ where: { userId }, orderBy: { createdAt: "asc" } });
  const tell = (userIds: string[], kind: string, n: number | string) =>
    svc.notify({ tenantId: tenant.id, userIds, kind, title: `${TITLE} ${n}`, body: "Your leave for 12 Nov was approved.", link: "/me/leave" });
  const rowsFor = (n: number | string) => prisma.notification.findMany({ where: { tenantId: tenant.id, title: `${TITLE} ${n}` } });
  /** Deliver as of just after the rows this run stamped fall due (a job stamps night-time rows for the morning). */
  const deliver = async (send: (req: PushRequest) => Promise<{ status: number }>) => {
    const last = await prisma.notification.findFirst({ where: { tenantId: tenant.id, title: { startsWith: TITLE }, pushAt: { not: null } }, orderBy: { pushAt: "desc" } });
    return svc.deliverPendingPush({ send, now: new Date((last?.pushAt ?? new Date()).getTime() + 1000) });
  };

  console.log("\nPush notifications and the offline app\n" + "=".repeat(72));
  const phone = testBrowser(), laptop = testBrowser("https://updates.push.services.mozilla.com/wpush/v2/smoke-laptop");
  try {
    setTestHeaders({ "user-agent": "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36" });
    await signInAs(meera.email);

    section("Off until the server has keys");
    check("No key is offered to browsers", svc.pushPublicKey() === null);
    const early = await push.subscribePushAction(phone);
    check("Turning notifications on is refused, in plain words", early.ok === false && /not set up/.test(early.message ?? ""), early.message);
    process.env.PUSH_MODE = "realtime";
    await tell([meera.id], "LEAVE", 0);
    check("Notifications are written as before, with nothing to push", (await rowsFor(0)).length === 1 && (await rowsFor(0))[0].pushAt === null);

    const keys = svc.generateVapidKeys();
    process.env.VAPID_PUBLIC_KEY = keys.publicKey; process.env.VAPID_PRIVATE_KEY = keys.privateKey; process.env.VAPID_SUBJECT = "mailto:it@acme.test";
    // A job, so nothing is sent on a timer while the checks run; realtime is checked on its own below.
    process.env.PUSH_MODE = "scheduled";

    section("Turning a device on");
    check("With keys, browsers are offered the public one", svc.pushPublicKey() === keys.publicKey);
    const on = await push.subscribePushAction(phone);
    const [row] = await mine(meera.id);
    check("The device is remembered for the signed-in person", on.ok === true && row?.endpoint === phone.endpoint && row.tenantId === tenant.id && row.sessionVersion === meera.sessionVersion, on.message);
    const audit = await prisma.auditLog.findFirst({ where: { tenantId: tenant.id, entityType: "PushSubscription", actorId: meera.id, createdAt: { gte: since } } });
    check("…and it is in the audit log, naming the device", /Chrome on Android/.test(audit?.summary ?? ""), audit?.summary ?? "");
    await push.subscribePushAction(phone);
    check("Turning it on twice keeps one row", (await mine(meera.id)).length === 1);
    for (const [why, endpoint] of [["a host that is not a push service", "https://internal.acme.test/hook"], ["the cloud metadata address", "http://169.254.169.254/latest/meta-data"], ["a look-alike host", "https://fcm.googleapis.com.evil.example/x"]] as const) {
      const r = await push.subscribePushAction({ endpoint, keys: phone.keys });
      check(`Refused: ${why}`, r.ok === false && (await prisma.pushSubscription.count({ where: { endpoint } })) === 0, r.message);
    }
    const badKeys = await push.subscribePushAction({ endpoint: testBrowser().endpoint, keys: { p256dh: "abc", auth: "def" } });
    check("Refused: keys that are not a browser's", badKeys.ok === false && (await mine(meera.id)).length === 1, badKeys.message);
    await push.subscribePushAction(laptop);
    check("A second device (another browser's push service) is kept alongside", (await mine(meera.id)).length === 2);

    section("What is stamped for a push");
    await tell([meera.id, ramesh.id], "LEAVE", 1);
    const one = await rowsFor(1);
    check("Someone with a device gets a push time", one.find((n) => n.userId === meera.id)?.pushAt instanceof Date);
    check("Someone without one gets the notification only", one.find((n) => n.userId === ramesh.id)?.pushAt === null && one.length === 2);
    await tell([meera.id], "VISITOR", 2);
    await tell([meera.id], "VISITOR_ALERT", 2);
    check("Visitor desk notifications are not pushed (HRMS only)", (await rowsFor(2)).length === 2 && (await rowsFor(2)).every((n) => n.pushAt === null));
    const pref = await prisma.userPreference.findUnique({ where: { userId: meera.id } });
    await prisma.userPreference.upsert({ where: { userId: meera.id }, create: { tenantId: tenant.id, userId: meera.id, inAppMuted: ["PAYROLL"] }, update: { inAppMuted: ["PAYROLL"] } });
    await tell([meera.id], "PAYROLL", 3);
    check("A category the person muted is neither shown nor pushed", (await rowsFor(3)).length === 0);
    if (pref) await prisma.userPreference.update({ where: { userId: meera.id }, data: { inAppMuted: pref.inAppMuted } });
    else await prisma.userPreference.deleteMany({ where: { userId: meera.id } });
    const now = new Date();
    process.env.PUSH_MODE = "realtime";
    const live = await svc.planPush("LEAVE", [meera.id, ramesh.id], prisma, now);
    check("From the app, the push is due at once, for those with a device", live?.at.getTime() === now.getTime() && live.userIds.has(meera.id) && !live.userIds.has(ramesh.id));
    process.env.PUSH_MODE = "scheduled";
    const night = new Date(Date.UTC(2026, 10, 10, 20, 0)); // 01:30 IST on the 11th: the nightly run
    const held = await svc.planPush("LEAVE", [meera.id], prisma, night);
    check("From the nightly jobs, it waits for seven in the morning", held?.at.toISOString() === "2026-11-11T01:30:00.000Z", held?.at.toISOString());
    delete process.env.PUSH_MODE;
    check("From anything else (tests, the seed), nothing is pushed", (await svc.planPush("LEAVE", [meera.id], prisma, now)) === null);
    process.env.PUSH_MODE = "scheduled";

    section("Delivery");
    const fcm = pushService();
    const first = await deliver(fcm.send);
    check("Each of the person's devices is sent the notification", first.notifications === 1 && first.sent === 2 && fcm.got.length === 2, JSON.stringify(first));
    const toPhone = fcm.got.find((r) => r.url === phone.endpoint), toLaptop = fcm.got.find((r) => r.url === laptop.endpoint);
    const msg = toPhone ? JSON.parse(phone.open(toPhone.body)) : null;
    const n1 = one.find((n) => n.userId === meera.id);
    check("The phone can read it: the notification's own title, text and link", msg?.id === n1?.id && msg?.title === `${TITLE} 1` && msg?.body === "Your leave for 12 Nov was approved." && msg?.link === "/me/leave" && msg?.kind === "LEAVE", JSON.stringify(msg));
    let crossRead = false;
    try { if (toLaptop) { phone.open(toLaptop.body); crossRead = true; } } catch { /* as it should be */ }
    check("…and one device cannot read what was sent to another", !!toLaptop && !crossRead && JSON.parse(laptop.open(toLaptop!.body)).id === n1?.id);
    check("The request is signed for that push service", /^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=/.test(toPhone?.headers.Authorization ?? "") && toPhone?.headers["Content-Encoding"] === "aes128gcm" && Number(toPhone?.headers.TTL) > 0
      && JSON.parse(Buffer.from((toPhone?.headers.Authorization ?? "").split(".")[1] ?? "", "base64url").toString() || "{}").aud === "https://fcm.googleapis.com");
    const repeat = await deliver(fcm.send);
    check("Running delivery again sends nothing twice", repeat.sent === 0 && fcm.got.length === 2 && (await rowsFor(1)).every((n) => n.pushAt === null));

    await tell([meera.id], "LEAVE", 4);
    await tell([meera.id], "ATTENDANCE", 5);
    const racing = pushService();
    const both = await Promise.all([deliver(racing.send), deliver(racing.send), deliver(racing.send)]);
    check("Three sweeps at once still send each notification once per device", racing.got.length === 4 && both.reduce((t, r) => t + r.notifications, 0) === 2, `${racing.got.length} requests`);

    await tell([meera.id], "LEAVE", 6);
    const late = (await rowsFor(6))[0];
    await prisma.notification.update({ where: { id: late.id }, data: { pushAt: new Date(Date.now() - 3 * 3_600_000) } });
    const stale = pushService();
    await svc.deliverPendingPush({ send: stale.send });
    check("One that is hours overdue stays in the app only", stale.got.length === 0 && (await prisma.notification.findUniqueOrThrow({ where: { id: late.id } })).pushAt === null);

    const rival = await prisma.tenant.create({ data: { subdomain: `push-smoke-${Date.now()}`, name: "Push Smoke Rival" } });
    try {
      await prisma.notification.create({ data: { tenantId: rival.id, userId: meera.id, kind: "LEAVE", title: `${TITLE} cross`, pushAt: new Date() } });
      const cross = pushService();
      await svc.deliverPendingPush({ send: cross.send, now: new Date(Date.now() + 1000) });
      check("A device never carries another company's notification", cross.got.length === 0);
    } finally {
      await prisma.tenant.delete({ where: { id: rival.id } });
    }

    section("When the push service answers back");
    await tell([meera.id], "LEAVE", 7);
    const flaky = pushService((req) => (req.url === laptop.endpoint ? 503 : 201));
    const partial = await deliver(flaky.send);
    const laptopRow = (await mine(meera.id)).find((s) => s.endpoint === laptop.endpoint);
    check("A device the service is busy for is kept, and the failure counted", partial.sent === 1 && partial.failed === 1 && laptopRow?.failures === 1 && /503/.test(laptopRow.lastError ?? ""), JSON.stringify(partial));
    await tell([meera.id], "LEAVE", 8);
    await deliver(pushService().send);
    check("…and the count clears the next time it works", (await mine(meera.id)).find((s) => s.endpoint === laptop.endpoint)?.failures === 0);
    await tell([meera.id], "LEAVE", 9);
    const gone = await deliver(pushService((req) => (req.url === laptop.endpoint ? 410 : 201)).send);
    check("A device the service says is gone (410) is forgotten", gone.removed === 1 && (await mine(meera.id)).length === 1 && (await mine(meera.id))[0].endpoint === phone.endpoint, JSON.stringify(gone));
    const test = pushService();
    const sent = await svc.sendTestPush(meera.id, { title: "Test", body: "Working", link: "/me/preferences" }, test.send);
    check("\"Send a test\" reaches the person's devices and no one else's", sent.devices === 1 && sent.sent === 1 && JSON.parse(phone.open(test.got[0].body)).title === "Test");
    await signInAs(ramesh.email);
    const none = await push.testPushAction();
    check("…and says so when they have none", none.ok === false && /not turned on/.test(none.message ?? ""), none.message);

    section("Revoked sessions, disabled logins");
    await prisma.user.update({ where: { id: meera.id }, data: { sessionVersion: { increment: 1 } } }); // e.g. a password reset
    await tell([meera.id], "LEAVE", 10);
    const revoked = pushService();
    const afterReset = await deliver(revoked.send);
    check("After sessions are revoked, a device left behind gets nothing and is forgotten", revoked.got.length === 0 && afterReset.removed === 1 && (await mine(meera.id)).length === 0);
    await signInAs(meera.email);
    await push.subscribePushAction(phone);
    await prisma.user.update({ where: { id: meera.id }, data: { sessionVersion: { increment: 1 } } });
    await signInAs(meera.email); // the device that changed the password stays signed in
    const still = await push.checkPushDeviceAction(phone.endpoint);
    await tell([meera.id], "LEAVE", 11);
    const kept = pushService();
    await deliver(kept.send);
    check("A device that is still signed in is recognised when the app opens, and keeps working", still.mine === true && kept.got.length === 1);
    await prisma.user.update({ where: { id: meera.id }, data: { loginDisabled: true } });
    await tell([meera.id], "LEAVE", 12);
    const disabled = pushService();
    await deliver(disabled.send);
    check("A disabled login gets nothing, and its devices are forgotten", disabled.got.length === 0 && (await mine(meera.id)).length === 0);
    await prisma.user.update({ where: { id: meera.id }, data: { loginDisabled: false } });

    section("A second person on the same device");
    await signInAs(meera.email);
    await push.subscribePushAction(phone);
    await signInAs(ramesh.email);
    const notMine = await push.unsubscribePushAction(phone.endpoint);
    check("One person cannot turn off another's device", notMine.ok === true && (await mine(meera.id)).length === 1);
    const whose = await push.checkPushDeviceAction(phone.endpoint);
    check("When they open the app there, the first person's subscription is dropped", whose.mine === false && (await mine(meera.id)).length === 0);
    await signInAs(meera.email);
    await push.subscribePushAction(phone);
    await signInAs(ramesh.email);
    await push.subscribePushAction(phone);
    check("Turning it on there moves the device to them", (await mine(meera.id)).length === 0 && (await mine(ramesh.id)).length === 1);
    await tell([meera.id, ramesh.id], "LEAVE", 13);
    const shared = pushService();
    await deliver(shared.send);
    const forWhom = (await rowsFor(13)).find((n) => n.userId === ramesh.id);
    check("…so it shows their notifications, not the first person's", shared.got.length === 1 && JSON.parse(phone.open(shared.got[0].body)).id === forWhom?.id);
    const off = await push.unsubscribePushAction(phone.endpoint);
    check("Turning it off forgets the device", off.ok === true && (await mine(ramesh.id)).length === 0);
    await push.subscribePushAction(phone);
    await push.subscribePushAction(laptop);
    const out = await redirected(() => auth.signOutEverywhere());
    check("\"Sign out of all devices\" forgets every one of them", out && (await mine(ramesh.id)).length === 0);

    section("Offline punches stay with whoever recorded them");
    await signInAs(meera.email);
    const before = await prisma.attendanceLog.count({ where: { employeeId: meeraEmp.id } });
    const foreign = await time.syncOfflinePunchAction({ direction: "in", capturedAt: Date.now() - 5 * 60_000, userId: ramesh.id });
    check("A punch recorded for another account is not taken, and stays on the phone", foreign.ok === false && foreign.synced === false && (await prisma.attendanceLog.count({ where: { employeeId: meeraEmp.id } })) === before, foreign.message);
    const own = await time.syncOfflinePunchAction({ direction: "in", capturedAt: Date.now() - 4 * 60_000, userId: meera.id });
    check("Their own punch from the offline page is recorded", own.synced === true && own.ok === true && (await prisma.attendanceLog.count({ where: { employeeId: meeraEmp.id } })) === before + 1, own.message);
    const res = await profileRoute.GET();
    const profile = await res.json();
    check("The phone is told who clocks in on it and what their policy asks for", res.status === 200 && profile.userId === meera.id && profile.name === meeraEmp.displayName
      && [profile.allowed, profile.requireLocation, profile.requireSelfie, profile.requireComment].every((v) => typeof v === "boolean"), JSON.stringify(profile));

    section("The offline page and the service worker");
    const pub = path.resolve(__dirname, "../apps/web/public");
    const page = fs.readFileSync(path.join(pub, "offline.js"), "utf8"), sw = fs.readFileSync(path.join(pub, "sw.js"), "utf8");
    check("The offline page uses the app's queue and profile", page.includes(`"${OFFLINE_QUEUE_KEY}"`) && page.includes(`"${OFFLINE_PROFILE_KEY}"`) && page.includes(`QUEUE_MAX = ${OFFLINE_QUEUE_MAX};`));
    const files = [...(/OFFLINE_FILES = \[([^\]]+)\]/.exec(sw)?.[1] ?? "").matchAll(/"([^"]+)"/g)].map((m) => m[1]).concat(["/offline.html"]);
    check("Every file the worker stores for offline exists", files.length >= 3 && files.every((f) => fs.existsSync(path.join(pub, f))), files.join(", "));
    const handsOff = /HANDS_OFF = \[([\s\S]*?)\];/.exec(sw)?.[1] ?? "";
    check("The worker leaves the visitor desk, kiosks and public pages alone", ["/visitors", "/visitor-kiosk", "/visit", "/kiosk", "/careers", "/api"].every((p) => handsOff.includes(`"${p}"`)));
    check("The worker stores nothing of the app itself", !/cache\.put|caches\.open\([^)]*\)\.then\(\(c(ache)?\) => c(ache)?\.put/.test(sw) && (sw.match(/caches\.open/g) ?? []).length === 1);
  } finally {
    setTestHeaders({});
    await prisma.user.update({ where: { id: meera.id }, data: { sessionVersion: meera.sessionVersion, loginDisabled: meera.loginDisabled } });
    await prisma.user.update({ where: { id: ramesh.id }, data: { sessionVersion: ramesh.sessionVersion } });
    await prisma.pushSubscription.deleteMany({ where: { tenantId: tenant.id, createdAt: { gte: since } } });
    await prisma.notification.deleteMany({ where: { title: { startsWith: TITLE } } });
    await prisma.auditLog.deleteMany({ where: { tenantId: tenant.id, createdAt: { gte: since }, OR: [{ entityType: "PushSubscription" }, { actorId: ramesh.id, action: "LOGOUT" }] } });
    const logs = await prisma.attendanceLog.findMany({ where: { employeeId: meeraEmp.id, createdAt: { gte: since } }, select: { id: true } });
    await prisma.attendanceLog.deleteMany({ where: { id: { in: logs.map((l) => l.id) } } });
    const today = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate()));
    await svc.reprocessRange(meeraEmp.id, new Date(today.getTime() - 86_400_000), today).catch(() => undefined);
    for (const [k, v] of [["PUSH_MODE", saved.mode], ["VAPID_PUBLIC_KEY", saved.pub], ["VAPID_PRIVATE_KEY", saved.priv], ["VAPID_SUBJECT", saved.sub]] as const) {
      if (v === undefined) delete process.env[k]; else process.env[k] = v;
    }
    await prisma.$disconnect();
  }
  report("push notifications and offline");
}

main().catch((e) => { console.error(e); process.exit(1); });
