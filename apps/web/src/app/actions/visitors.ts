"use server";

import { redirect } from "next/navigation";
import { prisma } from "@keka/db";
import {
  createVisit, checkInVisit, checkOutVisit, decideWalkIn, cancelVisit, rotateKioskToken, vmsSettings,
  normalisePhone, normaliseEmail, formatPassCode, istClock, istDate, VISIT_PURPOSE_LABEL, type VisitPurposeKey, type VmsActor,
} from "@keka/services";
import { requireViewer, type Viewer } from "@/lib/context";
import { visitorAccess, passUrl, hostName } from "@/lib/visitors";
import { z, parseForm, writeAudit, actionDone as done, zName, zOptional, zBool, zNumber, zId, zOptionalId, type ActionState } from "@/lib/forms";

/**
 * Visitor management actions. The front desk (VISITOR_MANAGE) runs check-in
 * and check-out and may register anyone; an employee invites their own
 * guests and decides their own walk-ins; settings, the watchlist and devices
 * need VISITOR_SETTINGS. Every lookup is pinned to the viewer's tenant.
 */

const PATHS = ["/visitors", "/me/visitors", "/visitors/log", "/visitors/roll-call", "/"];
const PURPOSES = Object.keys(VISIT_PURPOSE_LABEL) as [VisitPurposeKey, ...VisitPurposeKey[]];
const deny: ActionState = { ok: false, message: "You do not have access to do that." };

function actorOf(viewer: Viewer, via: VmsActor["via"]): VmsActor {
  return { userId: viewer.user.id, via };
}

/** "2026-10-20" + "10:30" in India → the instant. */
function istInstant(date: string, time: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return null;
  const d = new Date(`${date}T${time}:00+05:30`);
  return Number.isNaN(d.getTime()) ? null : d;
}

const inviteSchema = z.object({
  fullName: zName(120),
  phone: zOptional(20),
  email: zOptional(160),
  company: zOptional(120),
  hostEmployeeId: zOptionalId(),
  locationId: zOptionalId(),
  purpose: z.enum(PURPOSES),
  purposeNote: zOptional(300),
  expectedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date"),
  expectedTime: z.string().regex(/^\d{2}:\d{2}$/, "Choose a time"),
  durationMinutes: zNumber({ min: 15, max: 7 * 24 * 60 }),
  guests: zNumber({ min: 0, max: 50 }),
  vehicleNumber: zOptional(20),
  idType: zOptional(40),
  idLast4: zOptional(4),
  arrivedNow: zBool(),
});

/**
 * Invite a visitor (an employee for themselves; the desk for any host), or —
 * at the desk — register a walk-in who is standing there and check them in.
 * The visitor gets an email with their pass when an address is given.
 */
