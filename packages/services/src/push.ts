import { prisma, Prisma } from "@keka/db";
import {
  buildPushRequest, daytimePushTime, isAllowedPushEndpoint, pushOutcome, pushPayload, validPushKeys, vapidProblem,
  type PushMessage, type PushRequest, type VapidKeys,
} from "./web-push";

/**
 * Push notifications to people's own phones and browsers.
 *
 * Nothing new is decided here about *what* to tell someone: a push is the
 * in-app notification they were already getting, delivered to the devices
 * they turned notifications on for. `notify()` stamps each row with the
 * time it should be pushed; a sweep claims the rows that are due and hands
 * them to the browsers' push services.
 *
 * A row is claimed before it is sent, so two sweeps (two app instances, or
 * the app and a scheduled job) never push one notification twice. If the
 * send then fails the push is lost, not repeated: the notification is still
 * in the app, and a duplicate buzz is worse than a missing one.
 */

// ---------------------------------------------------------------------------
//  Configuration
// ---------------------------------------------------------------------------

let cached: { from: string; keys: VapidKeys | null } | null = null;

/** The server's push identity from the environment; null (push is off) unless it is complete and valid. */
export function pushConfig(env: NodeJS.ProcessEnv = process.env): VapidKeys | null {
  const publicKey = env.VAPID_PUBLIC_KEY?.trim() ?? "", privateKey = env.VAPID_PRIVATE_KEY?.trim() ?? "";
  if (!publicKey && !privateKey) return null;
  const appUrl = env.APP_URL || env.AUTH_URL || "";
  const subject = env.VAPID_SUBJECT?.trim() || (appUrl.startsWith("https://") ? appUrl : env.APP_BASE_DOMAIN ? `mailto:admin@${env.APP_BASE_DOMAIN}` : "");
  const from = `${publicKey}|${privateKey}|${subject}`;
  if (cached?.from === from) return cached.keys;
  const problem = vapidProblem({ publicKey, privateKey, subject });
  if (problem) console.error(JSON.stringify({ level: "error", msg: "Push notifications are off: invalid configuration", problem }));
  cached = { from, keys: problem ? null : { publicKey, privateKey, subject } };
  return cached.keys;
}

/** The key browsers subscribe with, or null when push is not set up on this server. */
export const pushPublicKey = (): string | null => pushConfig()?.publicKey ?? null;

/**
 * Where notifications are being raised from. The web app pushes at once: a
 * person just did something and someone is waiting on it. Scheduled jobs
 * (scripts/jobs.ts sets PUSH_MODE) keep to the day, so the nightly run does
 * not buzz phones at 1:30. Anything else (tests, the seed, one-off scripts)
 * pushes nothing.
 */
export function pushMode(): "realtime" | "scheduled" | "off" {
  const forced = process.env.PUSH_MODE;
  if (forced === "realtime" || forced === "scheduled" || forced === "off") return forced;
  return process.env.NEXT_RUNTIME ? "realtime" : "off";
}

/**
 * Kinds that stay in the app and email only. The visitor desk (BOSS VMS)
 * is not part of phone push; remove a kind here to include it.
 */
export const PUSH_EXCLUDED_KINDS: ReadonlySet<string> = new Set(["VISITOR", "VISITOR_ALERT"]);

// ---------------------------------------------------------------------------
//  Planning: which of these people get a push, and when
// ---------------------------------------------------------------------------

/**
 * For a notification about to be written: the recipients with a subscribed
 * device, and the time their rows should be pushed. Null when there is
 * nothing to push, which is the usual case and costs no query unless push
 * is configured.
 */
export async function planPush(kind: string, userIds: string[], tx: Prisma.TransactionClient = prisma, now: Date = new Date()): Promise<{ at: Date; userIds: Set<string> } | null> {
  const mode = pushMode();
  if (mode === "off" || !userIds.length || PUSH_EXCLUDED_KINDS.has(kind.toUpperCase()) || !pushConfig()) return null;
  const subscribed = await tx.pushSubscription.findMany({ where: { userId: { in: userIds } }, select: { userId: true }, distinct: ["userId"] });
  if (!subscribed.length) return null;
  return { at: mode === "realtime" ? now : daytimePushTime(now), userIds: new Set(subscribed.map((s) => s.userId)) };
}

// ---------------------------------------------------------------------------
//  Subscriptions
// ---------------------------------------------------------------------------

/** A person's devices beyond this many are dropped oldest first. */
export const PUSH_MAX_DEVICES = 10;

export interface PushSubscriptionInput {
  tenantId: string;
  userId: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent?: string | null;
}

/**
 * Remember a device. A device belongs to whoever last turned notifications
 * on from it, so a row for the same browser under someone else moves here.
 */
