import { createHash, createHmac, randomBytes } from "node:crypto";

/**
 * Authenticator-app codes (TOTP, RFC 6238 over HOTP, RFC 4226): the six-digit
 * codes Google Authenticator, Microsoft Authenticator, Authy and 1Password
 * show. SHA-1, 30-second steps and six digits, because that is what every
 * authenticator app supports. A code is accepted one step either side of now
 * (clock drift), and never twice: the caller keeps the last step used.
 */

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export const TOTP_STEP_SECONDS = 30;
export const TOTP_DIGITS = 6;

export function base32Encode(buf: Uint8Array): string {
  let bits = 0, value = 0, out = "";
  for (const byte of buf) {
    value = (value << 8) | byte; bits += 8;
    while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(s: string): Buffer {
  const clean = s.toUpperCase().replace(/[\s=-]/g, "");
  let bits = 0, value = 0;
  const out: number[] = [];
  for (const c of clean) {
    const i = B32.indexOf(c);
    if (i < 0) throw new Error("Not a base32 secret.");
    value = (value << 5) | i; bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
}

/** A new secret: 20 random bytes (160 bits), as RFC 4226 recommends. */
export const newTotpSecret = () => randomBytes(20);

export function hotp(secret: Uint8Array, counter: number, digits = TOTP_DIGITS): string {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const mac = createHmac("sha1", secret).update(msg).digest();
  const offset = mac[mac.length - 1] & 0x0f;
  const bin = ((mac[offset] & 0x7f) << 24) | (mac[offset + 1] << 16) | (mac[offset + 2] << 8) | mac[offset + 3];
  return String(bin % 10 ** digits).padStart(digits, "0");
}

export const totpStep = (ms: number) => Math.floor(ms / 1000 / TOTP_STEP_SECONDS);

export function totpAt(secret: Uint8Array, ms: number, digits = TOTP_DIGITS): string {
  return hotp(secret, totpStep(ms), digits);
}

/**
 * Check a code typed now. Accepts the current step and one either side; a
 * step at or before `lastStep` is refused, so a code seen over a shoulder
 * cannot be replayed within its window.
 */
export function verifyTotp(secret: Uint8Array, code: string, opts: { now?: number; window?: number; lastStep?: number | null } = {}): { ok: true; step: number } | { ok: false } {
  const typed = code.replace(/\s/g, "");
  if (!/^\d{6}$/.test(typed)) return { ok: false };
  const now = totpStep(opts.now ?? Date.now());
  const w = opts.window ?? 1;
  for (let d = -w; d <= w; d++) {
    const step = now + d;
    if (opts.lastStep !== undefined && opts.lastStep !== null && step <= opts.lastStep) continue;
    if (timingSafeEqualStr(hotp(secret, step), typed)) return { ok: true, step };
  }
  return { ok: false };
}

function timingSafeEqualStr(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** The QR payload an authenticator app reads: otpauth://totp/Issuer:account?secret=…&issuer=… */
export function otpauthUri(opts: { issuer: string; account: string; secret: Uint8Array }): string {
  const label = encodeURIComponent(`${opts.issuer}:${opts.account}`);
  const q = new URLSearchParams({ secret: base32Encode(opts.secret), issuer: opts.issuer, algorithm: "SHA1", digits: String(TOTP_DIGITS), period: String(TOTP_STEP_SECONDS) });
  return `otpauth://totp/${label}?${q.toString()}`;
}

// ---- Recovery codes ---------------------------------------------------------------------

const RC = "abcdefghjkmnpqrstuvwxyz23456789";
/** Ten single-use recovery codes like "k7mq-2xfp", and the hashes to store. */
export function newRecoveryCodes(count = 10): { codes: string[]; hashes: string[] } {
  const codes = Array.from({ length: count }, () => {
    const b = randomBytes(8);
    const s = Array.from(b, (x) => RC[x % RC.length]).join("");
    return `${s.slice(0, 4)}-${s.slice(4)}`;
  });
  return { codes, hashes: codes.map(hashRecoveryCode) };
}

export const normaliseRecoveryCode = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9]/g, "");
export const hashRecoveryCode = (s: string) => createHash("sha256").update(`boss-recovery:${normaliseRecoveryCode(s)}`).digest("hex");
export const looksLikeRecoveryCode = (s: string) => /^[a-z0-9]{8}$/.test(normaliseRecoveryCode(s)) && !/^\d+$/.test(normaliseRecoveryCode(s));
