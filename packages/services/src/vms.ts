import { randomBytes } from "node:crypto";
import { prisma, type Prisma } from "@keka/db";
import { notify, usersWithPermission } from "./lifecycle";
import { ingestPunches } from "./punch-ingest";
import {
  makePassCode, normalisePassCode, normalisePhone, normaliseEmail, watchlistMatches, strongestAction, badgeLabel,
  canCheckIn, canCheckOut, isNoShow, onSiteFromPunches, sortRollCall, formatPassCode, istClock, PASS_LENGTH,
  VMS_EVENT_LABEL, VMS_ALERT_KINDS,
  type VisitPurposeKey, type VisitStatusKey, type VmsEventKindKey, type RollCallPerson, type WatchEntry,
} from "./vms-math";

/**
 * BOSS VMS on the database: visits from invitation to check-out, the
 * watchlist, device events and the roll-call. Every query is fenced by
 * tenantId; a pass code or visit id from another company finds nothing.
 * Host, front desk and security are told what they need through the same
 * notifications as the rest of the HRMS, and every change lands in the
 * audit log under VISITOR.
 */

export type VmsResult<T = object> = ({ ok: true } & T) | { ok: false; message: string };
export type VmsActor = { userId: string | null; via: "DESK" | "HOST" | "KIOSK" | "DEVICE" | "SYSTEM"; label?: string };

const MANAGE = "visitor.visit.manage";
const NAME_MAX = 120;

// ---- Settings --------------------------------------------------------------------------

export async function vmsSettings(tenantId: string) {
  return prisma.vmsSettings.upsert({ where: { tenantId }, create: { tenantId }, update: {} });
}

/** A fresh, unguessable lobby kiosk address (the old one stops working). */
export async function rotateKioskToken(tenantId: string): Promise<string> {
  const token = randomBytes(18).toString("base64url");
  await prisma.vmsSettings.upsert({ where: { tenantId }, create: { tenantId, kioskToken: token }, update: { kioskToken: token } });
  return token;
}

export async function tenantForKiosk(token: string): Promise<string | null> {
  if (!token || token.length < 16) return null;
  const s = await prisma.vmsSettings.findUnique({ where: { kioskToken: token }, select: { tenantId: true } });
  return s?.tenantId ?? null;
}

// ---- Helpers ------------------------------------------------------------------------------

async function audit(tenantId: string, actor: VmsActor, action: "CREATE" | "UPDATE" | "APPROVE" | "REJECT" | "DELETE", entityType: string, entityId: string | null, summary: string, tx: Prisma.TransactionClient = prisma) {
  await tx.auditLog.create({
    data: {
      tenantId, module: "VISITOR", action, entityType, entityId, summary,
      actorId: actor.userId, actorLabel: actor.userId ? null : actor.label ?? (actor.via === "KIOSK" ? "Lobby kiosk" : actor.via === "DEVICE" ? "Device" : "System"),
    },
  });
}

async function uniquePass(): Promise<{ passCode: string; passToken: string }> {
  for (let i = 0; i < 8; i++) {
    const passCode = makePassCode(randomBytes(PASS_LENGTH));
    if (!(await prisma.visit.findUnique({ where: { passCode }, select: { id: true } }))) {
      return { passCode, passToken: randomBytes(24).toString("base64url") };
    }
  }
  throw new Error("Could not allocate a pass code.");
}

async function activeWatchlist(tenantId: string): Promise<WatchEntry[]> {
  const rows = await prisma.visitorWatchlist.findMany({ where: { tenantId, active: true } });
  return rows.map((r) => ({ id: r.id, fullName: r.fullName, phone: r.phone, email: r.email, idLast4: r.idLast4, company: r.company, action: r.action, active: r.active }));
}

async function alertSecurity(tenantId: string, title: string, body: string, link: string) {
  const users = await usersWithPermission(tenantId, MANAGE);
  if (users.length) await notify({ tenantId, userIds: users, kind: "VISITOR_ALERT", title, body, link, email: true });
}

