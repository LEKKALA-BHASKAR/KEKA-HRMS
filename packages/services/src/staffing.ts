import { randomBytes } from "node:crypto";
import { prisma, Prisma } from "@keka/db";
import { notify, usersWithPermission } from "./lifecycle";
import {
  margin, timesheetTotals, validateDays, staffWeekStart, staffRateOn, commission, permFee, invoiceTotals, invoiceNumber,
  checkCredentials, credentialsClear, matchScore, endingSoon, redeploymentRate, fillRate, round2,
  type RateUnit, type CredentialCheck, type MatchResult,
} from "./staffing-math";

/**
 * Staffing on the database, for firms that place temps, contractors and
 * permanent hires with clients. Every query is fenced by tenantId, every
 * change lands in the audit log under STAFFING, and the arithmetic lives in
 * staffing-math so it is tested on its own.
 */

export type StaffingResult<T = object> = ({ ok: true } & T) | { ok: false; message: string };
export type StaffingActor = { userId: string | null; label?: string };
type Tx = Prisma.TransactionClient;

const n = (d: Prisma.Decimal | number | null | undefined) => (d === null || d === undefined ? 0 : Number(d));
const nOrNull = (d: Prisma.Decimal | number | null | undefined) => (d === null || d === undefined ? null : Number(d));
const DAY = 86_400_000;
const utcDay = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
const fail = (message: string): { ok: false; message: string } => ({ ok: false, message });
const token = () => randomBytes(24).toString("base64url");

export const STAFFING_PERMS = {
  VIEW: "staffing.desk.view",
  MANAGE: "staffing.desk.manage",
  APPROVE: "staffing.placement.approve",
  FINANCE: "staffing.finance.manage",
  SETTINGS: "staffing.settings.manage",
} as const;

// ---- Settings, numbering, audit ---------------------------------------------------------

export async function staffingSettings(tenantId: string, tx: Tx = prisma) {
  return tx.staffingSettings.upsert({ where: { tenantId }, create: { tenantId }, update: {} });
}

export interface StaffingSettingsInput {
  defaultBurdenPct: number; otAfterHours: number; otPayMultiplier: number; otBillMultiplier: number;
  commissionPct: number; recruiterSplitPct: number; invoiceTaxPct: number; invoicePrefix: string;
  redeployWindowDays: number; approvalLinkDays: number; minMarginPct: number;
}

export async function saveStaffingSettings(tenantId: string, input: StaffingSettingsInput, actor: StaffingActor): Promise<StaffingResult> {
  const pct = (v: number) => Number.isFinite(v) && v >= 0 && v <= 100;
  if (![input.defaultBurdenPct, input.commissionPct, input.recruiterSplitPct, input.invoiceTaxPct, input.minMarginPct].every(pct)) return fail("Percentages must be between 0 and 100.");
  if (!(input.otAfterHours > 0 && input.otAfterHours <= 168)) return fail("Overtime starts after 1–168 hours a week.");
  if (!(input.otPayMultiplier >= 1 && input.otPayMultiplier <= 5 && input.otBillMultiplier >= 1 && input.otBillMultiplier <= 5)) return fail("Overtime multipliers are between 1 and 5.");
  if (!/^[A-Z0-9]{2,8}$/.test(input.invoicePrefix)) return fail("Invoice prefix: 2–8 capital letters or digits.");
  if (!(input.redeployWindowDays >= 7 && input.redeployWindowDays <= 120)) return fail("The redeployment window is 7–120 days.");
  if (!(input.approvalLinkDays >= 1 && input.approvalLinkDays <= 60)) return fail("Approval links last 1–60 days.");
  await staffingSettings(tenantId);
  await prisma.staffingSettings.update({ where: { tenantId }, data: input });
  await audit(tenantId, actor, "UPDATE", "StaffingSettings", null, "Updated staffing settings");
  return { ok: true };
}

async function nextNumber(tx: Tx, tenantId: string, field: "nextJobNo" | "nextPlacementNo" | "nextInvoiceNo"): Promise<number> {
  await staffingSettings(tenantId, tx);
  const s = await tx.staffingSettings.update({ where: { tenantId }, data: { [field]: { increment: 1 } } });
  return s[field] - 1;
}

async function audit(tenantId: string, actor: StaffingActor, action: "CREATE" | "UPDATE" | "APPROVE" | "REJECT" | "DELETE", entityType: string, entityId: string | null, summary: string, tx: Tx = prisma) {
  await tx.auditLog.create({
    data: { tenantId, module: "STAFFING", action, entityType, entityId, summary, actorId: actor.userId, actorLabel: actor.userId ? null : actor.label ?? "System" },
  });
}

async function tell(tenantId: string, userIds: Array<string | null | undefined>, title: string, body: string, link: string, email = false) {
  const ids = userIds.filter((u): u is string => !!u);
  if (ids.length) await notify({ tenantId, userIds: ids, kind: "STAFFING", title, body, link, email });
}

const candidateName = (c: { firstName: string; lastName: string }) => `${c.firstName} ${c.lastName}`.trim();

// ---- Client contacts ----------------------------------------------------------------------

export interface ContactInput {
  id?: string | null; clientId: string; name: string; title?: string | null; email?: string | null; phone?: string | null;
  isHiringManager: boolean; isBilling: boolean; isTimesheetApprover: boolean;
}

export async function saveContact(tenantId: string, input: ContactInput, actor: StaffingActor): Promise<StaffingResult<{ id: string }>> {
  const client = await prisma.client.findFirst({ where: { id: input.clientId, tenantId }, select: { id: true } });
  if (!client) return fail("That client was not found.");
  if (input.isTimesheetApprover && !input.email) return fail("A timesheet approver needs an email address for the approval link.");
  if (input.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email)) return fail("Enter a valid email address.");
  const data = {
    name: input.name.trim(), title: input.title?.trim() || null, email: input.email?.trim().toLowerCase() || null, phone: input.phone?.trim() || null,
    isHiringManager: input.isHiringManager, isBilling: input.isBilling, isTimesheetApprover: input.isTimesheetApprover,
  };
  if (input.id) {
    const existing = await prisma.clientContact.findFirst({ where: { id: input.id, tenantId, clientId: client.id } });
    if (!existing) return fail("That contact was not found.");
    await prisma.clientContact.update({ where: { id: existing.id }, data });
    await audit(tenantId, actor, "UPDATE", "ClientContact", existing.id, `Updated contact ${data.name}`);
    return { ok: true, id: existing.id };
  }
  const created = await prisma.clientContact.create({ data: { tenantId, clientId: client.id, ...data } });
  await audit(tenantId, actor, "CREATE", "ClientContact", created.id, `Added contact ${data.name}`);
  return { ok: true, id: created.id };
}

export async function setContactActive(tenantId: string, id: string, active: boolean, actor: StaffingActor): Promise<StaffingResult> {
  const c = await prisma.clientContact.findFirst({ where: { id, tenantId } });
  if (!c) return fail("That contact was not found.");
  await prisma.clientContact.update({ where: { id }, data: { isActive: active } });
  await audit(tenantId, actor, "UPDATE", "ClientContact", id, `${active ? "Reactivated" : "Deactivated"} contact ${c.name}`);
  return { ok: true };
}

// ---- Job orders ---------------------------------------------------------------------------

export interface JobOrderInput {
  clientId: string; contactId?: string | null; opportunityId?: string | null;
  title: string; description?: string | null; type: "TEMP" | "CONTRACT" | "PERMANENT"; openings: number;
  city?: string | null; isRemote: boolean; skills: string[]; minExperience?: number | null; maxExperience?: number | null;
  rateUnit: RateUnit; payRate?: number | null; billRate?: number | null; salary?: number | null; feePct?: number | null;
  startDate?: Date | null; endDate?: Date | null; requiredCredentials: string[]; ownerUserId?: string | null;
}

