import "server-only";
import { headers } from "next/headers";
import { prisma } from "@keka/db";
import { logLogin } from "@/lib/auth-policy";
import { viewerForUser } from "@/lib/context";
import { signSessionToken } from "@/lib/session";
import { recordSignIn, type SignInUser } from "@/lib/sign-in-flow";
import { json, meJson } from "../_lib";

export async function client() {
  const h = await headers();
  return {
    ip: (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || h.get("x-real-ip") || null,
    userAgent: h.get("user-agent"),
  };
}

/**
 * Finishes a sign-in from the phone: records it like a web sign-in and
 * hands the app the session token (the web sets the same token as a cookie).
 * A password that must be changed first is changed on the web, where the
 * strength rules and history are shown; the phone then signs in normally.
 */
export async function issueSession(user: SignInUser) {
  const { sessionHours, mustChangePassword } = await recordSignIn(user, "on the mobile app");
  if (mustChangePassword) {
    return json({ error: "Your password needs to be changed. Sign in on the web to set a new one, then sign in here." }, 403);
  }
  const fresh = await prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { sessionVersion: true } });
  const { token, maxAge } = await signSessionToken({ userId: user.id, tenantId: user.tenantId, email: user.email, sv: fresh.sessionVersion }, sessionHours);
  const viewer = await viewerForUser(user.id, user.tenantId);
  if (!viewer) return json({ error: "This account cannot sign in." }, 403);
  return json({ status: "ok", token, expiresAt: new Date(Date.now() + maxAge * 1000).toISOString(), me: await meJson(viewer) });
}

export { logLogin };