const nameOf = (e: { displayName: string | null; firstName: string; lastName: string }) => e.displayName ?? `${e.firstName} ${e.lastName}`.trim();
const clean = (v: unknown, max = 200) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

// ---- Creating visits ------------------------------------------------------------------------

export interface VisitInput {
  fullName: string;
  phone?: string | null;
  email?: string | null;
  company?: string | null;
  idType?: string | null;
  idLast4?: string | null;
  hostEmployeeId: string;
  locationId?: string | null;
  purpose?: VisitPurposeKey;
  purposeNote?: string | null;
  expectedAt: Date;
  expectedUntil?: Date | null;
  guests?: number;
  vehicleNumber?: string | null;
  carrying?: string | null;
}

/**
 * An invitation from a host, a walk-in at the desk or the kiosk, or a visit
 * created by API. A watchlist BLOCK refuses it (and tells security); an
 * ALERT lets it through but tells security. A walk-in that needs the host's
 * yes waits as PENDING_APPROVAL and the host is asked.
 */
export async function createVisit(
  tenantId: string, input: VisitInput,
  opts: { source: "INVITE" | "WALK_IN" | "KIOSK" | "API"; actor: VmsActor; status?: "INVITED" | "PENDING_APPROVAL" },
): Promise<VmsResult<{ visitId: string; passCode: string; passToken: string; status: VisitStatusKey; watch: "ALERT" | null }>> {
  const fullName = clean(input.fullName, NAME_MAX);
  if (!fullName || fullName.length < 2) return { ok: false, message: "Enter the visitor's full name." };
  const phone = input.phone ? normalisePhone(input.phone) : null;
  if (input.phone && !phone) return { ok: false, message: "Enter a phone number with at least 10 digits." };
  const email = input.email ? normaliseEmail(input.email) : null;
  if (input.email && !email) return { ok: false, message: "Enter a valid email address." };
  const idLast4 = clean(input.idLast4, 4)?.toUpperCase() ?? null;
  if (Number.isNaN(input.expectedAt.getTime())) return { ok: false, message: "Choose when the visitor is expected." };
  const guests = Math.max(0, Math.min(50, Math.floor(input.guests ?? 0)));

  const [host, location, settings] = await Promise.all([
    prisma.employee.findFirst({ where: { id: input.hostEmployeeId, tenantId, status: { not: "EXITED" } }, select: { id: true, userId: true, firstName: true, lastName: true, displayName: true, locationId: true } }),
    input.locationId ? prisma.location.findFirst({ where: { id: input.locationId, tenantId }, select: { id: true, name: true } }) : Promise.resolve(null),
    vmsSettings(tenantId),
  ]);
  if (!host) return { ok: false, message: "Choose a host who works here." };
  if (input.locationId && !location) return { ok: false, message: "Choose one of the company's sites." };
  const expectedUntil = input.expectedUntil && input.expectedUntil > input.expectedAt
    ? input.expectedUntil
    : new Date(input.expectedAt.getTime() + settings.defaultVisitMinutes * 60_000);

  const matches = watchlistMatches({ fullName, phone, email, idLast4 }, await activeWatchlist(tenantId));
  const action = strongestAction(matches);
  const hostName = nameOf(host);
  if (action === "BLOCK") {
    await alertSecurity(tenantId, `Blocked visitor: ${fullName}`,
      `${fullName}${input.company ? ` (${input.company})` : ""} matches the watchlist and was not registered. ${opts.source === "INVITE" ? `Invited by ${hostName}.` : `Tried to register at the ${opts.source === "KIOSK" ? "lobby kiosk" : "front desk"} to see ${hostName}.`}`,
      "/visitors/watchlist");
    await audit(tenantId, opts.actor, "REJECT", "Visit", null, `Refused to register ${fullName}: watchlist block`);
    return { ok: false, message: "This visitor cannot be registered. Please contact the front desk or security." };
  }

  const status: VisitStatusKey = opts.status ?? (opts.source === "KIOSK" || (opts.source === "WALK_IN" && settings.walkInNeedsApproval && opts.actor.via !== "DESK") ? "PENDING_APPROVAL" : "INVITED");
  const pass = await uniquePass();
  const visit = await prisma.$transaction(async (tx) => {
    const existing = phone || email
      ? await tx.visitor.findFirst({ where: { tenantId, OR: [...(phone ? [{ phone }] : []), ...(email ? [{ email }] : [])] }, orderBy: { updatedAt: "desc" } })
      : null;
    const visitorData = {
      fullName, phone: phone ?? existing?.phone ?? null, email: email ?? existing?.email ?? null,
      company: clean(input.company) ?? existing?.company ?? null,
      idType: clean(input.idType, 40) ?? existing?.idType ?? null, idLast4: idLast4 ?? existing?.idLast4 ?? null,
    };
    const visitor = existing
      ? await tx.visitor.update({ where: { id: existing.id }, data: visitorData })
      : await tx.visitor.create({ data: { tenantId, ...visitorData } });
    const v = await tx.visit.create({
      data: {
        tenantId, visitorId: visitor.id, hostEmployeeId: host.id, locationId: location?.id ?? host.locationId ?? null,
        purpose: input.purpose ?? "MEETING", purposeNote: clean(input.purposeNote, 300), status, source: opts.source,
        expectedAt: input.expectedAt, expectedUntil, guests, vehicleNumber: clean(input.vehicleNumber, 20)?.toUpperCase() ?? null,
        carrying: clean(input.carrying, 300), watchlistHit: action === "ALERT", createdBy: opts.actor.userId, ...pass,
      },
      select: { id: true },
    });
    await audit(tenantId, opts.actor, "CREATE", "Visit", v.id,
      `${status === "PENDING_APPROVAL" ? "Walk-in" : opts.source === "INVITE" ? "Invited" : "Registered"} ${fullName} to see ${hostName}`, tx);
    return v;
  });

  if (action === "ALERT") {
    await alertSecurity(tenantId, `Watchlist alert: ${fullName}`, `${fullName} matches the watchlist (alert only) and is ${status === "PENDING_APPROVAL" ? "waiting at reception" : "expected"} to see ${hostName}.`, `/visitors/${visit.id}`);
  }
  if (status === "PENDING_APPROVAL" && host.userId) {
    await notify({
      tenantId, userIds: [host.userId], kind: "VISITOR", email: true,
      title: `${fullName} is at reception to see you`,
      body: `${input.company ? `${clean(input.company)} · ` : ""}Approve or decline so the front desk can let them in.`,
      link: `/visitors/${visit.id}`, relatedType: "Visit", relatedId: visit.id,
    });
  }
  return { ok: true, visitId: visit.id, ...pass, status, watch: action === "ALERT" ? "ALERT" : null };
}