export async function inviteVisitorAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const viewer = await requireViewer();
  const access = visitorAccess(viewer);
  if (!access.invite && !access.manage) return deny;
  const parsed = parseForm(inviteSchema, formData);
  if (parsed.state) return parsed.state;
  const d = parsed.data;
  const values = Object.fromEntries([...formData.entries()].map(([k, v]) => [k, String(v)]));
  if (d.phone && !normalisePhone(d.phone)) return { ok: false, message: "Check the phone number.", errors: { phone: "At least 10 digits" }, values };
  if (d.email && !normaliseEmail(d.email)) return { ok: false, message: "Check the email address.", errors: { email: "Not a valid email" }, values };

  // Only the front desk may name someone else as host or register a walk-in on the spot.
  const hostEmployeeId = access.manage && d.hostEmployeeId ? d.hostEmployeeId : viewer.employee?.id;
  if (!hostEmployeeId) return { ok: false, message: "Choose the host.", errors: { hostEmployeeId: "Required" }, values };
  const arrivedNow = access.manage && d.arrivedNow;
  const expectedAt = arrivedNow ? new Date() : istInstant(d.expectedDate, d.expectedTime);
  if (!expectedAt) return { ok: false, message: "Choose when the visitor is expected.", values };
  if (!arrivedNow && expectedAt.getTime() < Date.now() - 60 * 60_000) return { ok: false, message: "That time has passed. Choose a time from now on.", errors: { expectedTime: "In the past" }, values };
  if (!arrivedNow && expectedAt.getTime() > Date.now() + 180 * 86_400_000) return { ok: false, message: "Invitations can be up to six months ahead.", errors: { expectedDate: "Too far ahead" }, values };

  const res = await createVisit(viewer.tenantId, {
    fullName: d.fullName, phone: d.phone, email: d.email, company: d.company, idType: d.idType, idLast4: d.idLast4,
    hostEmployeeId, locationId: d.locationId, purpose: d.purpose, purposeNote: d.purposeNote,
    expectedAt, expectedUntil: new Date(expectedAt.getTime() + (d.durationMinutes ?? 120) * 60_000),
    guests: d.guests ?? 0, vehicleNumber: d.vehicleNumber,
  }, { source: arrivedNow ? "WALK_IN" : "INVITE", actor: actorOf(viewer, access.manage ? "DESK" : "HOST"), status: "INVITED" });
  if (!res.ok) return { ok: false, message: res.message, values };

  if (arrivedNow) {
    const inRes = await checkInVisit(viewer.tenantId, { visitId: res.visitId }, actorOf(viewer, "DESK"), { ndaAccepted: true, idType: d.idType, idLast4: d.idLast4 });
    if (!inRes.ok) redirect(`/visitors/${res.visitId}?note=${encodeURIComponent(inRes.message)}`);
    redirect(`/visitors/${res.visitId}?checkedIn=1`);
  }

  // The visitor's pass, by email, when we have an address.
  const email = normaliseEmail(d.email ?? "");
  if (email) {
    const host = await prisma.employee.findFirst({ where: { id: hostEmployeeId, tenantId: viewer.tenantId }, select: { firstName: true, lastName: true, displayName: true } });
    const site = d.locationId ? await prisma.location.findFirst({ where: { id: d.locationId, tenantId: viewer.tenantId }, select: { name: true, addressLine1: true, city: true } }) : null;
    await prisma.emailOutbox.create({
      data: {
        tenantId: viewer.tenantId, toAddress: email, relatedType: "Visit", relatedId: res.visitId,
        subject: `Your visit to ${viewer.tenant.name} on ${istDate(expectedAt)}`,
        textBody: [
          `Hello ${d.fullName},`,
          ``,
          `${host ? hostName(host) : "Your host"} has invited you to ${viewer.tenant.name}${site ? `, ${[site.name, site.addressLine1, site.city].filter(Boolean).join(", ")}` : ""}, on ${istDate(expectedAt)} at ${istClock(expectedAt)}.`,
          ``,
          `Your pass code: ${formatPassCode(res.passCode)}`,
          `Show it at reception or type it at the lobby kiosk. Your pass, with its QR code: ${passUrl(viewer, res.passToken)}`,
        ].join("\n"),
      },
    });
  }
  redirect(access.manage && d.hostEmployeeId && d.hostEmployeeId !== viewer.employee?.id ? `/visitors/${res.visitId}?invited=1` : `/me/visitors?invited=${res.visitId}`);
}

const refSchema = z.object({ visitId: zOptionalId(), passCode: zOptional(40), ndaAccepted: zBool(), idType: zOptional(40), idLast4: zOptional(4) });

export async function checkInAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const viewer = await requireViewer();
  if (!visitorAccess(viewer).manage) return deny;
  const parsed = parseForm(refSchema, formData);
  if (parsed.state) return parsed.state;
  const d = parsed.data;
  if (!d.visitId && !d.passCode) return { ok: false, message: "Enter the visitor's pass code." };
  const res = await checkInVisit(viewer.tenantId, { visitId: d.visitId, passCode: d.passCode }, actorOf(viewer, "DESK"), { ndaAccepted: d.ndaAccepted, idType: d.idType, idLast4: d.idLast4 });
  if (!res.ok) return { ok: false, message: res.message };
  return done([...PATHS, `/visitors/${res.visitId}`], `${res.visitorName} is checked in — badge ${res.badge}. ${res.hostName} has been told.`);
}

