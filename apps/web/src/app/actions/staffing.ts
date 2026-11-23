"use server";

import { redirect } from "next/navigation";
import {
  saveContact, setContactActive, createJobOrder, convertOpportunity, setJobOrderStatus, submitCandidate, moveSubmission,
  createPlacement, approvePlacement, rejectPlacement, endPlacement, requestPlacementChange, decideChange,
  addCredential, verifyCredential, removeCredential, saveStaffTimesheet, submitTimesheet, approveTimesheetOnBehalf,
  createInvoice, markInvoicePaid, voidInvoice, saveStaffingSettings, parseCvForTenant, createCandidateFromCv, queueSms, type StaffingActor,
} from "@keka/services";
import { requireViewer, type Viewer } from "@/lib/context";
import { staffingAccess, timesheetApprovalUrl } from "@/lib/staffing";
import { z, parseForm, actionDone as done, zName, zOptional, zBool, zNumber, zId, zOptionalId, zDate, zRequiredDate, zEmail, type ActionState } from "@/lib/forms";

/**
 * The staffing desk's actions. Recruiting needs STAFFING_MANAGE; approving
 * placements and rate changes STAFFING_APPROVE; invoices STAFFING_FINANCE;
 * settings STAFFING_SETTINGS. The service fences every lookup by tenant.
 */

const deny: ActionState = { ok: false, message: "You do not have access to do that." };
const actor = (v: Viewer): StaffingActor => ({ userId: v.user.id });
const list = (s: string | null | undefined) => (s ?? "").split(/[,\n]/).map((x) => x.trim()).filter(Boolean);
const values = (fd: FormData) => Object.fromEntries([...fd.entries()].map(([k, v]) => [k, String(v)]));
const PATHS = ["/staffing", "/staffing/job-orders", "/staffing/placements", "/staffing/timesheets", "/staffing/invoices", "/staffing/clients", "/staffing/redeployment"];

async function gate(need: "manage" | "approve" | "finance" | "settings") {
  const viewer = await requireViewer();
  return staffingAccess(viewer)[need] ? viewer : null;
}

// ---- Contacts ---------------------------------------------------------------------------

const contactSchema = z.object({
  id: zOptionalId(), clientId: zId(), name: zName(120), title: zOptional(120), email: zEmail(), phone: zOptional(20),
  isHiringManager: zBool(), isBilling: zBool(), isTimesheetApprover: zBool(),
});

export async function saveContactAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const viewer = await gate("manage");
  if (!viewer) return deny;
  const parsed = parseForm(contactSchema, fd);
  if (parsed.state) return parsed.state;
  const r = await saveContact(viewer.tenantId, parsed.data, actor(viewer));
  return r.ok ? done(PATHS, parsed.data.id ? "Contact saved." : "Contact added.") : { ok: false, message: r.message, values: values(fd) };
}

export async function toggleContactAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const viewer = await gate("manage");
  if (!viewer) return deny;
  const r = await setContactActive(viewer.tenantId, String(fd.get("id") ?? ""), fd.get("active") === "1", actor(viewer));
  return r.ok ? done(PATHS, "Saved.") : { ok: false, message: r.message };
}

// ---- Job orders -------------------------------------------------------------------------

const jobSchema = z.object({
  clientId: zId(), contactId: zOptionalId(), opportunityId: zOptionalId(),
  title: zName(160), description: zOptional(4000), type: z.enum(["TEMP", "CONTRACT", "PERMANENT"]),
  openings: zNumber({ min: 1, max: 500, required: true }), city: zOptional(80), isRemote: zBool(),
  skills: zOptional(1000), requiredCredentials: zOptional(1000),
  minExperience: zNumber({ min: 0, max: 60 }), maxExperience: zNumber({ min: 0, max: 60 }),
  rateUnit: z.enum(["HOUR", "DAY"]), payRate: zNumber({ min: 0, max: 10_000_000 }), billRate: zNumber({ min: 0, max: 10_000_000 }),
  salary: zNumber({ min: 0, max: 1_000_000_000 }), feePct: zNumber({ min: 0, max: 100 }),
  startDate: zDate(), endDate: zDate(),
});