// ---- Moving a visit along --------------------------------------------------------------------

const VISIT_INCLUDE = {
  visitor: true,
  host: { select: { id: true, userId: true, firstName: true, lastName: true, displayName: true } },
  location: { select: { id: true, name: true } },
} satisfies Prisma.VisitInclude;

async function findVisit(tenantId: string, ref: { visitId?: string | null; passCode?: string | null }) {
  if (ref.visitId) return prisma.visit.findFirst({ where: { id: ref.visitId, tenantId }, include: VISIT_INCLUDE });
  const code = normalisePassCode(ref.passCode);
  return code ? prisma.visit.findFirst({ where: { passCode: code, tenantId }, include: VISIT_INCLUDE }) : null;
}

/**
 * Check a visitor in: the pass must be live and in its window, the agreement
 * accepted if the company asks for one, the ID recorded if required, and the
 * watchlist clear (BLOCK refuses entry and tells security). A badge number
 * is issued and the host is told their visitor is here.
 */
export async function checkInVisit(
  tenantId: string, ref: { visitId?: string | null; passCode?: string | null }, actor: VmsActor,
  opts: { ndaAccepted?: boolean; idType?: string | null; idLast4?: string | null; now?: Date } = {},
): Promise<VmsResult<{ visitId: string; badge: string; visitorName: string; hostName: string }>> {
  const now = opts.now ?? new Date();
  const visit = await findVisit(tenantId, ref);
  if (!visit) return { ok: false, message: "No visit matches that pass." };
  const verdict = canCheckIn(visit, now);
  if (!verdict.ok) return { ok: false, message: verdict.reason };
  const settings = await vmsSettings(tenantId);
  if (settings.requireNda && !visit.ndaAcceptedAt && !opts.ndaAccepted) return { ok: false, message: "The visitor needs to accept the visitor agreement first." };
  const idLast4 = clean(opts.idLast4, 4)?.toUpperCase() ?? null;
  if (settings.requireIdProof && !visit.visitor.idLast4 && !idLast4) {
    return { ok: false, message: actor.via === "KIOSK" ? "Please show a photo ID at the front desk to finish checking in." : "Record the visitor's photo ID before checking them in." };
  }

  const matches = watchlistMatches({ fullName: visit.visitor.fullName, phone: visit.visitor.phone, email: visit.visitor.email, idLast4: idLast4 ?? visit.visitor.idLast4 }, await activeWatchlist(tenantId));
  const action = strongestAction(matches);
  const hostName = nameOf(visit.host);
  if (action === "BLOCK") {
    await prisma.visit.update({ where: { id: visit.id }, data: { status: "DENIED", denyReason: "Matched the security watchlist", watchlistHit: true, decidedAt: now, decidedBy: actor.userId } });
    await audit(tenantId, actor, "REJECT", "Visit", visit.id, `Refused entry to ${visit.visitor.fullName}: watchlist block`);
    await alertSecurity(tenantId, `Blocked at check-in: ${visit.visitor.fullName}`, `${visit.visitor.fullName} matches the watchlist and was refused entry (host ${hostName}).`, `/visitors/${visit.id}`);
    return { ok: false, message: "Entry refused. Please wait for security." };
  }

  const done = await prisma.$transaction(async (tx) => {
    const s = await tx.vmsSettings.update({ where: { tenantId }, data: { nextBadgeNumber: { increment: 1 } }, select: { nextBadgeNumber: true, badgePrefix: true } });
    const badge = badgeLabel(s.badgePrefix, s.nextBadgeNumber - 1);
    // Only a still-INVITED visit moves, so two desks cannot check the same pass in twice.
    const moved = await tx.visit.updateMany({
      where: { id: visit.id, tenantId, status: "INVITED" },
      data: {
        status: "CHECKED_IN", checkedInAt: now, checkedInBy: actor.userId, badgeNumber: badge,
        ndaAcceptedAt: visit.ndaAcceptedAt ?? (opts.ndaAccepted ? now : null), watchlistHit: visit.watchlistHit || action === "ALERT",
      },
    });
    if (moved.count === 0) return null;
    if (idLast4 || opts.idType) {
      await tx.visitor.update({ where: { id: visit.visitorId }, data: { ...(idLast4 ? { idLast4 } : {}), ...(opts.idType ? { idType: clean(opts.idType, 40) } : {}) } });
    }
    await audit(tenantId, actor, "UPDATE", "Visit", visit.id, `Checked in ${visit.visitor.fullName} (${badge})${actor.via === "KIOSK" ? " at the lobby kiosk" : actor.via === "DEVICE" ? " by an access device" : ""}`, tx);
    return badge;
  });
  if (!done) return { ok: false, message: "This visitor is already checked in." };

  if (visit.host.userId) {
    await notify({
      tenantId, userIds: [visit.host.userId], kind: "VISITOR", email: true,
      title: `${visit.visitor.fullName} has arrived`,
      body: `Checked in ${visit.location ? `at ${visit.location.name} ` : ""}at ${istClock(now)} · badge ${done}${visit.guests ? ` · with ${visit.guests} guest${visit.guests === 1 ? "" : "s"}` : ""}.`,
      link: `/visitors/${visit.id}`, relatedType: "Visit", relatedId: visit.id,
    });
  }
  if (action === "ALERT") await alertSecurity(tenantId, `Watchlist alert at check-in: ${visit.visitor.fullName}`, `${visit.visitor.fullName} (alert only) has checked in to see ${hostName}, badge ${done}.`, `/visitors/${visit.id}`);
  return { ok: true, visitId: visit.id, badge: done, visitorName: visit.visitor.fullName, hostName };
}

