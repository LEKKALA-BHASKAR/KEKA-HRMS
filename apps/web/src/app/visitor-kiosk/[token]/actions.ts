"use server";

import { prisma } from "@keka/db";
import {
  tenantForKiosk, checkInVisit, checkOutVisit, createVisit, vmsSettings, normalisePassCode, formatPassCode, VISIT_PURPOSE_LABEL,
  type VisitPurposeKey, type VmsActor,
} from "@keka/services";
import { throttled, clientIp } from "@/lib/throttle";

/**
 * The lobby kiosk's actions. There is no session: each call carries the
 * kiosk's unguessable token, which names the company, and is rate-limited
 * by address. A kiosk can only check in a pass, check out a pass, register
 * a walk-in (who then waits for their host), and look up hosts by name.
 */

export interface KioskResult { ok: boolean; message: string; kind?: "nda" | "welcome" | "waiting" | "bye"; code?: string; badge?: string }
export interface HostHit { id: string; name: string; department: string | null }

const KIOSK: VmsActor = { userId: null, via: "KIOSK" };

async function gate(token: string, bucket: string, limit: number): Promise<{ tenantId: string } | { error: KioskResult }> {
  const ip = (await clientIp()) ?? "unknown";
  if (throttled(`vkiosk-${bucket}|${ip}`, limit, 10 * 60_000)) return { error: { ok: false, message: "Too many attempts. Please ask at reception." } };
  const tenantId = await tenantForKiosk(token);
  return tenantId ? { tenantId } : { error: { ok: false, message: "This kiosk is switched off. Please ask at reception." } };
}

export async function kioskCheckInAction(token: string, rawCode: string, ndaAccepted: boolean): Promise<KioskResult> {
  const g = await gate(token, "in", 40);
  if ("error" in g) return g.error;
  const code = normalisePassCode(rawCode);
  if (!code) return { ok: false, message: "That doesn't look like a pass code. It has 8 letters and numbers, like ABCD-2345." };
  const res = await checkInVisit(g.tenantId, { passCode: code }, KIOSK, { ndaAccepted });
  if (res.ok) return { ok: true, kind: "welcome", badge: res.badge, message: `Welcome, ${res.visitorName.split(" ")[0]}! Your badge number is ${res.badge}. We've told ${res.hostName} you're here.` };
  if (/agreement/.test(res.message)) return { ok: false, kind: "nda", message: res.message };
  return { ok: false, message: res.message };
}

export async function kioskCheckOutAction(token: string, rawCode: string): Promise<KioskResult> {
  const g = await gate(token, "out", 40);
  if ("error" in g) return g.error;
  const code = normalisePassCode(rawCode);
  if (!code) return { ok: false, message: "Enter the code on your pass, like ABCD-2345." };
  const res = await checkOutVisit(g.tenantId, { passCode: code }, KIOSK);
  return res.ok ? { ok: true, kind: "bye", message: `Thank you for visiting, ${res.visitorName.split(" ")[0]}. Please return your badge at reception.` } : { ok: false, message: res.message };
}

export async function kioskHostSearchAction(token: string, q: string): Promise<HostHit[]> {
  const g = await gate(token, "search", 200);
  if ("error" in g) return [];
  const term = q.trim().slice(0, 40);
  if (term.length < 2) return [];
  const rows = await prisma.employee.findMany({
    where: {
      tenantId: g.tenantId, status: { notIn: ["EXITED"] },
      OR: [{ firstName: { startsWith: term, mode: "insensitive" } }, { lastName: { startsWith: term, mode: "insensitive" } }, { displayName: { contains: term, mode: "insensitive" } }],
    },
    select: { id: true, firstName: true, lastName: true, displayName: true, department: { select: { name: true } } },
    orderBy: [{ firstName: "asc" }], take: 6,
  });
  return rows.map((e) => ({ id: e.id, name: e.displayName ?? `${e.firstName} ${e.lastName}`, department: e.department?.name ?? null }));
}

export async function kioskWalkInAction(token: string, input: { fullName: string; phone: string; company: string; hostId: string; purpose: string; guests: number }): Promise<KioskResult> {
  const g = await gate(token, "walkin", 15);
  if ("error" in g) return g.error;
  const purpose = (input.purpose in VISIT_PURPOSE_LABEL ? input.purpose : "MEETING") as VisitPurposeKey;
  const settings = await vmsSettings(g.tenantId);
  const res = await createVisit(g.tenantId, {
    fullName: input.fullName, phone: input.phone || null, company: input.company || null, hostEmployeeId: input.hostId,
    purpose, expectedAt: new Date(), guests: Number.isFinite(input.guests) ? input.guests : 0,
  }, { source: "KIOSK", actor: KIOSK, status: settings.walkInNeedsApproval ? "PENDING_APPROVAL" : "INVITED" });
  if (!res.ok) return { ok: false, message: res.message };
  if (res.status === "PENDING_APPROVAL") {
    return { ok: true, kind: "waiting", code: res.passCode, message: `We've asked your host to let you in. Your code is ${formatPassCode(res.passCode)} — keep this screen open, or tap "I have a pass" when they say yes.` };
  }
  const inRes = await checkInVisit(g.tenantId, { visitId: res.visitId }, KIOSK, { ndaAccepted: true });
  return inRes.ok
    ? { ok: true, kind: "welcome", badge: inRes.badge, code: res.passCode, message: `Welcome! Your badge number is ${inRes.badge}. We've told ${inRes.hostName} you're here.` }
    : { ok: false, code: res.passCode, message: inRes.message };
}

/** Has the host decided? The kiosk asks every few seconds after a walk-in. */
export async function kioskStatusAction(token: string, rawCode: string): Promise<"waiting" | "approved" | "declined" | "unknown"> {
  const g = await gate(token, "status", 400);
  if ("error" in g) return "unknown";
  const code = normalisePassCode(rawCode);
  if (!code) return "unknown";
  const v = await prisma.visit.findFirst({ where: { tenantId: g.tenantId, passCode: code }, select: { status: true } });
  if (!v) return "unknown";
  return v.status === "PENDING_APPROVAL" ? "waiting" : v.status === "INVITED" ? "approved" : v.status === "DENIED" ? "declined" : "unknown";
}