export async function createJobOrderAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const viewer = await gate("manage");
  if (!viewer) return deny;
  const parsed = parseForm(jobSchema, fd);
  if (parsed.state) return parsed.state;
  const d = parsed.data;
  const r = await createJobOrder(viewer.tenantId, {
    ...d, openings: d.openings ?? 1, skills: list(d.skills), requiredCredentials: list(d.requiredCredentials),
    minExperience: d.minExperience ?? null, maxExperience: d.maxExperience ?? null, payRate: d.payRate ?? null, billRate: d.billRate ?? null,
    salary: d.salary ?? null, feePct: d.feePct ?? null, startDate: d.startDate ?? null, endDate: d.endDate ?? null,
  }, actor(viewer));
  if (!r.ok) return { ok: false, message: r.message, values: values(fd) };
  redirect(`/staffing/job-orders/${r.id}?created=1`);
}

export async function convertOpportunityAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const viewer = await gate("manage");
  if (!viewer) return deny;
  const r = await convertOpportunity(viewer.tenantId, String(fd.get("opportunityId") ?? ""), actor(viewer));
  if (!r.ok) return { ok: false, message: r.message };
  redirect(`/staffing/job-orders/${r.id}?created=1`);
}

export async function setJobOrderStatusAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const viewer = await gate("manage");
  if (!viewer) return deny;
  const status = String(fd.get("status") ?? "");
  if (!["OPEN", "ON_HOLD", "FILLED", "CLOSED"].includes(status)) return { ok: false, message: "Choose a status." };
  const r = await setJobOrderStatus(viewer.tenantId, String(fd.get("id") ?? ""), status as "OPEN", actor(viewer));
  return r.ok ? done(PATHS, "Status updated.") : { ok: false, message: r.message };
}

// ---- Submissions ------------------------------------------------------------------------

export async function submitCandidateAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const viewer = await gate("manage");
  if (!viewer) return deny;
  const r = await submitCandidate(viewer.tenantId, String(fd.get("jobOrderId") ?? ""), String(fd.get("candidateId") ?? ""), String(fd.get("note") ?? "") || null, actor(viewer));
  return r.ok ? done(PATHS, `Submitted (match ${r.score}).`) : { ok: false, message: r.message };
}

export async function moveSubmissionAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const viewer = await gate("manage");
  if (!viewer) return deny;
  const status = String(fd.get("status") ?? "");
  if (!["CLIENT_REVIEW", "INTERVIEW", "OFFERED", "REJECTED", "WITHDRAWN"].includes(status)) return { ok: false, message: "Choose a stage." };
  const r = await moveSubmission(viewer.tenantId, String(fd.get("id") ?? ""), status as "INTERVIEW", String(fd.get("reason") ?? "") || null, actor(viewer));
  return r.ok ? done(PATHS, "Updated.") : { ok: false, message: r.message };
}

// ---- Placements -------------------------------------------------------------------------

const placementSchema = z.object({
  submissionId: zId(), startDate: zRequiredDate(), endDate: zDate(),
  payRate: zNumber({ min: 0, max: 10_000_000 }), billRate: zNumber({ min: 0, max: 10_000_000 }), burdenPct: zNumber({ min: 0, max: 100 }), otherCost: zNumber({ min: 0, max: 10_000_000 }),
  salary: zNumber({ min: 0, max: 1_000_000_000 }), feePct: zNumber({ min: 0, max: 100 }),
  approverContactId: zOptionalId(), poNumber: zOptional(60),
  commissionPct: zNumber({ min: 0, max: 100 }), recruiterSplitPct: zNumber({ min: 0, max: 100 }),
});

export async function createPlacementAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const viewer = await gate("manage");
  if (!viewer) return deny;
  const parsed = parseForm(placementSchema, fd);
  if (parsed.state) return parsed.state;
  const r = await createPlacement(viewer.tenantId, parsed.data, actor(viewer));
  if (!r.ok) return { ok: false, message: r.message, values: values(fd) };
  redirect(`/staffing/placements/${r.id}?created=1`);
}