export async function checkOutVisit(tenantId: string, ref: { visitId?: string | null; passCode?: string | null }, actor: VmsActor, now = new Date()): Promise<VmsResult<{ visitId: string; visitorName: string }>> {
  const visit = await findVisit(tenantId, ref);
  if (!visit) return { ok: false, message: "No visit matches that pass." };
  const verdict = canCheckOut(visit.status);
  if (!verdict.ok) return { ok: false, message: verdict.reason };
  const moved = await prisma.visit.updateMany({ where: { id: visit.id, tenantId, status: "CHECKED_IN" }, data: { status: "CHECKED_OUT", checkedOutAt: now, checkedOutBy: actor.userId } });
  if (moved.count === 0) return { ok: false, message: "This visitor is not checked in." };
  await audit(tenantId, actor, "UPDATE", "Visit", visit.id, `Checked out ${visit.visitor.fullName}${visit.badgeNumber ? ` (${visit.badgeNumber})` : ""}`);
  return { ok: true, visitId: visit.id, visitorName: visit.visitor.fullName };
}

/** The host (or the front desk) says yes or no to a walk-in. */
export async function decideWalkIn(tenantId: string, visitId: string, decision: "APPROVE" | "DENY", actor: VmsActor, reason?: string | null, now = new Date()): Promise<VmsResult> {
  const visit = await prisma.visit.findFirst({ where: { id: visitId, tenantId }, include: VISIT_INCLUDE });
  if (!visit) return { ok: false, message: "Visit not found." };
  if (visit.status !== "PENDING_APPROVAL") return { ok: false, message: "This visit is not waiting for a decision." };
  if (decision === "DENY" && !clean(reason)) return { ok: false, message: "Give a reason for declining." };
  const moved = await prisma.visit.updateMany({
    where: { id: visit.id, tenantId, status: "PENDING_APPROVAL" },
    data: decision === "APPROVE"
      ? { status: "INVITED", decidedAt: now, decidedBy: actor.userId }
      : { status: "DENIED", decidedAt: now, decidedBy: actor.userId, denyReason: clean(reason, 300) },
  });
  if (moved.count === 0) return { ok: false, message: "Someone else has already decided this visit." };
  await audit(tenantId, actor, decision === "APPROVE" ? "APPROVE" : "REJECT", "Visit", visit.id, `${decision === "APPROVE" ? "Approved" : "Declined"} walk-in ${visit.visitor.fullName}`);
  const desk = await usersWithPermission(tenantId, MANAGE);
  if (desk.length) {
    await notify({
      tenantId, userIds: desk, kind: "VISITOR",
      title: decision === "APPROVE" ? `${nameOf(visit.host)} approved ${visit.visitor.fullName}` : `${nameOf(visit.host)} declined ${visit.visitor.fullName}`,
      body: decision === "APPROVE" ? `Pass ${formatPassCode(visit.passCode)} — check them in.` : clean(reason, 300),
      link: `/visitors/${visit.id}`, relatedType: "Visit", relatedId: visit.id,
    });
  }
  return { ok: true };
}