export async function savePushSubscription(input: PushSubscriptionInput): Promise<{ ok: true; id: string } | { ok: false; message: string }> {
  if (!isAllowedPushEndpoint(input.endpoint)) return { ok: false, message: "This browser's notification service is not supported." };
  if (!validPushKeys(input.p256dh, input.auth)) return { ok: false, message: "The browser sent an incomplete subscription. Try again." };
  const user = await prisma.user.findFirst({ where: { id: input.userId, tenantId: input.tenantId }, select: { sessionVersion: true } });
  if (!user) return { ok: false, message: "Sign in again, then turn notifications on." };
  const data = {
    tenantId: input.tenantId, userId: input.userId, p256dh: input.p256dh, auth: input.auth,
    userAgent: input.userAgent?.slice(0, 300) ?? null, sessionVersion: user.sessionVersion, failures: 0, lastError: null,
  };
  const row = await prisma.pushSubscription.upsert({
    where: { endpoint: input.endpoint },
    create: { endpoint: input.endpoint, ...data },
    update: data,
    select: { id: true },
  });
  const extra = await prisma.pushSubscription.findMany({
    where: { userId: input.userId, id: { not: row.id } }, orderBy: { createdAt: "desc" }, skip: PUSH_MAX_DEVICES - 1, select: { id: true },
  });
  if (extra.length) await prisma.pushSubscription.deleteMany({ where: { id: { in: extra.map((e) => e.id) } } });
  return { ok: true, id: row.id };
}

/** Forget one of a person's devices. Only their own: the endpoint alone is not enough. */
export async function removePushSubscription(userId: string, endpoint: string): Promise<number> {
  return (await prisma.pushSubscription.deleteMany({ where: { userId, endpoint } })).count;
}

/** Forget every device ("sign out of all devices"). */
export async function removeAllPushSubscriptions(userId: string): Promise<number> {
  return (await prisma.pushSubscription.deleteMany({ where: { userId } })).count;
}

/**
 * Whether this browser's subscription is the signed-in person's; called when
 * the app opens on a device. Theirs: it is marked as seen under their
 * current session, which is what keeps it alive after a password change on
 * this very device. One held for somebody else (they used this device
 * before) is deleted, so their notifications stop arriving on a device
 * another person now uses.
 */
export async function claimPushDevice(userId: string, endpoint: string): Promise<boolean> {
  const row = await prisma.pushSubscription.findUnique({ where: { endpoint }, select: { id: true, userId: true, sessionVersion: true } });
  if (!row) return false;
  if (row.userId !== userId) {
    await prisma.pushSubscription.deleteMany({ where: { id: row.id } });
    return false;
  }
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { sessionVersion: true } });
  if (user && user.sessionVersion !== row.sessionVersion) {
    await prisma.pushSubscription.updateMany({ where: { id: row.id }, data: { sessionVersion: user.sessionVersion } });
  }
  return true;
}

// ---------------------------------------------------------------------------
//  Delivery
// ---------------------------------------------------------------------------

export type PushSender = (req: PushRequest) => Promise<{ status: number }>;

/** Posts to the push service, giving up after ten seconds. */
export const fetchPushSender: PushSender = async (req) => {
  const res = await fetch(req.url, { method: req.method, headers: req.headers, body: new Uint8Array(req.body), redirect: "error", signal: AbortSignal.timeout(10_000) });
  return { status: res.status };
};

/** A notification not pushed within this long of its time stays in the app only. */
export const PUSH_MAX_LATE_MS = 2 * 3_600_000;
/** A device the push service keeps refusing is forgotten after this many sends in a row. */
export const PUSH_MAX_FAILURES = 10;

type Sub = { id: string; tenantId: string; userId: string; endpoint: string; p256dh: string; auth: string; failures: number; sessionVersion: number };

async function sendToDevices(jobs: Array<{ sub: Sub; message: PushMessage }>, vapid: VapidKeys, send: PushSender, urgency: "normal" | "high") {
  const state = new Map<string, { sub: Sub; sent: number; gone: boolean; error: string | null }>();
  let sent = 0, failed = 0;
  const one = async ({ sub, message }: { sub: Sub; message: PushMessage }) => {
    const s = state.get(sub.id) ?? { sub, sent: 0, gone: false, error: null };
    state.set(sub.id, s);
    if (s.gone) { failed++; return; }
    try {
      const { status } = await send(buildPushRequest({ target: sub, payload: pushPayload(message), vapid, urgency }));
      const outcome = pushOutcome(status);
      if (outcome === "sent") { s.sent++; sent++; return; }
      if (outcome === "gone") s.gone = true;
      s.error = `Push service answered ${status}`;
    } catch (err) {
      s.error = err instanceof Error ? err.message.slice(0, 300) : "Could not reach the push service";
    }
    failed++;
  };
  // A few at a time: enough to clear a company-wide announcement quickly without opening hundreds of connections.
  const queue = [...jobs];
  await Promise.all(Array.from({ length: Math.min(8, queue.length) }, async () => {
    for (let j = queue.shift(); j; j = queue.shift()) await one(j);
  }));

  let removed = 0;
  const now = new Date();
  for (const s of state.values()) {
    if (s.gone || (!s.sent && s.sub.failures + 1 >= PUSH_MAX_FAILURES)) {
      removed += (await prisma.pushSubscription.deleteMany({ where: { id: s.sub.id } })).count;
    } else if (s.sent) {
      await prisma.pushSubscription.updateMany({ where: { id: s.sub.id }, data: { lastSentAt: now, failures: 0, lastError: null } });
    } else {
      await prisma.pushSubscription.updateMany({ where: { id: s.sub.id }, data: { failures: { increment: 1 }, lastError: s.error } });
    }
  }
  return { sent, failed, removed };
}