function checkJobOrder(input: JobOrderInput): string | null {
  if (!input.title.trim()) return "Give the job order a title.";
  if (!(Number.isInteger(input.openings) && input.openings >= 1 && input.openings <= 500)) return "Openings must be 1–500.";
  if (input.minExperience != null && input.maxExperience != null && input.minExperience > input.maxExperience) return "Minimum experience is more than the maximum.";
  if (input.startDate && input.endDate && input.endDate < input.startDate) return "The end date is before the start date.";
  if (input.type === "PERMANENT") {
    if (!(input.salary && input.salary > 0)) return "A permanent job order needs the annual salary.";
    if (!(input.feePct && input.feePct > 0 && input.feePct <= 100)) return "A permanent job order needs a fee % (1–100).";
  } else {
    if (input.payRate != null && input.payRate < 0) return "The pay rate cannot be negative.";
    if (input.billRate != null && input.billRate < 0) return "The bill rate cannot be negative.";
  }
  return null;
}

export async function createJobOrder(tenantId: string, input: JobOrderInput, actor: StaffingActor): Promise<StaffingResult<{ id: string; number: string }>> {
  const problem = checkJobOrder(input);
  if (problem) return fail(problem);
  const client = await prisma.client.findFirst({ where: { id: input.clientId, tenantId, isActive: true }, select: { id: true, name: true } });
  if (!client) return fail("Choose an active client.");
  if (input.contactId && !(await prisma.clientContact.findFirst({ where: { id: input.contactId, tenantId, clientId: client.id }, select: { id: true } }))) return fail("That contact does not belong to this client.");
  if (input.opportunityId && !(await prisma.opportunity.findFirst({ where: { id: input.opportunityId, tenantId }, select: { id: true } }))) return fail("That opportunity was not found.");
  const created = await prisma.$transaction(async (tx) => {
    const no = await nextNumber(tx, tenantId, "nextJobNo");
    return tx.staffingJobOrder.create({
      data: {
        tenantId, number: `JO-${String(no).padStart(4, "0")}`, clientId: client.id, contactId: input.contactId || null, opportunityId: input.opportunityId || null,
        title: input.title.trim(), description: input.description?.trim() || null, type: input.type, openings: input.openings,
        city: input.city?.trim() || null, isRemote: input.isRemote, skills: [...new Set(input.skills.map((s) => s.trim()).filter(Boolean))],
        minExperience: input.minExperience ?? null, maxExperience: input.maxExperience ?? null, rateUnit: input.rateUnit,
        payRate: input.type === "PERMANENT" ? null : input.payRate ?? null, billRate: input.type === "PERMANENT" ? null : input.billRate ?? null,
        salary: input.type === "PERMANENT" ? input.salary ?? null : null, feePct: input.type === "PERMANENT" ? input.feePct ?? null : null,
        startDate: input.startDate ?? null, endDate: input.endDate ?? null,
        requiredCredentials: [...new Set(input.requiredCredentials.map((s) => s.trim()).filter(Boolean))], ownerUserId: input.ownerUserId ?? actor.userId,
      },
    });
  });
  await audit(tenantId, actor, "CREATE", "StaffingJobOrder", created.id, `Opened job order ${created.number} — ${created.title} for ${client.name}`);
  return { ok: true, id: created.id, number: created.number };
}

/** "Convert to job order": an opportunity with a client becomes an open job order, pre-filled. */
export async function convertOpportunity(tenantId: string, opportunityId: string, actor: StaffingActor): Promise<StaffingResult<{ id: string; number: string }>> {
  const opp = await prisma.opportunity.findFirst({ where: { id: opportunityId, tenantId } });
  if (!opp) return fail("That opportunity was not found.");
  if (!opp.clientId) return fail("Convert the prospect to a client first; a job order needs a client.");
  const existing = await prisma.staffingJobOrder.findFirst({ where: { tenantId, opportunityId }, select: { id: true, number: true } });
  if (existing) return fail(`Already converted to ${existing.number}.`);
  return createJobOrder(tenantId, {
    clientId: opp.clientId, opportunityId, title: opp.name, description: opp.description, type: "TEMP", openings: 1,
    isRemote: false, skills: [], rateUnit: "HOUR", startDate: opp.expectedProjectStart, endDate: opp.expectedProjectEnd, requiredCredentials: [],
  }, actor);
}

export async function setJobOrderStatus(tenantId: string, id: string, status: "OPEN" | "ON_HOLD" | "FILLED" | "CLOSED", actor: StaffingActor): Promise<StaffingResult> {
  const jo = await prisma.staffingJobOrder.findFirst({ where: { id, tenantId } });
  if (!jo) return fail("That job order was not found.");
  await prisma.staffingJobOrder.update({ where: { id }, data: { status } });
  await audit(tenantId, actor, "UPDATE", "StaffingJobOrder", id, `${jo.number} is now ${status.replace("_", " ").toLowerCase()}`);
  return { ok: true };
}

// ---- Matching and submissions -----------------------------------------------------------

const skillsOf = (v: Prisma.JsonValue | null): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

/** When each candidate is free: the day after their current assignment ends (null = now). */
async function availability(tenantId: string, candidateIds: string[]): Promise<Map<string, Date | null>> {
  const busy = await prisma.staffingPlacement.findMany({
    where: { tenantId, candidateId: { in: candidateIds }, status: { in: ["APPROVED", "ACTIVE"] } },
    select: { candidateId: true, endDate: true },
  });
  const out = new Map<string, Date | null>();
  for (const b of busy) {
    const free = b.endDate ? new Date(utcDay(b.endDate).getTime() + DAY) : new Date(8.64e15);
    const prev = out.get(b.candidateId);
    if (!prev || free > prev) out.set(b.candidateId, free);
  }
  return out;
}

export interface Recommendation extends MatchResult { candidateId: string; name: string; title: string | null; city: string | null; availableFrom: Date | null }

/** The best-fitting candidates for a job order who have not been submitted to it yet. */
export async function recommendCandidates(tenantId: string, jobOrderId: string, limit = 10): Promise<Recommendation[]> {
  const jo = await prisma.staffingJobOrder.findFirst({ where: { id: jobOrderId, tenantId }, include: { submissions: { select: { candidateId: true } } } });
  if (!jo) return [];
  const already = new Set(jo.submissions.map((s) => s.candidateId));
  const pool = await prisma.candidate.findMany({
    where: { tenantId, convertedEmployeeId: null, id: { notIn: [...already] } },
    select: { id: true, firstName: true, lastName: true, currentTitle: true, city: true, skills: true, totalExperienceYears: true },
    orderBy: { updatedAt: "desc" }, take: 3000,
  });
  const avail = await availability(tenantId, pool.map((p) => p.id));
  const job = { skills: jo.skills, city: jo.city, isRemote: jo.isRemote, minExperience: nOrNull(jo.minExperience), maxExperience: nOrNull(jo.maxExperience), startDate: jo.startDate };
  return pool
    .map((c) => {
      const availableFrom = avail.get(c.id) ?? null;
      const r = matchScore(job, { skills: skillsOf(c.skills), city: c.city, experience: nOrNull(c.totalExperienceYears), availableFrom });
      return { ...r, candidateId: c.id, name: candidateName(c), title: c.currentTitle, city: c.city, availableFrom };
    })
    // A job order that names skills only recommends people who have at least one of them.
    .filter((r) => r.score > 0 && (!jo.skills.length || r.matchedSkills.length > 0))
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
    .slice(0, limit);
}

export async function submitCandidate(tenantId: string, jobOrderId: string, candidateId: string, note: string | null, actor: StaffingActor): Promise<StaffingResult<{ id: string; score: number }>> {
  const jo = await prisma.staffingJobOrder.findFirst({ where: { id: jobOrderId, tenantId } });
  if (!jo) return fail("That job order was not found.");
  if (jo.status !== "OPEN") return fail(`${jo.number} is ${jo.status.replace("_", " ").toLowerCase()}; reopen it to submit candidates.`);
  const c = await prisma.candidate.findFirst({ where: { id: candidateId, tenantId } });
  if (!c) return fail("That candidate was not found.");
  if (await prisma.staffingSubmission.findUnique({ where: { jobOrderId_candidateId: { jobOrderId, candidateId } }, select: { id: true } })) return fail(`${candidateName(c)} is already submitted to ${jo.number}.`);
  const avail = await availability(tenantId, [c.id]);
  const { score } = matchScore(
    { skills: jo.skills, city: jo.city, isRemote: jo.isRemote, minExperience: nOrNull(jo.minExperience), maxExperience: nOrNull(jo.maxExperience), startDate: jo.startDate },
    { skills: skillsOf(c.skills), city: c.city, experience: nOrNull(c.totalExperienceYears), availableFrom: avail.get(c.id) ?? null },
  );
  const s = await prisma.staffingSubmission.create({ data: { tenantId, jobOrderId, candidateId, matchScore: score, note: note?.trim() || null, submittedById: actor.userId } });
  await audit(tenantId, actor, "CREATE", "StaffingSubmission", s.id, `Submitted ${candidateName(c)} to ${jo.number} (match ${score})`);
  return { ok: true, id: s.id, score };
}