export async function checkOutAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const viewer = await requireViewer();
  if (!visitorAccess(viewer).manage) return deny;
  const parsed = parseForm(refSchema, formData);
  if (parsed.state) return parsed.state;
  const res = await checkOutVisit(viewer.tenantId, { visitId: parsed.data.visitId, passCode: parsed.data.passCode }, actorOf(viewer, "DESK"));
  if (!res.ok) return { ok: false, message: res.message };
  return done([...PATHS, `/visitors/${res.visitId}`], `${res.visitorName} has left.`);
}

/** Only the host or the front desk decides a walk-in or cancels a visit. */
async function hostOrDesk(viewer: Viewer, visitId: string): Promise<boolean> {
  if (visitorAccess(viewer).manage) return true;
  if (!viewer.employee) return false;
  return !!(await prisma.visit.findFirst({ where: { id: visitId, tenantId: viewer.tenantId, hostEmployeeId: viewer.employee.id }, select: { id: true } }));
}

const decideSchema = z.object({ visitId: zId(), decision: z.enum(["APPROVE", "DENY"]), reason: zOptional(300) });

export async function decideVisitAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const viewer = await requireViewer();
  const parsed = parseForm(decideSchema, formData);
  if (parsed.state) return parsed.state;
  const d = parsed.data;
  if (!(await hostOrDesk(viewer, d.visitId))) return deny;
  const res = await decideWalkIn(viewer.tenantId, d.visitId, d.decision, actorOf(viewer, visitorAccess(viewer).manage ? "DESK" : "HOST"), d.reason);
  if (!res.ok) return { ok: false, message: res.message, ...(d.decision === "DENY" && !d.reason ? { errors: { reason: "Required" } } : {}) };
  return done([...PATHS, `/visitors/${d.visitId}`], d.decision === "APPROVE" ? "Approved. The front desk will let them in." : "Declined. The front desk has been told.");
}

export async function cancelVisitAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const viewer = await requireViewer();
  const visitId = String(formData.get("visitId") ?? "");
  if (!(await hostOrDesk(viewer, visitId))) return deny;
  const res = await cancelVisit(viewer.tenantId, visitId, actorOf(viewer, "HOST"), String(formData.get("reason") ?? ""));
  if (!res.ok) return { ok: false, message: res.message };
  return done([...PATHS, `/visitors/${visitId}`], "Visit cancelled. The pass no longer works.");
}

// ---- Settings, watchlist, devices ---------------------------------------------------------

async function requireSettings() {
  const viewer = await requireViewer();
  return visitorAccess(viewer).settings ? viewer : null;
}

const settingsSchema = z.object({
  requireNda: zBool(), ndaText: zOptional(4000), requireIdProof: zBool(), walkInNeedsApproval: zBool(),
  defaultVisitMinutes: zNumber({ min: 15, max: 1440 }), overstayGraceMinutes: zNumber({ min: 0, max: 480 }),
  badgePrefix: z.string().trim().min(1, "Required").max(6).regex(/^[A-Za-z0-9]+$/, "Letters and numbers only"),
  retentionDays: zNumber({ min: 30, max: 3650 }),
});