export async function cancelVisit(tenantId: string, visitId: string, actor: VmsActor, reason?: string | null): Promise<VmsResult> {
  const visit = await prisma.visit.findFirst({ where: { id: visitId, tenantId }, include: { visitor: { select: { fullName: true } } } });
  if (!visit) return { ok: false, message: "Visit not found." };
  if (visit.status !== "INVITED" && visit.status !== "PENDING_APPROVAL") return { ok: false, message: "Only an upcoming visit can be cancelled." };
  await prisma.visit.update({ where: { id: visit.id }, data: { status: "CANCELLED", cancelReason: clean(reason, 300) } });
  await audit(tenantId, actor, "UPDATE", "Visit", visit.id, `Cancelled the visit of ${visit.visitor.fullName}`);
  return { ok: true };
}

/** The visitor accepts the agreement from their own pass page, before arriving. */
export async function acceptAgreementByToken(passToken: string, now = new Date()): Promise<VmsResult> {
  const visit = await prisma.visit.findUnique({ where: { passToken }, select: { id: true, tenantId: true, status: true, ndaAcceptedAt: true } });
  if (!visit || !["INVITED", "PENDING_APPROVAL"].includes(visit.status)) return { ok: false, message: "This pass is not active." };
  if (!visit.ndaAcceptedAt) await prisma.visit.update({ where: { id: visit.id }, data: { ndaAcceptedAt: now } });
  return { ok: true };
}