const SUBMISSION_FLOW: Record<string, string[]> = {
  SUBMITTED: ["CLIENT_REVIEW", "INTERVIEW", "OFFERED", "REJECTED", "WITHDRAWN"],
  CLIENT_REVIEW: ["INTERVIEW", "OFFERED", "REJECTED", "WITHDRAWN"],
  INTERVIEW: ["OFFERED", "REJECTED", "WITHDRAWN"],
  OFFERED: ["REJECTED", "WITHDRAWN"],
  REJECTED: [], WITHDRAWN: [], PLACED: [],
};

export async function moveSubmission(tenantId: string, id: string, status: "CLIENT_REVIEW" | "INTERVIEW" | "OFFERED" | "REJECTED" | "WITHDRAWN", reason: string | null, actor: StaffingActor): Promise<StaffingResult> {
  const s = await prisma.staffingSubmission.findFirst({ where: { id, tenantId }, include: { candidate: true, jobOrder: true } });
  if (!s) return fail("That submission was not found.");
  if (!SUBMISSION_FLOW[s.status]?.includes(status)) return fail(`A submission that is ${s.status.replace("_", " ").toLowerCase()} cannot move to ${status.replace("_", " ").toLowerCase()}.`);
  if (status === "REJECTED" && !reason?.trim()) return fail("Say why the client rejected the candidate.");
  await prisma.staffingSubmission.update({ where: { id }, data: { status, statusAt: new Date(), rejectReason: status === "REJECTED" ? reason!.trim() : s.rejectReason } });
  await audit(tenantId, actor, "UPDATE", "StaffingSubmission", id, `${candidateName(s.candidate)} on ${s.jobOrder.number}: ${status.replace("_", " ").toLowerCase()}`);
  return { ok: true };
}

// ---- Placements ---------------------------------------------------------------------------

export interface PlacementInput {
  submissionId: string;
  startDate: Date; endDate?: Date | null;
  payRate?: number | null; billRate?: number | null; burdenPct?: number | null; otherCost?: number | null;
  salary?: number | null; feePct?: number | null;
  approverContactId?: string | null; poNumber?: string | null;
  recruiterUserId?: string | null; salesUserId?: string | null;
  commissionPct?: number | null; recruiterSplitPct?: number | null;
}

/** A placement from a submission the client said yes to; it waits for approval. */
export async function createPlacement(tenantId: string, input: PlacementInput, actor: StaffingActor): Promise<StaffingResult<{ id: string; number: string }>> {
  const sub = await prisma.staffingSubmission.findFirst({ where: { id: input.submissionId, tenantId }, include: { jobOrder: true, candidate: true, placement: { select: { id: true } } } });
  if (!sub) return fail("That submission was not found.");
  if (sub.placement) return fail("This submission already has a placement.");
  if (["REJECTED", "WITHDRAWN"].includes(sub.status)) return fail("A rejected or withdrawn submission cannot be placed.");
  const jo = sub.jobOrder;
  if (jo.status === "CLOSED") return fail(`${jo.number} is closed.`);
  const settings = await staffingSettings(tenantId);
  const start = utcDay(input.startDate);
  const end = input.endDate ? utcDay(input.endDate) : null;
  if (end && end < start) return fail("The end date is before the start date.");

  const perm = jo.type === "PERMANENT";
  const payRate = perm ? 0 : input.payRate ?? nOrNull(jo.payRate);
  const billRate = perm ? 0 : input.billRate ?? nOrNull(jo.billRate);
  const salary = perm ? input.salary ?? nOrNull(jo.salary) : null;
  const feePct = perm ? input.feePct ?? nOrNull(jo.feePct) : null;
  if (perm) {
    if (!(salary && salary > 0) || !(feePct && feePct > 0 && feePct <= 100)) return fail("A permanent placement needs the salary and fee %.");
  } else {
    if (payRate == null || billRate == null || payRate <= 0 || billRate <= 0) return fail("Enter the pay and bill rates.");
    if (!end && jo.type === "CONTRACT") return fail("A contract placement needs an end date.");
  }
  if (input.approverContactId) {
    const ok = await prisma.clientContact.findFirst({ where: { id: input.approverContactId, tenantId, clientId: jo.clientId, isActive: true, isTimesheetApprover: true }, select: { id: true } });
    if (!ok) return fail("The timesheet approver must be an active approver at this client.");
  } else if (!perm) return fail("Choose the client contact who approves timesheets.");
  const burdenPct = input.burdenPct ?? n(settings.defaultBurdenPct);
  if (burdenPct < 0 || burdenPct > 100) return fail("Burden is 0–100%.");

  const overlapping = !perm && await prisma.staffingPlacement.findFirst({
    where: {
      tenantId, candidateId: sub.candidateId, status: { in: ["PENDING", "APPROVED", "ACTIVE"] }, type: { not: "PERMANENT" },
      ...(end ? { startDate: { lte: end } } : {}), OR: [{ endDate: null }, { endDate: { gte: start } }],
    },
    select: { number: true },
  });
  if (overlapping) return fail(`${candidateName(sub.candidate)} is already on ${overlapping.number} for those dates.`);

  const created = await prisma.$transaction(async (tx) => {
    const no = await nextNumber(tx, tenantId, "nextPlacementNo");
    const p = await tx.staffingPlacement.create({
      data: {
        tenantId, number: `PL-${String(no).padStart(4, "0")}`, jobOrderId: jo.id, candidateId: sub.candidateId, submissionId: sub.id, clientId: jo.clientId,
        type: jo.type, status: "PENDING", startDate: start, endDate: end, rateUnit: jo.rateUnit,
        payRate: payRate ?? 0, billRate: billRate ?? 0, burdenPct, otherCost: input.otherCost ?? 0,
        otAfterHours: settings.otAfterHours, otPayMultiplier: settings.otPayMultiplier, otBillMultiplier: settings.otBillMultiplier,
        salary, feePct,
        commissionPct: input.commissionPct ?? settings.commissionPct, recruiterSplitPct: input.recruiterSplitPct ?? settings.recruiterSplitPct,
        recruiterUserId: input.recruiterUserId ?? actor.userId, salesUserId: input.salesUserId ?? jo.ownerUserId,
        approverContactId: input.approverContactId || null, poNumber: input.poNumber?.trim() || null,
        tempToken: perm ? null : token(), createdById: actor.userId,
      },
    });
    if (!perm) await tx.staffingPlacementRate.create({ data: { tenantId, placementId: p.id, effectiveFrom: start, payRate: payRate!, billRate: billRate! } });
    await tx.staffingSubmission.update({ where: { id: sub.id }, data: { status: "PLACED", statusAt: new Date() } });
    return p;
  });
  await audit(tenantId, actor, "CREATE", "StaffingPlacement", created.id, `Placed ${candidateName(sub.candidate)} on ${jo.number} as ${created.number}`);
  const approvers = await usersWithPermission(tenantId, STAFFING_PERMS.APPROVE);
  await tell(tenantId, approvers.filter((u) => u !== actor.userId), `Placement to approve: ${created.number}`, `${candidateName(sub.candidate)} for ${jo.title}.`, `/staffing/placements/${created.id}`);
  return { ok: true, id: created.id, number: created.number };
}

export interface PlacementView {
  economics: ReturnType<typeof margin> | null;
  permFee: number | null;
  credentials: CredentialCheck[];
  credentialsClear: boolean;
}