export async function saveVmsSettingsAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const viewer = await requireSettings();
  if (!viewer) return deny;
  const parsed = parseForm(settingsSchema, formData);
  if (parsed.state) return parsed.state;
  const d = parsed.data;
  if (d.requireNda && !d.ndaText) return { ok: false, message: "Write the agreement visitors must accept.", errors: { ndaText: "Required when the agreement is on" } };
  await vmsSettings(viewer.tenantId);
  await prisma.vmsSettings.update({
    where: { tenantId: viewer.tenantId },
    data: {
      requireNda: d.requireNda, ndaText: d.ndaText, requireIdProof: d.requireIdProof, walkInNeedsApproval: d.walkInNeedsApproval,
      defaultVisitMinutes: d.defaultVisitMinutes ?? 120, overstayGraceMinutes: d.overstayGraceMinutes ?? 30,
      badgePrefix: d.badgePrefix.toUpperCase(), retentionDays: d.retentionDays ?? 365,
    },
  });
  await writeAudit(viewer, { module: "VISITOR", action: "UPDATE", entityType: "VmsSettings", entityId: viewer.tenantId, summary: "Updated visitor settings", newValue: d });
  return done(["/visitors/settings"], "Visitor settings saved.");
}

export async function kioskAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const viewer = await requireSettings();
  if (!viewer) return deny;
  const op = String(formData.get("op"));
  if (op === "disable") {
    await vmsSettings(viewer.tenantId);
    await prisma.vmsSettings.update({ where: { tenantId: viewer.tenantId }, data: { kioskToken: null } });
    await writeAudit(viewer, { module: "VISITOR", action: "UPDATE", entityType: "VmsSettings", entityId: viewer.tenantId, summary: "Switched off the lobby kiosk" });
    return done(["/visitors/settings"], "The lobby kiosk is off; its address no longer works.");
  }
  await rotateKioskToken(viewer.tenantId);
  await writeAudit(viewer, { module: "VISITOR", action: "UPDATE", entityType: "VmsSettings", entityId: viewer.tenantId, summary: op === "rotate" ? "Issued a new lobby kiosk address" : "Switched on the lobby kiosk" });
  return done(["/visitors/settings"], op === "rotate" ? "New kiosk address issued. Open it on the lobby tablet; the old one has stopped working." : "Lobby kiosk switched on. Open its address on the lobby tablet.");
}

const watchSchema = z.object({
  id: zOptionalId(), fullName: zName(120), phone: zOptional(20), email: zOptional(160), idLast4: zOptional(4), company: zOptional(120),
  reason: z.string().trim().min(3, "Say why").max(500), action: z.enum(["BLOCK", "ALERT"]),
});

export async function saveWatchlistAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const viewer = await requireSettings();
  if (!viewer) return deny;
  const parsed = parseForm(watchSchema, formData);
  if (parsed.state) return parsed.state;
  const { id, ...d } = parsed.data;
  const data = { ...d, phone: d.phone ? normalisePhone(d.phone) : null, email: d.email ? normaliseEmail(d.email) : null, idLast4: d.idLast4?.toUpperCase() ?? null };
  if (d.phone && !data.phone) return { ok: false, message: "Check the phone number.", errors: { phone: "At least 10 digits" } };
  if (id) {
    const row = await prisma.visitorWatchlist.findFirst({ where: { id, tenantId: viewer.tenantId }, select: { id: true } });
    if (!row) return { ok: false, message: "Entry not found." };
    await prisma.visitorWatchlist.update({ where: { id }, data });
  } else {
    await prisma.visitorWatchlist.create({ data: { ...data, tenantId: viewer.tenantId, createdBy: viewer.user.id } });
  }
  await writeAudit(viewer, { module: "VISITOR", action: id ? "UPDATE" : "CREATE", entityType: "VisitorWatchlist", entityId: id ?? null, summary: `${id ? "Updated" : "Added"} ${d.fullName} on the watchlist (${d.action === "BLOCK" ? "block" : "alert"})` });
  return done(["/visitors/watchlist"], `${d.fullName} is on the watchlist.`);
}