// ---- Housekeeping ------------------------------------------------------------------------------

/** Invited or waiting visits whose day has passed become no-shows. */
export async function markNoShows(now = new Date(), tenantId?: string): Promise<number> {
  const open = await prisma.visit.findMany({
    where: { ...(tenantId ? { tenantId } : {}), status: { in: ["INVITED", "PENDING_APPROVAL"] }, expectedAt: { lt: now } },
    select: { id: true, status: true, expectedAt: true, expectedUntil: true },
  });
  const ids = open.filter((v) => isNoShow(v, now)).map((v) => v.id);
  if (ids.length) await prisma.visit.updateMany({ where: { id: { in: ids } }, data: { status: "NO_SHOW" } });
  return ids.length;
}

/** Closed visits, their events and visitors with nothing left are deleted after each company's retention period. */
export async function purgeVisits(now = new Date()): Promise<{ visits: number; visitors: number; events: number }> {
  const settings = await prisma.vmsSettings.findMany({ select: { tenantId: true, retentionDays: true } });
  let visits = 0, visitors = 0, events = 0;
  for (const s of settings) {
    const before = new Date(now.getTime() - Math.max(30, s.retentionDays) * 86_400_000);
    events += (await prisma.vmsEvent.deleteMany({ where: { tenantId: s.tenantId, occurredAt: { lt: before } } })).count;
    visits += (await prisma.visit.deleteMany({ where: { tenantId: s.tenantId, status: { in: ["CHECKED_OUT", "CANCELLED", "DENIED", "NO_SHOW"] }, updatedAt: { lt: before } } })).count;
    visitors += (await prisma.visitor.deleteMany({ where: { tenantId: s.tenantId, visits: { none: {} }, updatedAt: { lt: before } } })).count;
  }
  return { visits, visitors, events };
}

// ---- Roll-call ---------------------------------------------------------------------------------

/**
 * Everyone to account for if the building is evacuated: visitors checked in
 * now, and employees whose last punch today (not a remote one) is an IN. A
 * site narrows both to that location.
 */
export async function rollCall(tenantId: string, locationId: string | null, now = new Date()): Promise<RollCallPerson[]> {
  const ist = new Date(now.getTime() + 330 * 60_000);
  const dayStart = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate()) - 330 * 60_000);
  const [visits, punches] = await Promise.all([
    prisma.visit.findMany({
      where: { tenantId, status: "CHECKED_IN", ...(locationId ? { locationId } : {}) },
      include: { visitor: { select: { fullName: true, company: true, phone: true } }, host: { select: { firstName: true, lastName: true, displayName: true } } },
    }),
    prisma.attendanceLog.findMany({
      where: { tenantId, timestamp: { gte: dayStart, lte: now }, status: "VALID", ...(locationId ? { employee: { locationId } } : {}) },
      select: { employeeId: true, direction: true, timestamp: true, source: true },
    }),
  ]);
  const byEmp = new Map<string, Array<{ direction: number; at: Date; remote: boolean }>>();
  for (const p of punches) byEmp.set(p.employeeId, [...(byEmp.get(p.employeeId) ?? []), { direction: p.direction, at: p.timestamp, remote: p.source === "REMOTE" }]);
  const onSite = [...byEmp].map(([id, list]) => ({ id, ...onSiteFromPunches(list) })).filter((x) => x.onSite);
  const emps = onSite.length
    ? await prisma.employee.findMany({ where: { tenantId, id: { in: onSite.map((x) => x.id) } }, select: { id: true, firstName: true, lastName: true, displayName: true, mobile: true, department: { select: { name: true } } } })
    : [];
  const since = new Map(onSite.map((x) => [x.id, x.since!]));
  const people: RollCallPerson[] = [
    ...visits.map((v) => ({
      kind: "VISITOR" as const, id: v.id, name: v.visitor.fullName,
      detail: [v.badgeNumber, v.visitor.company, `host ${nameOf(v.host)}`, v.visitor.phone ? `+91 ${v.visitor.phone}` : null].filter(Boolean).join(" · "),
      since: v.checkedInAt ?? v.updatedAt, extra: v.guests,
    })),
    ...emps.map((e) => ({
      kind: "EMPLOYEE" as const, id: e.id, name: nameOf(e),
      detail: [e.department?.name, e.mobile].filter(Boolean).join(" · "), since: since.get(e.id)!, extra: 0,
    })),
  ];
  return sortRollCall(people);
}