/** The numbers and checks shown on a placement. */
export async function placementView(tenantId: string, placementId: string, today = new Date()): Promise<PlacementView | null> {
  const p = await prisma.staffingPlacement.findFirst({ where: { id: placementId, tenantId }, include: { jobOrder: { select: { requiredCredentials: true } } } });
  if (!p) return null;
  const held = await prisma.candidateCredential.findMany({ where: { tenantId, candidateId: p.candidateId } });
  const asOf = utcDay(today) > p.startDate ? utcDay(today) : p.startDate;
  const credentials = checkCredentials(p.jobOrder.requiredCredentials, held.map((h) => ({ name: h.name, expiresOn: h.expiresOn, verified: !!h.verifiedAt })), asOf, p.endDate);
  const perm = p.type === "PERMANENT";
  return {
    economics: perm ? null : margin({ payRate: n(p.payRate), billRate: n(p.billRate), burdenPct: n(p.burdenPct), otherCost: n(p.otherCost) }),
    permFee: perm ? permFee(n(p.salary), n(p.feePct)) : null,
    credentials, credentialsClear: credentialsClear(credentials),
  };
}

/**
 * Approve a placement. A temp or contractor must hold every required
 * credential (verified, unexpired); a margin under the firm's floor needs
 * the approver to accept it explicitly; nobody approves their own placement.
 */
export async function approvePlacement(tenantId: string, id: string, opts: { acceptLowMargin: boolean }, actor: StaffingActor, today = new Date()): Promise<StaffingResult> {
  const p = await prisma.staffingPlacement.findFirst({ where: { id, tenantId }, include: { jobOrder: true, candidate: true } });
  if (!p) return fail("That placement was not found.");
  if (p.status !== "PENDING") return fail(`${p.number} is not waiting for approval.`);
  if (actor.userId && actor.userId === p.createdById) return fail("Someone else must approve a placement you created.");
  const view = (await placementView(tenantId, id, today))!;
  if (p.type !== "PERMANENT" && !view.credentialsClear) {
    const blocking = view.credentials.filter((c) => !["OK", "EXPIRING"].includes(c.state)).map((c) => `${c.name} (${c.state.toLowerCase()})`);
    return fail(`Credentials outstanding: ${blocking.join(", ")}.`);
  }
  const settings = await staffingSettings(tenantId);
  const low = view.economics && view.economics.marginPct !== null && view.economics.marginPct < n(settings.minMarginPct);
  if (low && !opts.acceptLowMargin) return fail(`Gross margin is ${view.economics!.marginPct}%, under the ${n(settings.minMarginPct)}% floor. Tick "accept low margin" to approve anyway.`);
  const status = utcDay(today) >= p.startDate ? "ACTIVE" : "APPROVED";
  await prisma.$transaction(async (tx) => {
    await tx.staffingPlacement.update({ where: { id }, data: { status, approvedAt: new Date(), approvedById: actor.userId, lowMarginAccepted: !!low } });
    const placed = await tx.staffingPlacement.count({ where: { jobOrderId: p.jobOrderId, status: { in: ["APPROVED", "ACTIVE", "ENDED"] } } });
    if (placed >= p.jobOrder.openings && p.jobOrder.status === "OPEN") await tx.staffingJobOrder.update({ where: { id: p.jobOrderId }, data: { status: "FILLED" } });
    await audit(tenantId, actor, "APPROVE", "StaffingPlacement", id, `Approved ${p.number}${low ? " (low margin accepted)" : ""}`, tx);
  });
  await tell(tenantId, [p.recruiterUserId, p.createdById], `${p.number} approved`, `${candidateName(p.candidate)} starts ${p.startDate.toISOString().slice(0, 10)}.`, `/staffing/placements/${id}`);
  return { ok: true };
}

export async function rejectPlacement(tenantId: string, id: string, reason: string, actor: StaffingActor): Promise<StaffingResult> {
  const p = await prisma.staffingPlacement.findFirst({ where: { id, tenantId } });
  if (!p) return fail("That placement was not found.");
  if (p.status !== "PENDING") return fail(`${p.number} is not waiting for approval.`);
  if (!reason.trim()) return fail("Give a reason.");
  await prisma.$transaction(async (tx) => {
    await tx.staffingPlacement.update({ where: { id }, data: { status: "CANCELLED", endReason: reason.trim(), endedAt: new Date(), tempToken: null } });
    if (p.submissionId) await tx.staffingSubmission.update({ where: { id: p.submissionId }, data: { status: "OFFERED", statusAt: new Date() } });
    await audit(tenantId, actor, "REJECT", "StaffingPlacement", id, `Rejected ${p.number}: ${reason.trim()}`, tx);
  });
  await tell(tenantId, [p.createdById], `${p.number} was not approved`, reason.trim(), `/staffing/placements/${id}`);
  return { ok: true };
}

export async function endPlacement(tenantId: string, id: string, endDate: Date, reason: string, actor: StaffingActor, today = new Date()): Promise<StaffingResult> {
  const p = await prisma.staffingPlacement.findFirst({ where: { id, tenantId } });
  if (!p) return fail("That placement was not found.");
  if (!["APPROVED", "ACTIVE"].includes(p.status)) return fail(`${p.number} is not running.`);
  const end = utcDay(endDate);
  if (end < p.startDate) return fail("The end date is before the start date.");
  if (!reason.trim()) return fail("Give a reason.");
  const later = await prisma.staffingTimesheet.findFirst({ where: { placementId: id, weekStart: { gt: end }, status: { in: ["SUBMITTED", "APPROVED", "INVOICED"] } }, select: { weekStart: true } });
  if (later) return fail(`Time is already submitted for the week of ${later.weekStart.toISOString().slice(0, 10)}, after that date.`);
  const ended = end < utcDay(today);
  await prisma.staffingPlacement.update({ where: { id }, data: { endDate: end, endReason: reason.trim(), ...(ended ? { status: "ENDED", endedAt: new Date(), tempToken: null } : {}) } });
  await audit(tenantId, actor, "UPDATE", "StaffingPlacement", id, `${p.number} ends ${end.toISOString().slice(0, 10)}: ${reason.trim()}`);
  return { ok: true };
}

// ---- Rate and end-date change requests ----------------------------------------------------

export interface ChangeInput { effectiveFrom: Date; newPayRate?: number | null; newBillRate?: number | null; newEndDate?: Date | null; reason: string }

/** The last day already priced into submitted, approved or invoiced time (rates before it are locked). */
async function lockedThrough(placementId: string): Promise<Date | null> {
  const last = await prisma.staffingTimesheet.findFirst({ where: { placementId, status: { in: ["SUBMITTED", "APPROVED", "INVOICED"] } }, orderBy: { weekStart: "desc" }, select: { weekStart: true } });
  return last ? new Date(last.weekStart.getTime() + 6 * DAY) : null;
}

export async function requestPlacementChange(tenantId: string, placementId: string, input: ChangeInput, actor: StaffingActor): Promise<StaffingResult<{ id: string }>> {
  const p = await prisma.staffingPlacement.findFirst({ where: { id: placementId, tenantId } });
  if (!p) return fail("That placement was not found.");
  if (!["APPROVED", "ACTIVE"].includes(p.status)) return fail("Only an approved or active placement can be changed.");
  if (p.type === "PERMANENT") return fail("A permanent placement has no rates to change.");
  if (input.newPayRate == null && input.newBillRate == null && !input.newEndDate) return fail("Change at least one of pay rate, bill rate or end date.");
  if ((input.newPayRate != null && input.newPayRate <= 0) || (input.newBillRate != null && input.newBillRate <= 0)) return fail("Rates must be above zero.");
  if (!input.reason.trim()) return fail("Give a reason for the change.");
  const eff = utcDay(input.effectiveFrom);
  if (eff < p.startDate) return fail("The change cannot take effect before the placement starts.");
  if (p.endDate && eff > p.endDate && !input.newEndDate) return fail("The change takes effect after the placement ends.");
  if (input.newEndDate && utcDay(input.newEndDate) < p.startDate) return fail("The new end date is before the start date.");
  const locked = await lockedThrough(p.id);
  if (locked && eff <= locked && (input.newPayRate != null || input.newBillRate != null)) return fail(`Time up to ${locked.toISOString().slice(0, 10)} is already submitted; a rate change must start after it.`);
  if (await prisma.staffingChangeRequest.findFirst({ where: { placementId, status: "PENDING" }, select: { id: true } })) return fail("There is already a change waiting for approval on this placement.");
  const c = await prisma.staffingChangeRequest.create({
    data: { tenantId, placementId, effectiveFrom: eff, newPayRate: input.newPayRate ?? null, newBillRate: input.newBillRate ?? null, newEndDate: input.newEndDate ? utcDay(input.newEndDate) : null, reason: input.reason.trim(), requestedById: actor.userId },
  });
  await audit(tenantId, actor, "CREATE", "StaffingChangeRequest", c.id, `Requested a change to ${p.number} from ${eff.toISOString().slice(0, 10)}`);
  const approvers = await usersWithPermission(tenantId, STAFFING_PERMS.APPROVE);
  await tell(tenantId, approvers.filter((u) => u !== actor.userId), `Rate change to approve on ${p.number}`, input.reason.trim(), `/staffing/placements/${p.id}`);
  return { ok: true, id: c.id };
}

