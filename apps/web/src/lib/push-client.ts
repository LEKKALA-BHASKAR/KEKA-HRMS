import { checkPushDeviceAction, subscribePushAction, unsubscribePushAction, type BrowserSubscription } from "@/app/actions/push";
import { OFFLINE_PROFILE_KEY } from "@/lib/offline-queue";

/**
 * The browser's half of push notifications, for client components: finding
 * this device's subscription, turning it on and off, and clearing it when
 * the person signs out. The server's half is app/actions/push.ts.
 */

export type PushSupport =
  /** Everything needed is here. */
  | "ok"
  /** An iPhone or iPad in the browser: notifications only work from the installed app. */
  | "ios-install"
  | "unsupported";

export function pushSupport(): PushSupport {
  if (typeof window === "undefined") return "unsupported";
  if ("serviceWorker" in navigator && "PushManager" in window && "Notification" in window) return "ok";
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  return ios ? "ios-install" : "unsupported";
}

/** The service worker, once it is running; null if it is not there within a few seconds. */
async function worker(): Promise<ServiceWorkerRegistration | null> {
  if (!("serviceWorker" in navigator)) return null;
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 5000)),
  ]);
}

export async function currentSubscription(): Promise<PushSubscription | null> {
  if (pushSupport() !== "ok") return null;
  const reg = await worker();
  return reg ? reg.pushManager.getSubscription() : null;
}

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const b64 = base64url.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(base64url.length / 4) * 4, "=");
  const raw = window.atob(b64);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

/** Whether a subscription was made with this server's current key. */
function madeWith(sub: PushSubscription, serverKey: string): boolean {
  const key = sub.options?.applicationServerKey;
  if (!key) return true; // the browser does not say: assume so
  const have = new Uint8Array(key), want = keyBytes(serverKey);
  return have.length === want.length && have.every((b, i) => b === want[i]);
}

const asJson = (sub: PushSubscription) => sub.toJSON() as BrowserSubscription;

/** Ask permission, subscribe this device and tell the server. */
export async function enablePush(serverKey: string): Promise<{ ok: boolean; message: string }> {
  if (pushSupport() !== "ok") return { ok: false, message: "This browser cannot show notifications." };
  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    return { ok: false, message: permission === "denied" ? "Notifications are blocked for this site. Allow them in your browser's site settings, then try again." : "Notifications were not allowed." };
  }
  const reg = await worker();
  if (!reg) return { ok: false, message: "The app is still getting ready. Reload the page and try again." };
  try {
    let sub = await reg.pushManager.getSubscription();
    // One made under an older server key cannot be used; start again.
    if (sub && !madeWith(sub, serverKey)) { await sub.unsubscribe(); sub = null; }
    sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(serverKey) });
    const res = await subscribePushAction(asJson(sub));
    if (!res.ok) await sub.unsubscribe().catch(() => undefined);
    return { ok: !!res.ok, message: res.message ?? "" };
  } catch {
    return { ok: false, message: "This device could not subscribe to notifications. Check your connection and try again." };
  }
}

/** Turn this device off, on the server first so nothing more is sent to it. */
export async function disablePush(): Promise<void> {
  const sub = await currentSubscription();
  if (!sub) return;
  await unsubscribePushAction(sub.endpoint).catch(() => undefined);
  await sub.unsubscribe().catch(() => undefined);
}

/**
 * When the app opens: is the subscription this browser holds the signed-in
 * person's, made with the server's current key? If it is somebody else's or
 * the server no longer knows it, drop it, so a shared device never shows
 * the previous person's notifications. Resolves to whether push is on here.
 */
export async function syncPushDevice(serverKey: string | null): Promise<boolean> {
  const sub = await currentSubscription();
  if (!sub) return false;
  let mine: boolean;
  try {
    mine = !!serverKey && (await checkPushDeviceAction(sub.endpoint)).mine;
  } catch {
    return true; // offline or the server is busy: leave things as they are
  }
  if (mine && serverKey && madeWith(sub, serverKey)) return true;
  if (mine) await unsubscribePushAction(sub.endpoint).catch(() => undefined);
  await sub.unsubscribe().catch(() => undefined);
  // Still theirs, only made under a key the server no longer uses: subscribe again under the current one.
  return mine && serverKey && Notification.permission === "granted" ? (await enablePush(serverKey)).ok : false;
}

/**
 * On the way out (signing out): stop notifications to this device and
 * forget who it clocks in for offline. Never throws and never takes long,
 * so it cannot hold up the sign-out.
 */
export async function forgetDevice(): Promise<void> {
  try { window.localStorage.removeItem(OFFLINE_PROFILE_KEY); } catch { /* storage blocked */ }
  await Promise.race([
    disablePush().catch(() => undefined),
    new Promise<void>((resolve) => window.setTimeout(resolve, 3000)),
  ]);
}