export async function approvePlacementAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const viewer = await gate("approve");
  if (!viewer) return deny;
  const r = await approvePlacement(viewer.tenantId, String(fd.get("id") ?? ""), { acceptLowMargin: fd.get("acceptLowMargin") === "on" }, actor(viewer));
  return r.ok ? done(PATHS, "Placement approved.") : { ok: false, message: r.message };
}

export async function rejectPlacementAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const viewer = await gate("approve");
  if (!viewer) return deny;
  const r = await rejectPlacement(viewer.tenantId, String(fd.get("id") ?? ""), String(fd.get("reason") ?? ""), actor(viewer));
  return r.ok ? done(PATHS, "Placement rejected.") : { ok: false, message: r.message };
}

const endSchema = z.object({ id: zId(), endDate: zRequiredDate(), reason: zName(300) });
export async function endPlacementAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const viewer = await gate("manage");
  if (!viewer) return deny;
  const parsed = parseForm(endSchema, fd);
  if (parsed.state) return parsed.state;
  const r = await endPlacement(viewer.tenantId, parsed.data.id, parsed.data.endDate, parsed.data.reason, actor(viewer));
  return r.ok ? done(PATHS, "End date saved.") : { ok: false, message: r.message };
}

const changeSchema = z.object({
  placementId: zId(), effectiveFrom: zRequiredDate(), newPayRate: zNumber({ min: 0, max: 10_000_000 }), newBillRate: zNumber({ min: 0, max: 10_000_000 }),
  newEndDate: zDate(), reason: zName(300),
});
export async function requestChangeAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const viewer = await gate("manage");
  if (!viewer) return deny;
  const parsed = parseForm(changeSchema, fd);
  if (parsed.state) return parsed.state;
  const d = parsed.data;
  const r = await requestPlacementChange(viewer.tenantId, d.placementId, { effectiveFrom: d.effectiveFrom, newPayRate: d.newPayRate ?? null, newBillRate: d.newBillRate ?? null, newEndDate: d.newEndDate ?? null, reason: d.reason }, actor(viewer));
  return r.ok ? done(PATHS, "Change sent for approval.") : { ok: false, message: r.message, values: values(fd) };
}

export async function decideChangeAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const viewer = await gate("approve");
  if (!viewer) return deny;
  const r = await decideChange(viewer.tenantId, String(fd.get("id") ?? ""), fd.get("decision") === "approve", String(fd.get("note") ?? "") || null, actor(viewer));
  return r.ok ? done(PATHS, fd.get("decision") === "approve" ? "Change approved." : "Change rejected.") : { ok: false, message: r.message };
}

// ---- Credentials ------------------------------------------------------------------------

const credSchema = z.object({ candidateId: zId(), name: zName(120), number: zOptional(60), issuedOn: zDate(), expiresOn: zDate() });
export async function addCredentialAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const viewer = await gate("manage");
  if (!viewer) return deny;
  const parsed = parseForm(credSchema, fd);
  if (parsed.state) return parsed.state;
  const r = await addCredential(viewer.tenantId, parsed.data, actor(viewer));
  return r.ok ? done(PATHS, "Credential added. Verify it once you have seen the document.") : { ok: false, message: r.message, values: values(fd) };
}

export async function verifyCredentialAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const viewer = await gate("manage");
  if (!viewer) return deny;
  const r = await verifyCredential(viewer.tenantId, String(fd.get("id") ?? ""), actor(viewer));
  return r.ok ? done(PATHS, "Verified.") : { ok: false, message: r.message };
}

export async function removeCredentialAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const viewer = await gate("manage");
  if (!viewer) return deny;
  const r = await removeCredential(viewer.tenantId, String(fd.get("id") ?? ""), actor(viewer));
  return r.ok ? done(PATHS, "Removed.") : { ok: false, message: r.message };
}

// ---- Timesheets -------------------------------------------------------------------------

function daysFrom(fd: FormData): number[] {
  return [0, 1, 2, 3, 4, 5, 6].map((i) => {
    const raw = String(fd.get(`d${i}`) ?? "").trim();
    return raw === "" ? 0 : Number(raw);
  });
}