export async function toggleWatchlistAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const viewer = await requireSettings();
  if (!viewer) return deny;
  const row = await prisma.visitorWatchlist.findFirst({ where: { id: String(formData.get("id") ?? ""), tenantId: viewer.tenantId } });
  if (!row) return { ok: false, message: "Entry not found." };
  await prisma.visitorWatchlist.update({ where: { id: row.id }, data: { active: !row.active } });
  await writeAudit(viewer, { module: "VISITOR", action: "UPDATE", entityType: "VisitorWatchlist", entityId: row.id, summary: `${row.active ? "Paused" : "Resumed"} the watchlist entry for ${row.fullName}` });
  return done(["/visitors/watchlist"], row.active ? "Paused." : "Active again.");
}

const deviceSchema = z.object({
  id: zOptionalId(), name: zName(80), serial: z.string().trim().min(2, "Required").max(80).regex(/^[A-Za-z0-9._:-]+$/, "Letters, numbers, dot, dash, colon"),
  kind: z.enum(["CAMERA", "ACCESS_CONTROL", "KIOSK", "NVR", "OTHER"]), locationId: zOptionalId(), zone: zOptional(80),
  punchesAttendance: zBool(), active: zBool(),
});

export async function saveDeviceAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const viewer = await requireSettings();
  if (!viewer) return deny;
  const parsed = parseForm(deviceSchema, formData);
  if (parsed.state) return parsed.state;
  const { id, ...d } = parsed.data;
  if (d.locationId && !(await prisma.location.findFirst({ where: { id: d.locationId, tenantId: viewer.tenantId }, select: { id: true } }))) return { ok: false, message: "Choose one of the company's sites." };
  const clash = await prisma.vmsDevice.findFirst({ where: { tenantId: viewer.tenantId, serial: d.serial, ...(id ? { id: { not: id } } : {}) }, select: { id: true } });
  if (clash) return { ok: false, message: "Another device already has that serial.", errors: { serial: "Already registered" } };
  if (id) {
    if (!(await prisma.vmsDevice.findFirst({ where: { id, tenantId: viewer.tenantId }, select: { id: true } }))) return { ok: false, message: "Device not found." };
    await prisma.vmsDevice.update({ where: { id }, data: d });
  } else {
    await prisma.vmsDevice.create({ data: { ...d, tenantId: viewer.tenantId } });
  }
  await writeAudit(viewer, { module: "VISITOR", action: id ? "UPDATE" : "CREATE", entityType: "VmsDevice", entityId: id ?? null, summary: `${id ? "Updated" : "Registered"} device ${d.name} (${d.serial})${d.punchesAttendance ? ", counts attendance" : ""}` });
  return done(["/visitors/devices"], `${d.name} saved.`);
}

export async function deleteDeviceAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const viewer = await requireSettings();
  if (!viewer) return deny;
  const row = await prisma.vmsDevice.findFirst({ where: { id: String(formData.get("id") ?? ""), tenantId: viewer.tenantId } });
  if (!row) return { ok: false, message: "Device not found." };
  await prisma.vmsDevice.delete({ where: { id: row.id } });
  await writeAudit(viewer, { module: "VISITOR", action: "DELETE", entityType: "VmsDevice", entityId: row.id, summary: `Removed device ${row.name} (${row.serial})` });
  return done(["/visitors/devices"], `${row.name} removed. Its past events stay in the log.`);
}

export async function acknowledgeEventAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const viewer = await requireViewer();
  if (!visitorAccess(viewer).manage) return deny;
  const ev = await prisma.vmsEvent.findFirst({ where: { id: String(formData.get("id") ?? ""), tenantId: viewer.tenantId }, select: { id: true, acknowledgedAt: true } });
  if (!ev) return { ok: false, message: "Event not found." };
  if (!ev.acknowledgedAt) await prisma.vmsEvent.update({ where: { id: ev.id }, data: { acknowledgedAt: new Date(), acknowledgedBy: viewer.user.id } });
  return done(["/visitors/devices", "/visitors"], "Acknowledged.");
}