// ---- Device events -----------------------------------------------------------------------------

export const MAX_VMS_EVENTS = 200;
const KINDS: VmsEventKindKey[] = ["FACE_MATCH", "FACE_UNKNOWN", "WATCHLIST_MATCH", "ANPR", "OCCUPANCY", "TAILGATING", "LOITERING", "DOOR_FORCED", "ENTRY", "EXIT", "OTHER"];

export interface RawVmsEvent {
  deviceSerial?: unknown; kind?: unknown; occurredAt?: unknown; passCode?: unknown; employeeCode?: unknown;
  personName?: unknown; plate?: unknown; count?: unknown; confidence?: unknown; snapshotUrl?: unknown; externalId?: unknown;
}
export interface VmsIngestResult { accepted: number; duplicates: number; rejected: Array<{ index: number; error: string }>; outcomes: Array<{ index: number; outcome: string }> }

/**
 * Events from registered cameras, door controllers and kiosks. Each is
 * stored once (a resend with the same externalId is a duplicate) and acted
 * on: ENTRY with a live pass checks the visitor in, EXIT checks them out, a
 * recognised employee at a device that "punches attendance" records a
 * punch, and watchlist matches, tailgating, loitering and forced doors alert
 * the front desk and security.
 */
export async function ingestVmsEvents(tenantId: string, raw: RawVmsEvent[], now = new Date()): Promise<VmsIngestResult> {
  const result: VmsIngestResult = { accepted: 0, duplicates: 0, rejected: [], outcomes: [] };
  const serials = [...new Set(raw.map((e) => (typeof e.deviceSerial === "string" ? e.deviceSerial.trim() : "")).filter(Boolean))];
  const devices = await prisma.vmsDevice.findMany({ where: { tenantId, serial: { in: serials } } });
  const bySerial = new Map(devices.map((d) => [d.serial, d]));
  const seen = new Set<string>();

  for (const [index, e] of raw.entries()) {
    const serial = typeof e.deviceSerial === "string" ? e.deviceSerial.trim() : "";
    const device = bySerial.get(serial);
    const kind = typeof e.kind === "string" ? (e.kind.trim().toUpperCase() as VmsEventKindKey) : null;
    const at = typeof e.occurredAt === "string" || typeof e.occurredAt === "number" ? new Date(e.occurredAt) : new Date(NaN);
    const externalId = typeof e.externalId === "string" || typeof e.externalId === "number" ? `${serial}:${String(e.externalId).slice(0, 120)}` : null;
    const confidence = typeof e.confidence === "number" && e.confidence >= 0 && e.confidence <= 1 ? e.confidence : null;
    const err = !serial ? "deviceSerial is required"
      : !device ? `Device ${serial} is not registered in Visitors › Devices`
      : !device.active ? `Device ${serial} is switched off`
      : !kind || !KINDS.includes(kind) ? `kind must be one of ${KINDS.join(", ")}`
      : Number.isNaN(at.getTime()) ? "occurredAt must be an ISO 8601 date-time"
      : at.getTime() > now.getTime() + 5 * 60_000 ? "occurredAt is in the future"
      : at.getTime() < now.getTime() - 7 * 86_400_000 ? "occurredAt is more than 7 days old"
      : e.confidence !== undefined && confidence === null ? "confidence must be a number from 0 to 1"
      : null;
    if (err) { result.rejected.push({ index, error: err }); continue; }
    if (externalId && (seen.has(externalId) || await prisma.vmsEvent.findUnique({ where: { tenantId_externalId: { tenantId, externalId } }, select: { id: true } }))) {
      result.duplicates++; continue;
    }
    if (externalId) seen.add(externalId);

    const passCode = normalisePassCode(e.passCode);
    const visit = passCode ? await prisma.visit.findFirst({ where: { tenantId, passCode }, select: { id: true, status: true } }) : null;
    const code = typeof e.employeeCode === "string" ? e.employeeCode.trim() : "";
    const employee = code
      ? await prisma.employee.findFirst({ where: { tenantId, OR: [{ attendanceNumber: code }, { employeeNumber: code }] }, select: { id: true, employeeNumber: true, attendanceNumber: true } })
      : null;
    const actor: VmsActor = { userId: null, via: "DEVICE", label: `${device!.name} (${serial})` };
    let outcome: string | null = null;

    if (kind === "ENTRY" && visit?.status === "INVITED") {
      const r = await checkInVisit(tenantId, { visitId: visit.id }, actor, { now: at });
      outcome = r.ok ? `Checked in, badge ${r.badge}` : `Not checked in: ${r.message}`;
    } else if (kind === "EXIT" && visit?.status === "CHECKED_IN") {
      const r = await checkOutVisit(tenantId, { visitId: visit.id }, actor, at);
      outcome = r.ok ? "Checked out" : `Not checked out: ${r.message}`;
    } else if (kind === "FACE_MATCH" && employee && device!.punchesAttendance) {
      const r = await ingestPunches(tenantId, [{ employeeCode: employee.attendanceNumber ?? employee.employeeNumber, timestamp: at.toISOString() }], now);
      outcome = r.accepted ? "Attendance punch recorded" : r.duplicates ? "Attendance punch already recorded" : `No punch: ${r.rejected[0]?.error ?? "rejected"}`;
    }
    if (VMS_ALERT_KINDS.includes(kind!)) {
      const who = typeof e.personName === "string" && e.personName.trim() ? e.personName.trim().slice(0, 120) : null;
      await alertSecurity(tenantId, `${VMS_EVENT_LABEL[kind!]} at ${device!.zone ?? device!.name}`,
        `${who ? `${who} — ` : ""}${device!.name} reported ${VMS_EVENT_LABEL[kind!].toLowerCase()} at ${istClock(at)}.`, "/visitors/devices?tab=events");
      outcome = outcome ? `${outcome}; security alerted` : "Security alerted";
    }

    await prisma.vmsEvent.create({
      data: {
        tenantId, deviceId: device!.id, locationId: device!.locationId, kind: kind!, occurredAt: at,
        visitId: visit?.id ?? null, employeeId: employee?.id ?? null,
        personName: typeof e.personName === "string" ? e.personName.trim().slice(0, 120) || null : null,
        plate: typeof e.plate === "string" ? e.plate.replace(/\s/g, "").toUpperCase().slice(0, 20) || null : null,
        count: typeof e.count === "number" && Number.isInteger(e.count) && e.count >= 0 ? e.count : null,
        confidence, snapshotUrl: typeof e.snapshotUrl === "string" && /^https:\/\//.test(e.snapshotUrl) ? e.snapshotUrl.slice(0, 500) : null,
        outcome, externalId,
      },
    });
    result.accepted++;
    if (outcome) result.outcomes.push({ index, outcome });
  }
  if (devices.length) await prisma.vmsDevice.updateMany({ where: { tenantId, id: { in: devices.map((d) => d.id) } }, data: { lastSeenAt: now } });
  return result;
}
