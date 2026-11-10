import { createCipheriv, createECDH, createPrivateKey, hkdfSync, randomBytes, sign } from "node:crypto";

/**
 * Web Push, the standard every browser's notification service speaks:
 * the message is encrypted so that only the subscribed browser can read it
 * (RFC 8291, "aes128gcm" content coding from RFC 8188) and the request is
 * signed with this server's key pair so the push service knows who is
 * sending (VAPID, RFC 8292). Pure: no database, no network, and the clock,
 * salt and one-off key can be passed in, which is how the RFC's own test
 * vector is checked.
 */

const b64u = (b: Uint8Array) => Buffer.from(b).toString("base64url");
const fromB64u = (s: string) => Buffer.from(s, "base64url");

// ---------------------------------------------------------------------------
//  Keys
// ---------------------------------------------------------------------------

/** This server's identity towards push services: a P-256 key pair and a contact. */
export interface VapidKeys {
  /** Uncompressed P-256 point, base64url (65 bytes). Browsers subscribe with it. */
  publicKey: string;
  /** The private scalar, base64url (32 bytes). Never leaves the server. */
  privateKey: string;
  /** A `mailto:` or `https:` contact the push service can reach the operator at. */
  subject: string;
}

export function generateVapidKeys(): { publicKey: string; privateKey: string } {
  const ecdh = createECDH("prime256v1");
  ecdh.generateKeys();
  return { publicKey: b64u(ecdh.getPublicKey()), privateKey: b64u(ecdh.getPrivateKey()) };
}

/** Why a configured key pair cannot be used, or null when it can. */
export function vapidProblem(keys: { publicKey?: string | null; privateKey?: string | null; subject?: string | null }): string | null {
  if (!keys.publicKey || !keys.privateKey) return "VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY must both be set";
  const pub = fromB64u(keys.publicKey), priv = fromB64u(keys.privateKey);
  if (pub.length !== 65 || pub[0] !== 4) return "VAPID_PUBLIC_KEY is not an uncompressed P-256 public key";
  if (priv.length !== 32) return "VAPID_PRIVATE_KEY is not a P-256 private key";
  try {
    const ecdh = createECDH("prime256v1");
    ecdh.setPrivateKey(priv);
    if (!ecdh.getPublicKey().equals(pub)) return "VAPID_PUBLIC_KEY does not belong to VAPID_PRIVATE_KEY";
  } catch {
    return "VAPID_PRIVATE_KEY is not a valid P-256 private key";
  }
  if (!keys.subject || !/^(mailto:[^\s<>]+@[^\s<>]+|https:\/\/\S+)$/.test(keys.subject)) return "VAPID_SUBJECT must be a mailto: address or an https:// URL";
  return null;
}

// ---------------------------------------------------------------------------
//  Subscriptions
// ---------------------------------------------------------------------------

/** What the browser hands over when it subscribes. */
export interface PushTarget {
  endpoint: string;
  /** The browser's public key, base64url (65 bytes). */
  p256dh: string;
  /** The browser's shared secret, base64url (16 bytes). */
  auth: string;
}

/**
 * The push services browsers actually use. The server posts to whatever
 * address a subscription names, so an address outside these would let a
 * signed-in person aim the server's requests at a host of their choosing.
 */
export const PUSH_SERVICE_HOSTS = [
  "fcm.googleapis.com",          // Chrome, Edge, Brave, Samsung Internet, Opera (Android and desktop)
  "push.services.mozilla.com",   // Firefox
  "notify.windows.com",          // Edge on Windows
  "push.apple.com",              // Safari, and installed web apps on iPhone and iPad
] as const;

export function isAllowedPushEndpoint(endpoint: string): boolean {
  if (typeof endpoint !== "string" || endpoint.length > 2048) return false;
  let url: URL;
  try { url = new URL(endpoint); } catch { return false; }
  if (url.protocol !== "https:" || url.username || url.password || (url.port && url.port !== "443")) return false;
  const host = url.hostname.toLowerCase();
  return PUSH_SERVICE_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
}