/** Re-price the time that is not yet submitted from a date on, at the rates now in force. */
async function repriceOpenTimesheets(tx: Tx, placementId: string, from: Date) {
  const p = await tx.staffingPlacement.findUniqueOrThrow({ where: { id: placementId }, include: { rates: true } });
  const sheets = await tx.staffingTimesheet.findMany({ where: { placementId, status: { in: ["DRAFT", "REJECTED"] }, weekStart: { gte: staffWeekStart(from) } } });
  for (const t of sheets) {
    const rate = staffRateOn(p.rates, t.weekStart) ?? staffRateOn(p.rates, p.startDate)!;
    const totals = timesheetTotals(t.days.map(Number), { payRate: n(rate.payRate), billRate: n(rate.billRate), burdenPct: n(p.burdenPct), otherCost: n(p.otherCost) }, p.rateUnit, { otAfter: n(p.otAfterHours), otPayMultiplier: n(p.otPayMultiplier), otBillMultiplier: n(p.otBillMultiplier) });
    await tx.staffingTimesheet.update({ where: { id: t.id }, data: sheetMoney(totals, n(rate.payRate), n(rate.billRate)) });
  }
}

export async function decideChange(tenantId: string, id: string, approve: boolean, note: string | null, actor: StaffingActor, today = new Date()): Promise<StaffingResult> {
  const c = await prisma.staffingChangeRequest.findFirst({ where: { id, tenantId }, include: { placement: { include: { rates: true } } } });
  if (!c) return fail("That change request was not found.");
  if (c.status !== "PENDING") return fail("That change has already been decided.");
  if (actor.userId && actor.userId === c.requestedById) return fail("Someone else must decide a change you requested.");
  if (!approve && !note?.trim()) return fail("Say why the change is rejected.");
  const p = c.placement;
  await prisma.$transaction(async (tx) => {
    await tx.staffingChangeRequest.update({ where: { id }, data: { status: approve ? "APPROVED" : "REJECTED", decidedById: actor.userId, decidedAt: new Date(), decisionNote: note?.trim() || null } });
    if (approve) {
      if (c.newPayRate != null || c.newBillRate != null) {
        const base = staffRateOn(p.rates, c.effectiveFrom) ?? { payRate: p.payRate, billRate: p.billRate };
        const pay = c.newPayRate ?? base.payRate, bill = c.newBillRate ?? base.billRate;
        await tx.staffingPlacementRate.upsert({
          where: { placementId_effectiveFrom: { placementId: p.id, effectiveFrom: c.effectiveFrom } },
          create: { tenantId, placementId: p.id, effectiveFrom: c.effectiveFrom, payRate: pay, billRate: bill, changeRequestId: c.id },
          update: { payRate: pay, billRate: bill, changeRequestId: c.id },
        });
      }
      const rates = await tx.staffingPlacementRate.findMany({ where: { placementId: p.id } });
      const current = staffRateOn(rates, utcDay(today)) ?? staffRateOn(rates, p.startDate);
      await tx.staffingPlacement.update({
        where: { id: p.id },
        data: { ...(current ? { payRate: current.payRate, billRate: current.billRate } : {}), ...(c.newEndDate ? { endDate: c.newEndDate, redeployAlertAt: null } : {}) },
      });
      await repriceOpenTimesheets(tx, p.id, c.effectiveFrom);
    }
    await audit(tenantId, actor, approve ? "APPROVE" : "REJECT", "StaffingChangeRequest", id, `${approve ? "Approved" : "Rejected"} the change to ${p.number}`, tx);
  });
  await tell(tenantId, [c.requestedById], `Change to ${p.number} ${approve ? "approved" : "rejected"}`, note?.trim() || "", `/staffing/placements/${p.id}`);
  return { ok: true };
}

// ---- Credentials ------------------------------------------------------------------------------

export interface CredentialInput { candidateId: string; name: string; number?: string | null; issuedOn?: Date | null; expiresOn?: Date | null; fileUrl?: string | null }

export async function addCredential(tenantId: string, input: CredentialInput, actor: StaffingActor): Promise<StaffingResult<{ id: string }>> {
  const c = await prisma.candidate.findFirst({ where: { id: input.candidateId, tenantId }, select: { id: true, firstName: true, lastName: true } });
  if (!c) return fail("That candidate was not found.");
  if (!input.name.trim()) return fail("Name the credential.");
  if (input.issuedOn && input.expiresOn && input.expiresOn < input.issuedOn) return fail("It expires before it was issued.");
  const cr = await prisma.candidateCredential.create({
    data: { tenantId, candidateId: c.id, name: input.name.trim(), number: input.number?.trim() || null, issuedOn: input.issuedOn ?? null, expiresOn: input.expiresOn ? utcDay(input.expiresOn) : null, fileUrl: input.fileUrl || null },
  });
  await audit(tenantId, actor, "CREATE", "CandidateCredential", cr.id, `Added ${cr.name} for ${candidateName(c)}`);
  return { ok: true, id: cr.id };
}

export async function verifyCredential(tenantId: string, id: string, actor: StaffingActor): Promise<StaffingResult> {
  const cr = await prisma.candidateCredential.findFirst({ where: { id, tenantId } });
  if (!cr) return fail("That credential was not found.");
  await prisma.candidateCredential.update({ where: { id }, data: { verifiedAt: new Date(), verifiedById: actor.userId } });
  await audit(tenantId, actor, "APPROVE", "CandidateCredential", id, `Verified ${cr.name}`);
  return { ok: true };
}

export async function removeCredential(tenantId: string, id: string, actor: StaffingActor): Promise<StaffingResult> {
  const cr = await prisma.candidateCredential.findFirst({ where: { id, tenantId } });
  if (!cr) return fail("That credential was not found.");
  await prisma.candidateCredential.delete({ where: { id } });
  await audit(tenantId, actor, "DELETE", "CandidateCredential", id, `Removed ${cr.name}`);
  return { ok: true };
}

// ---- Timesheets -------------------------------------------------------------------------------

function sheetMoney(t: ReturnType<typeof timesheetTotals>, payRate: number, billRate: number) {
  return {
    units: t.units, regularUnits: t.regular, overtimeUnits: t.overtime, payRate, billRate,
    payAmount: t.pay, billAmount: t.bill, costAmount: t.cost, spread: t.spread,
  };
}

export type TimesheetVia = "DESK" | "TEMP";

/**
 * Save a week's time (draft). Only for an approved or active placement,
 * inside its dates (days outside them must be zero), and only while the
 * week is a draft or was sent back. Priced at the rate in force that week.
 */
