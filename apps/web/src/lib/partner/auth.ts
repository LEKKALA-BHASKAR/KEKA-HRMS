import bcrypt from "bcryptjs";
import { prisma } from "@keka/db";
import { platformPasswordProblem } from "../platform/admins";

/**
 * Accountant sign-in and invitations. The same message whether or not an
 * account exists; five failures lock it for 15 minutes; passwords follow
 * the platform's strength rule. Free of server-only imports for tests.
 */

const MAX_FAILED = 5;
const LOCK_MINUTES = 15;
const DUMMY_HASH = "$2a$10$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvalidin";
type Result<T = object> = ({ ok: true } & T) | { ok: false; message: string };

export async function verifyPartnerLogin(emailRaw: string, password: string): Promise<Result<{ user: { id: string; sessionVersion: number } }>> {
  const email = emailRaw.trim().toLowerCase();
  const u = await prisma.partnerUser.findUnique({ where: { email } });
  const generic = { ok: false as const, message: "That email and password combination is not recognised." };
  if (u?.lockedUntil && u.lockedUntil > new Date()) return { ok: false, message: "Too many failed attempts. Try again in a few minutes." };
  const ok = await bcrypt.compare(password, u?.passwordHash ?? DUMMY_HASH);
  if (!u || !ok || !u.passwordHash) {
    if (u) {
      const failed = u.failedLoginCount + 1;
      await prisma.partnerUser.update({ where: { id: u.id }, data: { failedLoginCount: failed, ...(failed >= MAX_FAILED ? { lockedUntil: new Date(Date.now() + LOCK_MINUTES * 60_000), failedLoginCount: 0 } : {}) } });
    }
    return generic;
  }
  if (!u.isActive) return { ok: false, message: "This account is disabled." };
  await prisma.partnerUser.update({ where: { id: u.id }, data: { failedLoginCount: 0, lockedUntil: null, lastLoginAt: new Date() } });
  return { ok: true, user: { id: u.id, sessionVersion: u.sessionVersion } };
}

export async function invitee(token: string) {
  if (!token || token.length < 20) return null;
  const u = await prisma.partnerUser.findUnique({ where: { inviteToken: token }, include: { firm: true } });
  return u && u.inviteExpiresAt && u.inviteExpiresAt > new Date() ? u : null;
}

export async function acceptPartnerInvite(token: string, password: string): Promise<Result<{ user: { id: string; sessionVersion: number } }>> {
  const u = await invitee(token);
  if (!u) return { ok: false, message: "This invitation has expired or was already used. Ask your client to send it again." };
  const problem = platformPasswordProblem(password);
  if (problem) return { ok: false, message: problem };
  const updated = await prisma.partnerUser.update({ where: { id: u.id }, data: { passwordHash: await bcrypt.hash(password, 10), inviteToken: null, inviteExpiresAt: null, sessionVersion: { increment: 1 } } });
  return { ok: true, user: { id: updated.id, sessionVersion: updated.sessionVersion } };
}
