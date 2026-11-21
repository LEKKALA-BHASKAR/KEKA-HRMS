import "server-only";
import { prisma } from "@keka/db";
import { verifyTotp, looksLikeRecoveryCode, hashRecoveryCode } from "@keka/services";
import { open as openSecret } from "./secret-box";
import { throttled } from "./throttle";

/**
 * The authenticator-app step of signing in, shared by the web sign-in and
 * the mobile API. Kept out of the "use server" actions file so it is not
 * itself callable as an action.
 */

/** The pending sign-in waits for an authenticator-app code rather than an emailed one. */
export const TOTP_CHALLENGE = "totp";

/** An authenticator-app code (or a single-use recovery code), never accepted twice. */
export async function verifyTotpSignIn(userId: string, code: string): Promise<{ ok: true } | { ok: false; reason: string }> {
  if (throttled(`totp-signin|${userId}`, 6, 10 * 60_000)) return { ok: false, reason: "Too many attempts. Wait a few minutes and start again." };
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { totpSecret: true, totpEnabledAt: true, totpLastStep: true, totpRecoveryHashes: true } });
  const secret = user?.totpEnabledAt && user.totpSecret ? openSecret(user.totpSecret) : null;
  if (!user || !secret) return { ok: false, reason: "This account has no authenticator app. Start again." };
  const res = verifyTotp(secret, code, { lastStep: user.totpLastStep });
  if (res.ok) {
    // Only a later step moves forward, so two tabs racing with one code cannot both win.
    const moved = await prisma.user.updateMany({ where: { id: userId, OR: [{ totpLastStep: null }, { totpLastStep: { lt: res.step } }] }, data: { totpLastStep: res.step } });
    return moved.count ? { ok: true } : { ok: false, reason: "That code was already used. Wait for the next one." };
  }
  if (looksLikeRecoveryCode(code)) {
    const hash = hashRecoveryCode(code);
    if (user.totpRecoveryHashes.includes(hash)) {
      await prisma.user.update({ where: { id: userId }, data: { totpRecoveryHashes: user.totpRecoveryHashes.filter((h) => h !== hash) } });
      return { ok: true };
    }
  }
  return { ok: false, reason: "That code didn't match. Use the newest code in your authenticator app." };
}