export async function saveStaffTimesheet(tenantId: string, placementId: string, week: Date, days: number[], note: string | null, actor: StaffingActor): Promise<StaffingResult<{ id: string }>> {
  const p = await prisma.staffingPlacement.findFirst({ where: { id: placementId, tenantId }, include: { rates: true } });
  if (!p) return fail("That placement was not found.");
  if (p.type === "PERMANENT") return fail("Permanent placements do not keep timesheets.");
  if (!["APPROVED", "ACTIVE", "ENDED"].includes(p.status)) return fail("Time can be entered once the placement is approved.");
  const ws = staffWeekStart(week);
  const problem = validateDays(days, p.rateUnit);
  if (problem) return fail(problem);
  for (let i = 0; i < 7; i++) {
    const day = new Date(ws.getTime() + i * DAY);
    if (days[i] > 0 && (day < p.startDate || (p.endDate && day > p.endDate))) return fail(`${day.toISOString().slice(0, 10)} is outside the placement's dates.`);
  }
  if (days.every((d) => d === 0)) return fail("Enter some time for the week.");
  const existing = await prisma.staffingTimesheet.findUnique({ where: { placementId_weekStart: { placementId, weekStart: ws } } });
  if (existing && !["DRAFT", "REJECTED"].includes(existing.status)) return fail("That week is already submitted.");
  const rate = staffRateOn(p.rates, ws) ?? staffRateOn(p.rates, p.startDate);
  if (!rate) return fail("The placement has no rates.");
  const totals = timesheetTotals(days, { payRate: n(rate.payRate), billRate: n(rate.billRate), burdenPct: n(p.burdenPct), otherCost: n(p.otherCost) }, p.rateUnit, { otAfter: n(p.otAfterHours), otPayMultiplier: n(p.otPayMultiplier), otBillMultiplier: n(p.otBillMultiplier) });
  const data = { days, note: note?.trim() || null, status: "DRAFT" as const, rejectReason: null, ...sheetMoney(totals, n(rate.payRate), n(rate.billRate)) };
  const t = existing
    ? await prisma.staffingTimesheet.update({ where: { id: existing.id }, data })
    : await prisma.staffingTimesheet.create({ data: { tenantId, placementId, weekStart: ws, ...data } });
  await audit(tenantId, actor, existing ? "UPDATE" : "CREATE", "StaffingTimesheet", t.id, `${p.number}: ${totals.units} ${p.rateUnit === "DAY" ? "days" : "hours"} for the week of ${ws.toISOString().slice(0, 10)}`);
  return { ok: true, id: t.id };
}

/**
 * Submit a week to the client: a one-time approval link goes to the
 * placement's approver by email, valid for the configured days.
 */
export async function submitTimesheet(tenantId: string, id: string, actor: StaffingActor, approvalLink: (token: string) => string): Promise<StaffingResult<{ link: string }>> {
  const t = await prisma.staffingTimesheet.findFirst({ where: { id, tenantId }, include: { placement: { include: { approverContact: true, candidate: true, client: true } } } });
  if (!t) return fail("That timesheet was not found.");
  if (!["DRAFT", "REJECTED"].includes(t.status)) return fail("That week is already submitted.");
  const approver = t.placement.approverContact;
  if (!approver?.email || !approver.isActive) return fail("The placement has no active timesheet approver with an email address.");
  const settings = await staffingSettings(tenantId);
  const tok = token();
  const link = approvalLink(tok);
  const week = t.weekStart.toISOString().slice(0, 10);
  await prisma.$transaction(async (tx) => {
    await tx.staffingTimesheet.update({ where: { id }, data: { status: "SUBMITTED", submittedAt: new Date(), approvalToken: tok, tokenExpiresAt: new Date(Date.now() + settings.approvalLinkDays * DAY), rejectReason: null } });
    await tx.emailOutbox.create({
      data: {
        tenantId, toAddress: approver.email!, subject: `Timesheet to approve: ${candidateName(t.placement.candidate)}, week of ${week}`,
        textBody: `Hello ${approver.name},\n\n${candidateName(t.placement.candidate)} has submitted ${n(t.units)} ${t.placement.rateUnit === "DAY" ? "days" : "hours"} for the week of ${week} on ${t.placement.number}.\n\nReview and approve or reject (no login needed):\n${link}\n\nThis link works once and expires in ${settings.approvalLinkDays} days.`,
        relatedType: "StaffingTimesheet", relatedId: id,
      },
    });
    await audit(tenantId, actor, "UPDATE", "StaffingTimesheet", id, `Sent ${t.placement.number} week of ${week} to ${approver.name} for approval`, tx);
  });
  return { ok: true, link };
}

/** What the client approver sees on the link (null if the link is unknown, used or expired). */
export async function timesheetForApproval(tok: string) {
  if (!tok || tok.length < 20) return null;
  const t = await prisma.staffingTimesheet.findUnique({
    where: { approvalToken: tok },
    include: { placement: { include: { candidate: { select: { firstName: true, lastName: true } }, client: { select: { name: true } }, approverContact: { select: { name: true } }, jobOrder: { select: { title: true } } } }, tenant: { select: { name: true } } },
  });
  if (!t || t.status !== "SUBMITTED" || !t.tokenExpiresAt || t.tokenExpiresAt < new Date()) return null;
  return {
    company: t.tenant.name, client: t.placement.client.name, approver: t.placement.approverContact?.name ?? null,
    temp: candidateName(t.placement.candidate), role: t.placement.jobOrder.title, placement: t.placement.number,
    weekStart: t.weekStart, days: t.days.map(Number), unit: t.placement.rateUnit, units: n(t.units), regular: n(t.regularUnits), overtime: n(t.overtimeUnits),
    billRate: n(t.billRate), billAmount: n(t.billAmount), note: t.note,
  };
}

/** The client approves or rejects from the link; the link then stops working. */
export async function decideTimesheetByLink(tok: string, approve: boolean, input: { name: string; reason?: string | null }): Promise<StaffingResult> {
  const t = await prisma.staffingTimesheet.findUnique({ where: { approvalToken: tok }, include: { placement: { select: { id: true, number: true, approverContactId: true, recruiterUserId: true, createdById: true } } } });
  if (!t || t.status !== "SUBMITTED" || !t.tokenExpiresAt || t.tokenExpiresAt < new Date()) return fail("This link has expired or was already used.");
  if (!input.name.trim()) return fail("Type your name to sign the decision.");
  if (!approve && !input.reason?.trim()) return fail("Say what needs correcting.");
  await prisma.$transaction(async (tx) => {
    await tx.staffingTimesheet.update({
      where: { id: t.id },
      data: approve
        ? { status: "APPROVED", approvedAt: new Date(), approvedByContactId: t.placement.approverContactId, approvedByName: input.name.trim(), approvalToken: null, tokenExpiresAt: null }
        : { status: "REJECTED", rejectReason: input.reason!.trim(), approvedByName: input.name.trim(), approvalToken: null, tokenExpiresAt: null },
    });
    await audit(t.tenantId, { userId: null, label: `Client: ${input.name.trim()}` }, approve ? "APPROVE" : "REJECT", "StaffingTimesheet", t.id, `${approve ? "Approved" : "Rejected"} ${t.placement.number} week of ${t.weekStart.toISOString().slice(0, 10)} by link`, tx);
  });
  await tell(t.tenantId, [t.placement.recruiterUserId, t.placement.createdById], `Timesheet ${approve ? "approved" : "rejected"} by the client`, `${t.placement.number}, week of ${t.weekStart.toISOString().slice(0, 10)}${approve ? "" : `: ${input.reason!.trim()}`}`, `/staffing/placements/${t.placement.id}`);
  return { ok: true };
}

/** The desk records a client's approval given another way (phone, signed paper), with a note. */
export async function approveTimesheetOnBehalf(tenantId: string, id: string, note: string, actor: StaffingActor): Promise<StaffingResult> {
  const t = await prisma.staffingTimesheet.findFirst({ where: { id, tenantId }, include: { placement: true } });
  if (!t) return fail("That timesheet was not found.");
  if (t.status !== "SUBMITTED") return fail("Only a submitted week can be approved.");
  if (!note.trim()) return fail("Note how the client approved (e.g. signed sheet received).");
  await prisma.staffingTimesheet.update({ where: { id }, data: { status: "APPROVED", approvedAt: new Date(), approvedByContactId: t.placement.approverContactId, approvedByName: `On behalf: ${note.trim()}`, approvalToken: null, tokenExpiresAt: null } });
  await audit(tenantId, actor, "APPROVE", "StaffingTimesheet", id, `Approved ${t.placement.number} week of ${t.weekStart.toISOString().slice(0, 10)} on the client's behalf: ${note.trim()}`);
  return { ok: true };
}

/** The placement for a temp's own link (no login): they enter and submit their weeks. */
export async function placementForTemp(tok: string) {
  if (!tok || tok.length < 20) return null;
  const p = await prisma.staffingPlacement.findUnique({
    where: { tempToken: tok },
    include: { candidate: { select: { firstName: true, lastName: true } }, client: { select: { name: true } }, jobOrder: { select: { title: true } }, tenant: { select: { name: true } }, timesheets: { orderBy: { weekStart: "desc" }, take: 12 } },
  });
  if (!p || !["APPROVED", "ACTIVE"].includes(p.status)) return null;
  return p;
}

// ---- Invoices -------------------------------------------------------------------------------

export interface InvoicePreviewLine { description: string; quantity: number; rate: number; amount: number; timesheetId?: string; placementId?: string }

