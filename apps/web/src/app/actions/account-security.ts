"use server";

import { prisma } from "@keka/db";
import { newTotpSecret, verifyTotp, newRecoveryCodes, hashRecoveryCode, looksLikeRecoveryCode } from "@keka/services";
import { requireViewer } from "@/lib/context";
import { seal, open } from "@/lib/secret-box";
import { throttled } from "@/lib/throttle";
import { actionDone as done, type ActionState } from "@/lib/forms";

/**
 * Authenticator-app sign-in codes for one's own account: start, confirm with
 * a first code (which shows ten single-use recovery codes, once), and turn
 * off with a current code. Codes are checked with replay protection and the
 * attempts are rate-limited per user.
 */

const PATH = "/me/security";

async function auditAuth(tenantId: string, userId: string, email: string, summary: string) {
  await prisma.auditLog.create({ data: { tenantId, module: "AUTH", action: "UPDATE", entityType: "User", entityId: userId, actorId: userId, actorLabel: email, summary } });
}

export async function startTotpAction(_prev: ActionState): Promise<ActionState> {
  const viewer = await requireViewer();
  const user = await prisma.user.findUniqueOrThrow({ where: { id: viewer.user.id }, select: { totpEnabledAt: true } });
  if (user.totpEnabledAt) return { ok: false, message: "Your authenticator app is already set up." };
  await prisma.user.update({ where: { id: viewer.user.id }, data: { totpSecret: seal(newTotpSecret()), totpLastStep: null } });
  return done([PATH], "Scan the QR code with your authenticator app, then enter the code it shows.");
}

export async function confirmTotpAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const viewer = await requireViewer();
  if (throttled(`totp-confirm|${viewer.user.id}`, 8, 10 * 60_000)) return { ok: false, message: "Too many attempts. Wait a few minutes and try again." };
  const user = await prisma.user.findUniqueOrThrow({ where: { id: viewer.user.id }, select: { totpSecret: true, totpEnabledAt: true, email: true } });
  if (user.totpEnabledAt) return { ok: false, message: "Your authenticator app is already set up." };
  const secret = user.totpSecret ? open(user.totpSecret) : null;
  if (!secret) return { ok: false, message: "Start again: set up the authenticator app first." };
  const res = verifyTotp(secret, String(formData.get("code") ?? ""));
  if (!res.ok) return { ok: false, message: "That code didn't match. Check the time on your phone is set automatically and try the newest code.", errors: { code: "Not matched" } };
  const { codes, hashes } = newRecoveryCodes();
  await prisma.user.update({ where: { id: viewer.user.id }, data: { totpEnabledAt: new Date(), totpLastStep: res.step, totpRecoveryHashes: hashes, twoFactor: "TOTP" } });
  await auditAuth(viewer.tenantId, viewer.user.id, user.email, `${user.email} turned on authenticator-app sign-in codes`);
  return { ...done([PATH], "Done. From now on you'll be asked for a code from your authenticator app when you sign in."), data: { recovery: codes.join(" ") } };
}

export async function disableTotpAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const viewer = await requireViewer();
  if (throttled(`totp-disable|${viewer.user.id}`, 8, 10 * 60_000)) return { ok: false, message: "Too many attempts. Wait a few minutes and try again." };
  const user = await prisma.user.findUniqueOrThrow({ where: { id: viewer.user.id }, select: { totpSecret: true, totpEnabledAt: true, totpLastStep: true, totpRecoveryHashes: true, email: true } });
  if (!user.totpEnabledAt) {
    // Abandon an unfinished set-up.
    await prisma.user.update({ where: { id: viewer.user.id }, data: { totpSecret: null } });
    return done([PATH], "Set-up cancelled.");
  }
  const code = String(formData.get("code") ?? "");
  const secret = user.totpSecret ? open(user.totpSecret) : null;
  const byApp = secret ? verifyTotp(secret, code, { lastStep: user.totpLastStep }) : { ok: false as const };
  const byRecovery = looksLikeRecoveryCode(code) && user.totpRecoveryHashes.includes(hashRecoveryCode(code));
  if (!byApp.ok && !byRecovery) return { ok: false, message: "Enter a current code from your authenticator app, or one of your recovery codes.", errors: { code: "Not matched" } };
  await prisma.user.update({ where: { id: viewer.user.id }, data: { totpSecret: null, totpEnabledAt: null, totpLastStep: null, totpRecoveryHashes: [], twoFactor: "NONE" } });
  await auditAuth(viewer.tenantId, viewer.user.id, user.email, `${user.email} turned off authenticator-app sign-in codes`);
  return done([PATH], "Authenticator-app codes are off. If your company requires a second step, you'll get a code by email instead.");
}

export async function newRecoveryCodesAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const viewer = await requireViewer();
  if (throttled(`totp-recovery|${viewer.user.id}`, 8, 10 * 60_000)) return { ok: false, message: "Too many attempts. Wait a few minutes and try again." };
  const user = await prisma.user.findUniqueOrThrow({ where: { id: viewer.user.id }, select: { totpSecret: true, totpEnabledAt: true, totpLastStep: true, email: true } });
  const secret = user.totpEnabledAt && user.totpSecret ? open(user.totpSecret) : null;
  if (!secret) return { ok: false, message: "Set up the authenticator app first." };
  const res = verifyTotp(secret, String(formData.get("code") ?? ""), { lastStep: user.totpLastStep });
  if (!res.ok) return { ok: false, message: "Enter a current code from your authenticator app.", errors: { code: "Not matched" } };
  const { codes, hashes } = newRecoveryCodes();
  await prisma.user.update({ where: { id: viewer.user.id }, data: { totpRecoveryHashes: hashes, totpLastStep: res.step } });
  await auditAuth(viewer.tenantId, viewer.user.id, user.email, `${user.email} replaced their recovery codes`);
  return { ...done([PATH], "New recovery codes. The old ones no longer work."), data: { recovery: codes.join(" ") } };
}