export async function saveTimesheetAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const viewer = await gate("manage");
  if (!viewer) return deny;
  const week = new Date(`${String(fd.get("weekStart") ?? "")}T00:00:00Z`);
  if (Number.isNaN(week.getTime())) return { ok: false, message: "Choose the week." };
  const r = await saveStaffTimesheet(viewer.tenantId, String(fd.get("placementId") ?? ""), week, daysFrom(fd), String(fd.get("note") ?? "") || null, actor(viewer));
  if (!r.ok) return { ok: false, message: r.message, values: values(fd) };
  if (fd.get("andSubmit") === "1") {
    const s = await submitTimesheet(viewer.tenantId, r.id, actor(viewer), (t) => timesheetApprovalUrl(viewer, t));
    return s.ok ? done(PATHS, "Saved and sent to the client for approval.") : { ok: false, message: `Saved as a draft, but not sent: ${s.message}` };
  }
  return done(PATHS, "Saved as a draft.");
}

export async function submitTimesheetAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const viewer = await gate("manage");
  if (!viewer) return deny;
  const r = await submitTimesheet(viewer.tenantId, String(fd.get("id") ?? ""), actor(viewer), (t) => timesheetApprovalUrl(viewer, t));
  return r.ok ? done(PATHS, "Sent to the client for approval.") : { ok: false, message: r.message };
}

export async function approveOnBehalfAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const viewer = await gate("approve");
  if (!viewer) return deny;
  const r = await approveTimesheetOnBehalf(viewer.tenantId, String(fd.get("id") ?? ""), String(fd.get("note") ?? ""), actor(viewer));
  return r.ok ? done(PATHS, "Approved on the client's behalf.") : { ok: false, message: r.message };
}

// ---- Invoices ---------------------------------------------------------------------------

const invoiceSchema = z.object({ clientId: zId(), periodFrom: zRequiredDate(), periodTo: zRequiredDate(), poNumber: zOptional(60) });
export async function createInvoiceAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const viewer = await gate("finance");
  if (!viewer) return deny;
  const parsed = parseForm(invoiceSchema, fd);
  if (parsed.state) return parsed.state;
  const d = parsed.data;
  const r = await createInvoice(viewer.tenantId, d.clientId, d.periodFrom, d.periodTo, d.poNumber ?? null, actor(viewer));
  if (!r.ok) return { ok: false, message: r.message, values: values(fd) };
  redirect(`/staffing/invoices/${r.id}?created=1`);
}

export async function invoicePaidAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const viewer = await gate("finance");
  if (!viewer) return deny;
  const r = await markInvoicePaid(viewer.tenantId, String(fd.get("id") ?? ""), actor(viewer));
  return r.ok ? done(PATHS, "Marked paid.") : { ok: false, message: r.message };
}

export async function voidInvoiceAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const viewer = await gate("finance");
  if (!viewer) return deny;
  const r = await voidInvoice(viewer.tenantId, String(fd.get("id") ?? ""), actor(viewer));
  return r.ok ? done(PATHS, "Invoice voided; its weeks can be billed again.") : { ok: false, message: r.message };
}

// ---- Settings ---------------------------------------------------------------------------

const settingsSchema = z.object({
  defaultBurdenPct: zNumber({ min: 0, max: 100, required: true }), otAfterHours: zNumber({ min: 1, max: 168, required: true }),
  otPayMultiplier: zNumber({ min: 1, max: 5, required: true }), otBillMultiplier: zNumber({ min: 1, max: 5, required: true }),
  commissionPct: zNumber({ min: 0, max: 100, required: true }), recruiterSplitPct: zNumber({ min: 0, max: 100, required: true }),
  invoiceTaxPct: zNumber({ min: 0, max: 100, required: true }), invoicePrefix: zName(8),
  redeployWindowDays: zNumber({ min: 7, max: 120, required: true }), approvalLinkDays: zNumber({ min: 1, max: 60, required: true }),
  minMarginPct: zNumber({ min: 0, max: 100, required: true }),
});
export async function saveStaffingSettingsAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const viewer = await gate("settings");
  if (!viewer) return deny;
  const parsed = parseForm(settingsSchema, fd);
  if (parsed.state) return parsed.state;
  const d = parsed.data;
  const r = await saveStaffingSettings(viewer.tenantId, {
    defaultBurdenPct: d.defaultBurdenPct!, otAfterHours: d.otAfterHours!, otPayMultiplier: d.otPayMultiplier!, otBillMultiplier: d.otBillMultiplier!,
    commissionPct: d.commissionPct!, recruiterSplitPct: d.recruiterSplitPct!, invoiceTaxPct: d.invoiceTaxPct!, invoicePrefix: d.invoicePrefix.toUpperCase(),
    redeployWindowDays: d.redeployWindowDays!, approvalLinkDays: d.approvalLinkDays!, minMarginPct: d.minMarginPct!,
  }, actor(viewer));
  return r.ok ? done(["/staffing/settings"], "Settings saved.") : { ok: false, message: r.message, values: values(fd) };
}

