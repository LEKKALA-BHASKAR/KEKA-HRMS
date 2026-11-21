import "server-only";
import bcrypt from "bcryptjs";
import { prisma } from "@keka/db";
import { passwordAllowed, signInIpAllowed } from "@keka/services";
import { securityPolicy, ipLimited, emailLocked, logLogin, issueOtp, needsSecondFactor, passwordExpired } from "./auth-policy";
import { TOTP_CHALLENGE } from "./totp-signin";

/**
 * The password step of signing in, shared by the web sign-in form and the
 * mobile API so both apply exactly the same rules: the network rate limit,
 * the company's IP allowlist, lockout, SSO-only companies and the second
 * factor. Every failure a stranger can cause reads the same whether or not
 * the account exists.
 */

export const GENERIC_ERROR = "That email and password combination is not recognised.";
const DUMMY_HASH = "$2a$10$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvalidin";

export interface SignInUser { id: string; email: string; tenantId: string; sessionVersion: number; mustChangePassword: boolean; passwordChangedAt: Date | null; createdAt: Date }

export type PasswordStep =
  | { ok: false; error: string }
  /** Signed in; no second step needed. */
  | { ok: true; user: SignInUser; second: null }
  /** The password was right; a code is needed. `challengeId` is TOTP_CHALLENGE for an authenticator app. */
  | { ok: true; user: SignInUser; second: { challengeId: string; method: "totp" | "email" } };

export async function checkPassword(input: { subdomain: string; email: string; password: string; ip: string | null; userAgent: string | null }): Promise<PasswordStep> {
  const { subdomain, email, password, ip, userAgent } = input;
  if (!email || !password) return { ok: false, error: "Enter both your email address and password." };

  if (await ipLimited(ip)) {
    await logLogin({ email, ip, userAgent, success: false, outcome: "RATE_LIMITED" });
    return { ok: false, error: "Too many sign-in attempts from your network. Wait a few minutes and try again." };
  }

  if (!subdomain) return { ok: false, error: "Enter your company code." };
  const tenant = await prisma.tenant.findUnique({ where: { subdomain } });
  if (!tenant) {
    await logLogin({ email, ip, userAgent, success: false, outcome: "BAD_CREDENTIALS" });
    return { ok: false, error: GENERIC_ERROR };
  }
  if (!tenant.isActive) {
    await logLogin({ tenantId: tenant.id, email, ip, userAgent, success: false, outcome: "DISABLED" });
    return { ok: false, error: "This company's BOSS-HR account is suspended. Contact your administrator." };
  }
  const policy = await securityPolicy(tenant.id);

  // The company's IP allowlist (Admin > Security), when enforced, applies before anything else is checked.
  if (!(await signInIpAllowed(tenant.id, ip))) {
    await logLogin({ tenantId: tenant.id, email, ip, userAgent, success: false, outcome: "IP_BLOCKED" });
    return { ok: false, error: "Your company only allows sign-in from approved networks. Connect from the office or VPN and try again." };
  }

  const lock = await emailLocked(tenant.id, email, policy);
  if (lock.locked) {
    await logLogin({ tenantId: tenant.id, email, ip, userAgent, success: false, outcome: "LOCKED" });
    return { ok: false, error: `Too many failed attempts. Try again in ${lock.minutesLeft} minute${lock.minutesLeft === 1 ? "" : "s"}, or reset your password.` };
  }

  const user = await prisma.user.findUnique({ where: { tenantId_email: { tenantId: tenant.id, email } } });
  // Compare against a dummy hash when there is no user so timing reveals nothing.
  const ok = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);

  if (!user || !ok) {
    await logLogin({ tenantId: tenant.id, userId: user?.id, email, ip, userAgent, success: false, outcome: "BAD_CREDENTIALS" });
    if (user) {
      const failed = user.failedLoginCount + 1;
      await prisma.user.update({
        where: { id: user.id },
        data: { failedLoginCount: failed, ...(failed >= policy.maxFailedAttempts ? { lockedUntil: new Date(Date.now() + policy.lockoutMinutes * 60_000) } : {}) },
      });
    }
    return { ok: false, error: GENERIC_ERROR };
  }

  if (user.loginDisabled || user.isDeactivated) {
    await logLogin({ tenantId: tenant.id, userId: user.id, email, ip, userAgent, success: false, outcome: "DISABLED" });
    return { ok: false, error: user.loginDisabled ? "Login for this account has been disabled. Contact your administrator." : "This account is deactivated. Contact your administrator." };
  }

  // With SSO required, a correct password is not enough unless they manage authentication (the way back in if the IdP breaks).
  if (!(await passwordAllowed(tenant.id, user.id))) {
    await logLogin({ tenantId: tenant.id, userId: user.id, email, ip, userAgent, success: false, outcome: "SSO_REQUIRED" });
    return { ok: false, error: "Your company signs in with single sign-on. Use the sign-in button above." };
  }

  // Someone who set up an authenticator app always uses it — and it satisfies the company's second-step rule.
  if (user.totpEnabledAt && user.totpSecret) {
    await logLogin({ tenantId: tenant.id, userId: user.id, email, ip, userAgent, success: false, outcome: "TOTP_REQUIRED" });
    return { ok: true, user, second: { challengeId: TOTP_CHALLENGE, method: "totp" } };
  }

  if (await needsSecondFactor(user.id, policy)) {
    const { challengeId, code } = await issueOtp(tenant.id, email, "TWO_FACTOR");
    await prisma.emailOutbox.create({
      data: {
        tenantId: tenant.id, toAddress: email, subject: `${code} is your ${tenant.name} sign-in code`,
        textBody: `Your sign-in code is ${code}. It expires in 10 minutes.\n\nIf you did not try to sign in, change your password now.`,
        relatedType: "OtpChallenge", relatedId: challengeId,
      },
    });
    await logLogin({ tenantId: tenant.id, userId: user.id, email, ip, userAgent, success: false, outcome: "OTP_SENT" });
    return { ok: true, user, second: { challengeId, method: "email" } };
  }

  await logLogin({ tenantId: tenant.id, userId: user.id, email, ip, userAgent, success: true, outcome: "OK" });
  return { ok: true, user, second: null };
}

/**
 * Everything a completed sign-in records, before a session is issued:
 * the login time, the cleared lockout, an audit entry, and whether the
 * password has expired. Returns how long the session may last.
 */
export async function recordSignIn(user: SignInUser, via?: string): Promise<{ sessionHours: number; mustChangePassword: boolean }> {
  const policy = await securityPolicy(user.tenantId);
  const expired = passwordExpired(user, policy);
  await prisma.user.update({
    where: { id: user.id },
    data: { lastLoginAt: new Date(), failedLoginCount: 0, lockedUntil: null, ...(expired ? { mustChangePassword: true } : {}) },
  });
  await prisma.auditLog.create({
    data: { tenantId: user.tenantId, module: "AUTH", action: "LOGIN", entityType: "User", entityId: user.id, actorId: user.id, actorLabel: user.email, summary: `${user.email} signed in${via ? ` ${via}` : ""}` },
  });
  return { sessionHours: policy.sessionHours, mustChangePassword: user.mustChangePassword || expired };
}