/** What would be billed to a client for a period: approved, un-invoiced weeks and permanent fees. */
export async function invoicePreview(tenantId: string, clientId: string, from: Date, to: Date, poNumber: string | null): Promise<{ lines: InvoicePreviewLine[]; subtotal: number; tax: number; total: number; taxPct: number }> {
  const settings = await staffingSettings(tenantId);
  const sheets = await prisma.staffingTimesheet.findMany({
    where: {
      tenantId, status: "APPROVED", invoiceId: null, weekStart: { gte: staffWeekStart(from), lte: to },
      placement: { clientId, ...(poNumber ? { poNumber } : {}) },
    },
    include: { placement: { include: { candidate: { select: { firstName: true, lastName: true } } } } },
    orderBy: [{ weekStart: "asc" }],
  });
  // Regular and overtime on separate lines, so quantity × rate is each line's amount
  // and the two always add up to the week's approved billing.
  const lines: InvoicePreviewLine[] = sheets.flatMap((t) => {
    const who = `${t.placement.number} ${candidateName(t.placement.candidate)} — week of ${t.weekStart.toISOString().slice(0, 10)}`;
    const unit = t.placement.rateUnit === "DAY" ? "days" : "hours";
    const reg = round2(n(t.regularUnits) * n(t.billRate));
    const out: InvoicePreviewLine[] = [{ description: `${who}, ${n(t.regularUnits)} ${unit}`, quantity: n(t.regularUnits), rate: n(t.billRate), amount: reg, timesheetId: t.id }];
    if (n(t.overtimeUnits) > 0) {
      const ot = round2(n(t.billAmount) - reg);
      out.push({ description: `${who}, ${n(t.overtimeUnits)} overtime ${unit}`, quantity: n(t.overtimeUnits), rate: round2(ot / n(t.overtimeUnits)), amount: ot, timesheetId: t.id });
    }
    return out;
  });
  const perms = await prisma.staffingPlacement.findMany({
    where: { tenantId, clientId, type: "PERMANENT", status: { in: ["APPROVED", "ACTIVE", "ENDED"] }, startDate: { gte: utcDay(from), lte: to }, ...(poNumber ? { poNumber } : {}) },
    include: { candidate: { select: { firstName: true, lastName: true } } },
  });
  const billed = new Set((await prisma.staffingInvoiceLine.findMany({ where: { placementId: { in: perms.map((p) => p.id) }, invoice: { status: { not: "VOID" } } }, select: { placementId: true } })).map((l) => l.placementId));
  for (const p of perms) {
    if (billed.has(p.id)) continue;
    const fee = permFee(n(p.salary), n(p.feePct));
    lines.push({ description: `${p.number} ${candidateName(p.candidate)} — permanent placement fee (${n(p.feePct)}% of ₹${n(p.salary).toLocaleString("en-IN")})`, quantity: 1, rate: fee, amount: fee, placementId: p.id });
  }
  const taxPct = n(settings.invoiceTaxPct);
  return { lines, taxPct, ...invoiceTotals(lines, taxPct) };
}

export async function createInvoice(tenantId: string, clientId: string, from: Date, to: Date, poNumber: string | null, actor: StaffingActor): Promise<StaffingResult<{ id: string; number: string; total: number }>> {
  if (to < from) return fail("The period ends before it starts.");
  const client = await prisma.client.findFirst({ where: { id: clientId, tenantId }, select: { id: true, name: true } });
  if (!client) return fail("That client was not found.");
  const preview = await invoicePreview(tenantId, clientId, from, to, poNumber);
  if (!preview.lines.length) return fail("Nothing approved is waiting to be invoiced for that period.");
  const settings = await staffingSettings(tenantId);
  const inv = await prisma.$transaction(async (tx) => {
    // Lock the weeks first: a week invoiced concurrently drops out and the call fails cleanly.
    const ids = [...new Set(preview.lines.map((l) => l.timesheetId).filter((x): x is string => !!x))];
    const claimed = ids.length ? await tx.staffingTimesheet.updateMany({ where: { id: { in: ids }, status: "APPROVED", invoiceId: null }, data: { status: "INVOICED" } }) : { count: 0 };
    if (claimed.count !== ids.length) throw new Error("STAFFING_INVOICE_RACE");
    const no = await nextNumber(tx, tenantId, "nextInvoiceNo");
    const created = await tx.staffingInvoice.create({
      data: {
        tenantId, number: invoiceNumber(settings.invoicePrefix, no), clientId, poNumber: poNumber || null, periodFrom: utcDay(from), periodTo: utcDay(to),
        subtotal: preview.subtotal, taxPct: preview.taxPct, taxAmount: preview.tax, total: preview.total, createdById: actor.userId,
        lines: { create: preview.lines.map((l) => ({ description: l.description, quantity: l.quantity, rate: l.rate, amount: l.amount, timesheetId: l.timesheetId ?? null, placementId: l.placementId ?? null })) },
      },
    });
    if (ids.length) await tx.staffingTimesheet.updateMany({ where: { id: { in: ids } }, data: { invoiceId: created.id } });
    await audit(tenantId, actor, "CREATE", "StaffingInvoice", created.id, `Invoiced ${client.name} ${created.number}: ₹${preview.total.toLocaleString("en-IN")}`, tx);
    return created;
  }).catch((e: Error) => (e.message === "STAFFING_INVOICE_RACE" ? null : Promise.reject(e)));
  if (!inv) return fail("Some of those weeks were invoiced a moment ago; refresh and try again.");
  return { ok: true, id: inv.id, number: inv.number, total: n(inv.total) };
}

export async function markInvoicePaid(tenantId: string, id: string, actor: StaffingActor): Promise<StaffingResult> {
  const inv = await prisma.staffingInvoice.findFirst({ where: { id, tenantId } });
  if (!inv) return fail("That invoice was not found.");
  if (inv.status !== "ISSUED") return fail(`${inv.number} is ${inv.status.toLowerCase()}.`);
  await prisma.staffingInvoice.update({ where: { id }, data: { status: "PAID", paidAt: new Date() } });
  await audit(tenantId, actor, "UPDATE", "StaffingInvoice", id, `${inv.number} paid`);
  return { ok: true };
}

/** Void an unpaid invoice: its weeks go back to approved so they can be billed again. */
export async function voidInvoice(tenantId: string, id: string, actor: StaffingActor): Promise<StaffingResult> {
  const inv = await prisma.staffingInvoice.findFirst({ where: { id, tenantId } });
  if (!inv) return fail("That invoice was not found.");
  if (inv.status !== "ISSUED") return fail("Only an unpaid invoice can be voided.");
  await prisma.$transaction(async (tx) => {
    await tx.staffingTimesheet.updateMany({ where: { invoiceId: id }, data: { status: "APPROVED", invoiceId: null } });
    await tx.staffingInvoice.update({ where: { id }, data: { status: "VOID", voidedAt: new Date() } });
    await audit(tenantId, actor, "DELETE", "StaffingInvoice", id, `Voided ${inv.number}`, tx);
  });
  return { ok: true };
}

// ---- Daily job: starts, endings, redeployment ---------------------------------------------

/**
 * Run daily: approved placements whose start has come become active; those
 * past their end become ended (and the temp is free from the next day);
 * assignments inside the redeployment window alert their recruiter and
 * account manager once, so the temp can be lined up for the next job.
 */
export async function runStaffingDaily(tenantId: string, today = new Date(), only?: { placementIds: string[] }): Promise<{ started: number; ended: number; alerted: number }> {
  const day = utcDay(today);
  const settings = await staffingSettings(tenantId);
  // `only` limits a run to some placements (tests use it to leave everything else alone).
  const scope = { tenantId, ...(only ? { id: { in: only.placementIds } } : {}) };
  const started = await prisma.staffingPlacement.updateMany({ where: { ...scope, status: "APPROVED", startDate: { lte: day } }, data: { status: "ACTIVE" } });
  const ended = await prisma.staffingPlacement.updateMany({ where: { ...scope, status: { in: ["APPROVED", "ACTIVE"] }, endDate: { lt: day } }, data: { status: "ENDED", endedAt: new Date(), tempToken: null } });
  const soon = await prisma.staffingPlacement.findMany({
    where: { ...scope, status: { in: ["APPROVED", "ACTIVE"] }, redeployAlertAt: null, endDate: { gte: day, lte: new Date(day.getTime() + settings.redeployWindowDays * DAY) } },
    include: { candidate: { select: { firstName: true, lastName: true } }, client: { select: { name: true } } },
  });
  for (const p of soon) {
    if (!endingSoon(p.endDate, day, settings.redeployWindowDays)) continue;
    await tell(tenantId, [p.recruiterUserId, p.salesUserId], `Assignment ending: ${candidateName(p.candidate)}`, `${p.number} at ${p.client.name} ends ${p.endDate!.toISOString().slice(0, 10)}. Line up their next job.`, `/staffing/redeployment`, true);
    await prisma.staffingPlacement.update({ where: { id: p.id }, data: { redeployAlertAt: new Date() } });
  }
  return { started: started.count, ended: ended.count, alerted: soon.length };
}