// ---- CV parsing, text messages ----------------------------------------------------------

/** Read pasted CV text into candidate fields, for the recruiter to check before saving. */
export async function parseCvAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const viewer = await gate("manage");
  if (!viewer) return deny;
  const text = String(fd.get("cv") ?? "");
  if (text.trim().length < 20) return { ok: false, message: "Paste the CV text first.", values: { cv: text } };
  if (text.length > 60_000) return { ok: false, message: "That is too long for a CV — paste the text only.", values: { cv: text } };
  const p = await parseCvForTenant(viewer.tenantId, text);
  const found = [p.email && "email", p.phone && "phone", p.skills.length && `${p.skills.length} skills`, p.experienceYears !== null && "experience", p.city && "city"].filter(Boolean);
  return { ok: true, message: found.length ? `Found ${found.join(", ")}. Check everything before saving.` : "Could not read much — fill the fields in.", data: { parsed: JSON.stringify(p) }, values: { cv: text } };
}

const fromCvSchema = z.object({
  firstName: zName(80), lastName: zName(80), email: zEmail({ required: true }), phone: zOptional(20), title: zOptional(120), city: zOptional(80),
  experienceYears: zNumber({ min: 0, max: 60 }), skills: zOptional(1000),
});

export async function createCandidateFromCvAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const viewer = await gate("manage");
  if (!viewer) return deny;
  const parsed = parseForm(fromCvSchema, fd);
  if (parsed.state) return parsed.state;
  const d = parsed.data;
  const r = await createCandidateFromCv(viewer.tenantId, { ...d, email: d.email!, experienceYears: d.experienceYears ?? null, skills: list(d.skills) }, viewer.user.id);
  if (!r.ok) return { ok: false, message: r.message, values: values(fd) };
  redirect(`/hiring/candidates/${r.id}`);
}

const smsSchema = z.object({ body: zName(640), candidateIds: z.string().min(1, "Choose who to text.") });

/** Queue a text to each chosen candidate; numbers that replied STOP are blocked. */
export async function sendSmsAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const viewer = await gate("manage");
  if (!viewer) return deny;
  const ids = [...new Set(fd.getAll("candidateId").map(String).filter(Boolean))];
  const f = new FormData();
  f.set("body", String(fd.get("body") ?? "")); f.set("candidateIds", ids.join(","));
  const parsed = parseForm(smsSchema, f);
  if (parsed.state) return { ...parsed.state, values: values(fd) };
  if (ids.length > 200) return { ok: false, message: "Text at most 200 people at once.", values: values(fd) };
  const extra = { jobTitle: String(fd.get("jobTitle") ?? "") || null, client: String(fd.get("client") ?? "") || null, company: viewer.tenant.name };
  let queued = 0, blocked = 0; const problems: string[] = [];
  for (const candidateId of ids) {
    const r = await queueSms(viewer.tenantId, { candidateId, template: parsed.data.body, values: extra }, viewer.user.id);
    if (!r.ok) problems.push(r.message); else if (r.status === "BLOCKED") blocked++; else queued++;
  }
  const msg = [`${queued} text${queued === 1 ? "" : "s"} queued`, blocked && `${blocked} blocked (opted out)`, problems.length && `${problems.length} skipped: ${problems.slice(0, 3).join(" ")}`].filter(Boolean).join(" · ");
  return queued || blocked ? done(["/staffing/messages"], `${msg}.`) : { ok: false, message: msg, values: values(fd) };
}
