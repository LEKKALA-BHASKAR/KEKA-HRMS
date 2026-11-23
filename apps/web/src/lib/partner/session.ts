import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SignJWT, jwtVerify } from "jose";
import { prisma } from "@keka/db";

/**
 * Accountant (partner) sessions: their own cookie, path and audience, so a
 * partner session can never be used as a company or platform session.
 */

export const PARTNER_COOKIE = "boss_partner";
const AUDIENCE = "boss-partner";
const MAX_AGE_SECONDS = 60 * 60 * 8;

function secret(): Uint8Array {
  const value = process.env.AUTH_SECRET;
  if (!value) throw new Error("AUTH_SECRET is not set");
  return new TextEncoder().encode(value);
}

export async function createPartnerSession(u: { id: string; sessionVersion: number }): Promise<void> {
  const token = await new SignJWT({ partnerUserId: u.id, sv: u.sessionVersion })
    .setProtectedHeader({ alg: "HS256" }).setAudience(AUDIENCE).setIssuedAt().setExpirationTime(`${MAX_AGE_SECONDS}s`).sign(secret());
  (await cookies()).set(PARTNER_COOKIE, token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/partner", maxAge: MAX_AGE_SECONDS });
}

export async function destroyPartnerSession(): Promise<void> {
  (await cookies()).delete({ name: PARTNER_COOKIE, path: "/partner" });
}

export interface PartnerViewer { id: string; email: string; name: string; firm: string }

export const getPartner = cache(async (): Promise<PartnerViewer | null> => {
  const token = (await cookies()).get(PARTNER_COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret(), { audience: AUDIENCE });
    if (!payload.partnerUserId) return null;
    const u = await prisma.partnerUser.findUnique({ where: { id: String(payload.partnerUserId) }, include: { firm: true } });
    if (!u || !u.isActive || !u.passwordHash || u.sessionVersion !== (typeof payload.sv === "number" ? payload.sv : -1)) return null;
    return { id: u.id, email: u.email, name: u.name, firm: u.firm.name };
  } catch {
    return null;
  }
});

export async function requirePartner(): Promise<PartnerViewer> {
  const p = await getPartner();
  if (!p) redirect("/partner/signin");
  return p;
}