/** Assignments ending inside the window, soonest first, with who could take each temp next. */
export async function endingSoonList(tenantId: string, today = new Date()) {
  const day = utcDay(today);
  const settings = await staffingSettings(tenantId);
  return prisma.staffingPlacement.findMany({
    where: { tenantId, status: { in: ["APPROVED", "ACTIVE"] }, endDate: { gte: day, lte: new Date(day.getTime() + settings.redeployWindowDays * DAY) } },
    include: { candidate: { select: { id: true, firstName: true, lastName: true, skills: true } }, client: { select: { name: true } }, jobOrder: { select: { title: true } } },
    orderBy: { endDate: "asc" },
  });
}

// ---- Metrics ----------------------------------------------------------------------------------

export interface StaffingMetrics {
  openJobOrders: number; openOpenings: number; activePlacements: number; pendingApprovals: number; pendingChanges: number; timesheetsAwaitingClient: number;
  billed: number; pay: number; spread: number; marginPct: number | null; permFees: number;
  fillRate: number | null; submissionsToPlacement: number | null; redeploymentRate: number | null;
  commissions: Array<{ userId: string; recruiter: number; sales: number }>;
}

/** The desk's numbers for a period (time by week start, placements by start date). */
export async function staffingMetrics(tenantId: string, from: Date, to: Date): Promise<StaffingMetrics> {
  const [openJobs, active, pending, changes, awaiting, sheets, perms, orders, subs, ended] = await Promise.all([
    prisma.staffingJobOrder.findMany({ where: { tenantId, status: "OPEN" }, select: { openings: true, _count: { select: { placements: { where: { status: { in: ["APPROVED", "ACTIVE"] } } } } } } }),
    prisma.staffingPlacement.count({ where: { tenantId, status: "ACTIVE" } }),
    prisma.staffingPlacement.count({ where: { tenantId, status: "PENDING" } }),
    prisma.staffingChangeRequest.count({ where: { tenantId, status: "PENDING" } }),
    prisma.staffingTimesheet.count({ where: { tenantId, status: "SUBMITTED" } }),
    prisma.staffingTimesheet.findMany({ where: { tenantId, status: { in: ["APPROVED", "INVOICED"] }, weekStart: { gte: from, lte: to } }, select: { billAmount: true, payAmount: true, spread: true, placement: { select: { commissionPct: true, recruiterSplitPct: true, recruiterUserId: true, salesUserId: true } } } }),
    prisma.staffingPlacement.findMany({ where: { tenantId, type: "PERMANENT", status: { in: ["APPROVED", "ACTIVE", "ENDED"] }, startDate: { gte: from, lte: to } }, select: { salary: true, feePct: true, commissionPct: true, recruiterSplitPct: true, recruiterUserId: true, salesUserId: true } }),
    prisma.staffingJobOrder.findMany({ where: { tenantId, createdAt: { gte: from, lte: to } }, select: { openings: true, _count: { select: { placements: { where: { status: { in: ["APPROVED", "ACTIVE", "ENDED"] } } } } } } }),
    prisma.staffingSubmission.findMany({ where: { tenantId, submittedAt: { gte: from, lte: to } }, select: { status: true } }),
    prisma.staffingPlacement.findMany({ where: { tenantId, status: "ENDED", endDate: { gte: from, lte: to } }, select: { candidateId: true, endDate: true } }),
  ]);
  const starts = ended.length
    ? await prisma.staffingPlacement.findMany({ where: { tenantId, candidateId: { in: ended.map((e) => e.candidateId) }, status: { in: ["APPROVED", "ACTIVE", "ENDED"] } }, select: { candidateId: true, startDate: true } })
    : [];
  const billed = sheets.reduce((a, s) => a + n(s.billAmount), 0);
  const pay = sheets.reduce((a, s) => a + n(s.payAmount), 0);
  const spread = sheets.reduce((a, s) => a + n(s.spread), 0);
  const fees = perms.map((p) => ({ fee: permFee(n(p.salary), n(p.feePct)), p }));
  const permFees = fees.reduce((a, f) => a + f.fee, 0);
  const comm = new Map<string, { recruiter: number; sales: number }>();
  const add = (u: string | null, k: "recruiter" | "sales", v: number) => { if (!u) return; const c = comm.get(u) ?? { recruiter: 0, sales: 0 }; c[k] += v; comm.set(u, c); };
  for (const s of sheets) {
    const c = commission(n(s.spread), n(s.placement.commissionPct), n(s.placement.recruiterSplitPct));
    add(s.placement.recruiterUserId, "recruiter", c.recruiter); add(s.placement.salesUserId, "sales", c.sales);
  }
  for (const { fee, p } of fees) {
    const c = commission(fee, n(p.commissionPct), n(p.recruiterSplitPct));
    add(p.recruiterUserId, "recruiter", c.recruiter); add(p.salesUserId, "sales", c.sales);
  }
  const placedSubs = subs.filter((s) => s.status === "PLACED").length;
  return {
    openJobOrders: openJobs.length,
    openOpenings: openJobs.reduce((a, j) => a + Math.max(0, j.openings - j._count.placements), 0),
    activePlacements: active, pendingApprovals: pending, pendingChanges: changes, timesheetsAwaitingClient: awaiting,
    billed: round2(billed), pay: round2(pay), spread: round2(spread), marginPct: billed > 0 ? round2((spread / billed) * 100) : null, permFees: round2(permFees),
    fillRate: fillRate(orders.reduce((a, o) => a + o.openings, 0), orders.reduce((a, o) => a + Math.min(o.openings, o._count.placements), 0)),
    submissionsToPlacement: subs.length ? round2((placedSubs / subs.length) * 100) : null,
    redeploymentRate: redeploymentRate(ended.map((e) => ({ candidateId: e.candidateId, endDate: e.endDate! })), starts),
    commissions: [...comm.entries()].map(([userId, v]) => ({ userId, recruiter: round2(v.recruiter), sales: round2(v.sales) })).sort((a, b) => b.recruiter + b.sales - (a.recruiter + a.sales)),
  };
}

/** Open job orders a temp fits best, for lining up their next assignment. */
export async function nextJobsFor(tenantId: string, candidateId: string, limit = 3): Promise<Array<{ jobOrderId: string; number: string; title: string; client: string; score: number }>> {
  const c = await prisma.candidate.findFirst({ where: { id: candidateId, tenantId }, select: { skills: true, city: true, totalExperienceYears: true } });
  if (!c) return [];
  const jobs = await prisma.staffingJobOrder.findMany({
    where: { tenantId, status: "OPEN", type: { not: "PERMANENT" }, submissions: { none: { candidateId } } },
    include: { client: { select: { name: true } } }, take: 500, orderBy: { createdAt: "desc" },
  });
  const avail = await availability(tenantId, [candidateId]);
  return jobs
    .map((j) => ({
      jobOrderId: j.id, number: j.number, title: j.title, client: j.client.name, skilled: !j.skills.length,
      match: matchScore(
        { skills: j.skills, city: j.city, isRemote: j.isRemote, minExperience: nOrNull(j.minExperience), maxExperience: nOrNull(j.maxExperience), startDate: j.startDate },
        { skills: skillsOf(c.skills), city: c.city, experience: nOrNull(c.totalExperienceYears), availableFrom: avail.get(candidateId) ?? null },
      ),
    }))
    .filter((j) => j.match.score > 0 && (j.skilled || j.match.matchedSkills.length > 0))
    .map(({ match, skilled: _s, ...j }) => ({ ...j, score: match.score }))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}