/** The two keys are the right size and the public one is a point on the curve. */
export function validPushKeys(p256dh: string, auth: string): boolean {
  if (typeof p256dh !== "string" || typeof auth !== "string" || !/^[A-Za-z0-9_-]+=*$/.test(p256dh) || !/^[A-Za-z0-9_-]+=*$/.test(auth)) return false;
  const pub = fromB64u(p256dh);
  if (pub.length !== 65 || pub[0] !== 4 || fromB64u(auth).length !== 16) return false;
  try {
    const probe = createECDH("prime256v1");
    probe.generateKeys();
    probe.computeSecret(pub); // throws unless the point is on the curve
    return true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
//  Encryption (RFC 8291)
// ---------------------------------------------------------------------------

/** Push services refuse a body over 4096 bytes; this is what is left for the message itself. */
export const PUSH_MAX_PLAINTEXT = 4096 - 86 - 16 - 1;

/**
 * Encrypt one message for one subscription. The result is the whole request
 * body: a header (salt, record size, the one-off public key) and a single
 * AES-128-GCM record.
 */
export function encryptPush(target: Pick<PushTarget, "p256dh" | "auth">, plaintext: Uint8Array, fixed: { salt?: Uint8Array; localPrivateKey?: Uint8Array } = {}): Buffer {
  if (plaintext.length > PUSH_MAX_PLAINTEXT) throw new Error(`Push message is ${plaintext.length} bytes; the limit is ${PUSH_MAX_PLAINTEXT}.`);
  const uaPublic = fromB64u(target.p256dh), authSecret = fromB64u(target.auth);
  const salt = fixed.salt ? Buffer.from(fixed.salt) : randomBytes(16);
  const local = createECDH("prime256v1");
  if (fixed.localPrivateKey) local.setPrivateKey(Buffer.from(fixed.localPrivateKey)); else local.generateKeys();
  const asPublic = local.getPublicKey();
  const shared = local.computeSecret(uaPublic);

  // The shared secret is bound to both public keys and the subscription's own secret…
  const keyInfo = Buffer.concat([Buffer.from("WebPush: info\0"), uaPublic, asPublic]);
  const ikm = Buffer.from(hkdfSync("sha256", shared, authSecret, keyInfo, 32));
  // …then stretched, with this message's salt, into the key and nonce.
  const cek = Buffer.from(hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16));
  const nonce = Buffer.from(hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: nonce\0"), 12));

  const cipher = createCipheriv("aes-128-gcm", cek, nonce);
  // 0x02 marks the last (here, only) record.
  const sealed = Buffer.concat([cipher.update(plaintext), cipher.update(Buffer.from([2])), cipher.final(), cipher.getAuthTag()]);
  const header = Buffer.alloc(21);
  salt.copy(header, 0);
  header.writeUInt32BE(4096, 16);
  header.writeUInt8(asPublic.length, 20);
  return Buffer.concat([header, asPublic, sealed]);
}

// ---------------------------------------------------------------------------
//  The request
// ---------------------------------------------------------------------------

/** The signed token that tells a push service which server is sending (RFC 8292). */
export function vapidToken(audience: string, keys: VapidKeys, nowMs: number = Date.now()): string {
  const pub = fromB64u(keys.publicKey);
  const key = createPrivateKey({
    format: "jwk",
    key: { kty: "EC", crv: "P-256", d: keys.privateKey, x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33, 65)) },
  });
  const head = b64u(Buffer.from(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  // Push services refuse a token valid for more than a day; twelve hours leaves room for clock drift.
  const body = b64u(Buffer.from(JSON.stringify({ aud: audience, exp: Math.floor(nowMs / 1000) + 12 * 3600, sub: keys.subject })));
  const signature = sign("sha256", Buffer.from(`${head}.${body}`), { key, dsaEncoding: "ieee-p1363" });
  return `${head}.${body}.${b64u(signature)}`;
}

export interface PushRequest {
  url: string;
  method: "POST";
  headers: Record<string, string>;
  body: Buffer;
}

export function buildPushRequest(input: {
  target: PushTarget;
  /** The message, as text (JSON in practice). */
  payload: string;
  vapid: VapidKeys;
  /** How long the push service keeps it for a phone that is off or out of signal, in seconds. */
  ttlSeconds?: number;
  urgency?: "very-low" | "low" | "normal" | "high";
  nowMs?: number;
}): PushRequest {
  const body = encryptPush(input.target, Buffer.from(input.payload, "utf8"));
  return {
    url: input.target.endpoint,
    method: "POST",
    headers: {
      Authorization: `vapid t=${vapidToken(new URL(input.target.endpoint).origin, input.vapid, input.nowMs)}, k=${input.vapid.publicKey}`,
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      "Content-Length": String(body.length),
      TTL: String(input.ttlSeconds ?? 12 * 3600),
      Urgency: input.urgency ?? "normal",
    },
    body,
  };
}

// ---------------------------------------------------------------------------
//  What is sent, and when
// ---------------------------------------------------------------------------

export interface PushMessage {
  id: string;
  title: string;
  body?: string | null;
  /** Where tapping it goes; a path inside the app. */
  link?: string | null;
  kind: string;
}

const clip = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);

/**
 * The JSON the service worker receives. Long text is cut so the message
 * always fits; a link that is not a plain in-app path is dropped, so a
 * notification can never open another site.
 */
export function pushPayload(n: PushMessage): string {
  const link = n.link && /^\/(?!\/)/.test(n.link) && n.link.length <= 500 ? n.link : null;
  const full = { id: n.id, kind: n.kind, title: clip(n.title, 120), body: n.body ? clip(n.body, 400) : null, link };
  const json = JSON.stringify(full);
  return Buffer.byteLength(json, "utf8") <= PUSH_MAX_PLAINTEXT ? json : JSON.stringify({ ...full, body: null });
}

/** India Standard Time, the only zone the platform's payroll runs in. */
const IST_OFFSET_MIN = 330;
/** Scheduled jobs do not buzz phones between these local hours. */
export const PUSH_QUIET_FROM_HOUR = 21, PUSH_QUIET_TO_HOUR = 7;

/**
 * When a notification raised by a scheduled job should reach phones: now
 * during the day, otherwise at seven the next morning. (A notification
 * caused by a person acting in the app is pushed at once, whatever the hour:
 * someone is waiting on it.)
 */
export function daytimePushTime(now: Date, tzOffsetMin: number = IST_OFFSET_MIN): Date {
  const local = new Date(now.getTime() + tzOffsetMin * 60_000);
  const hour = local.getUTCHours();
  if (hour >= PUSH_QUIET_TO_HOUR && hour < PUSH_QUIET_FROM_HOUR) return now;
  const morning = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + (hour >= PUSH_QUIET_FROM_HOUR ? 1 : 0), PUSH_QUIET_TO_HOUR);
  return new Date(morning - tzOffsetMin * 60_000);
}

/**
 * What a push service's answer means for the subscription. Only 404 and 410
 * say the device itself is gone (the browser unsubscribed, the app was
 * removed). A 401 or 403 is about this server's signature or keys, which can
 * be the server's own fault (a wrong clock, a changed key), so it must not
 * cost anyone their device: it counts as a refusal like any other.
 */
export function pushOutcome(status: number): "sent" | "gone" | "retry" | "rejected" {
  if (status >= 200 && status < 300) return "sent";
  if (status === 404 || status === 410) return "gone";
  if (status === 429 || status >= 500) return "retry";
  return "rejected";
}