/**
 * Push every notification whose time has come. Safe to call from anywhere,
 * as often as you like, from several processes at once.
 */
export async function deliverPendingPush(opts: { limit?: number; now?: Date; send?: PushSender } = {}): Promise<{ notifications: number; sent: number; failed: number; removed: number }> {
  const none = { notifications: 0, sent: 0, failed: 0, removed: 0 };
  const vapid = pushConfig();
  if (!vapid) return none;
  const now = opts.now ?? new Date();
  const tooLate = new Date(now.getTime() - PUSH_MAX_LATE_MS);
  await prisma.notification.updateMany({ where: { pushAt: { lte: tooLate } }, data: { pushAt: null } });
  const due = await prisma.notification.findMany({
    where: { pushAt: { lte: now, gt: tooLate } }, orderBy: { pushAt: "asc" }, take: opts.limit ?? 500, select: { id: true },
  });
  if (!due.length) return none;
  // The claim. Only rows this statement cleared come back, so a row another sweep took first is not ours to send.
  const claimed = await prisma.notification.updateManyAndReturn({
    where: { id: { in: due.map((d) => d.id) }, pushAt: { not: null } }, data: { pushAt: null },
    select: { id: true, tenantId: true, userId: true, kind: true, title: true, body: true, link: true },
  });
  if (!claimed.length) return none;

  const userIds = [...new Set(claimed.map((n) => n.userId))];
  const users = new Map((await prisma.user.findMany({
    where: { id: { in: userIds } }, select: { id: true, loginDisabled: true, isDeactivated: true, sessionVersion: true },
  })).map((u) => [u.id, u]));
  // A device is only as good as the session it was last seen under. A disabled
  // login (an exit, a deactivation) or sessions revoked since (a password reset,
  // "sign out everywhere") means it gets nothing and is forgotten.
  const byUser = new Map<string, Sub[]>();
  const stale: string[] = [];
  for (const s of await prisma.pushSubscription.findMany({ where: { userId: { in: userIds } } })) {
    const u = users.get(s.userId);
    if (!u || u.loginDisabled || u.isDeactivated || u.sessionVersion !== s.sessionVersion) stale.push(s.id);
    else byUser.set(s.userId, [...(byUser.get(s.userId) ?? []), s]);
  }
  let removed = stale.length ? (await prisma.pushSubscription.deleteMany({ where: { id: { in: stale } } })).count : 0;

  const jobs = claimed.flatMap((n) =>
    // The tenant must match too: a subscription can never carry another company's notification.
    (byUser.get(n.userId) ?? []).filter((s) => s.tenantId === n.tenantId).map((sub) => ({ sub, message: n })));
  const res = await sendToDevices(jobs, vapid, opts.send ?? fetchPushSender, "high");
  removed += res.removed;
  return { notifications: claimed.length, sent: res.sent, failed: res.failed, removed };
}

/** A push to all of one person's devices that is not a notification: "Send a test". */
export async function sendTestPush(userId: string, message: { title: string; body: string; link?: string }, send: PushSender = fetchPushSender): Promise<{ devices: number; sent: number }> {
  const vapid = pushConfig();
  if (!vapid) return { devices: 0, sent: 0 };
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { sessionVersion: true } });
  const subs = user ? await prisma.pushSubscription.findMany({ where: { userId, sessionVersion: user.sessionVersion } }) : [];
  const res = await sendToDevices(subs.map((sub) => ({ sub, message: { id: `test-${Date.now()}`, kind: "TEST", ...message } })), vapid, send, "high");
  return { devices: subs.length, sent: res.sent };
}

// ---------------------------------------------------------------------------
//  Right after a notification is written
// ---------------------------------------------------------------------------

let timer: ReturnType<typeof setTimeout> | null = null;
let sweeping = false, again = false;

async function sweep() {
  if (sweeping) { again = true; return; }
  sweeping = true;
  try {
    do {
      again = false;
      await deliverPendingPush();
    } while (again);
  } catch (err) {
    console.error(JSON.stringify({ level: "error", msg: "Push delivery failed", error: err instanceof Error ? err.message : String(err) }));
  } finally {
    sweeping = false;
  }
}

/**
 * Called by notify() once rows are stamped for an immediate push. The send
 * happens a moment later, off the request and after the transaction that
 * wrote the rows has had time to commit; a row that commits later still is
 * picked up by the next sweep. The timer never keeps a process alive.
 */
export function schedulePushDelivery(delayMs = 750): void {
  if (pushMode() !== "realtime") return;
  if (timer) return;
  timer = setTimeout(() => { timer = null; void sweep(); }, delayMs);
  timer.unref?.();
}
