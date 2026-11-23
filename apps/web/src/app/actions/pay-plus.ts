"use server";

import { redirect } from "next/navigation";
import { PERMISSIONS, type Permission } from "@keka/rbac";
import {
  requestEwa, payEwa, rejectEwa, cancelEwa, saveEwaSettings, addSecondaryAccount, saveSplit, removeSplit,
  saveGarnishment, setGarnishmentStatus, applyMonthlyDeductions, remitGarnishmentDeductions,
  saveGivingSettings, saveCharity, pledge, stopPledge, recordCashPosition, saveAutopilot, cancelAutopilotRun, runAutopilot,
  importBenchmarkSurvey, createVerification, revokeVerification, type PayActor,
} from "@keka/services";
import { requireViewer, can, type Viewer } from "@/lib/context";
import { z, parseForm, actionDone as done, zName, zOptional, zBool, zNumber, zId, zOptionalId, zRequiredDate, zEmail, type ActionState } from "@/lib/forms";

/**
 * Pay features from Gusto and ADP. Employees act for themselves (their own
 * employee record, never an id from the form); payroll admins hold the
 * PAY_* management permissions. The service fences everything by tenant.
 */

const P = PERMISSIONS;
const deny: ActionState = { ok: false, message: "You do not have access to do that." };
const actor = (v: Viewer): PayActor => ({ userId: v.user.id });
const values = (fd: FormData) => Object.fromEntries([...fd.entries()].map(([k, v]) => [k, String(v)]));
const on = (v: Viewer) => !v.tenant.disabledModules.includes("payroll");

async function self(permission: Permission) {
  const viewer = await requireViewer();
  return on(viewer) && viewer.employee && can(viewer, permission) ? viewer as Viewer & { employee: NonNullable<Viewer["employee"]> } : null;
}
async function admin(permission: Permission) {
  const viewer = await requireViewer();
  return on(viewer) && can(viewer, permission) ? viewer : null;
}

// ---- Earned wage access ------------------------------------------------------------------

export async function requestEwaAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const v = await self(P.PAY_EWA_REQUEST);
  if (!v) return deny;
  const amount = Number(fd.get("amount"));
  if (!Number.isFinite(amount) || amount <= 0) return { ok: false, message: "Enter an amount.", errors: { amount: "Required" } };
  const r = await requestEwa(v.tenantId, v.employee.id, amount, actor(v));
  if (!r.ok) return { ok: false, message: r.message, values: values(fd) };
  return done(["/finances/early-pay", "/payroll/early-pay"], r.paid ? "Sent. It comes off this month's salary." : "Requested. Payroll will send it shortly.");
}

export async function cancelEwaAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const v = await self(P.PAY_EWA_REQUEST);
  if (!v) return deny;
  const r = await cancelEwa(v.tenantId, v.employee.id, String(fd.get("id") ?? ""), actor(v));
  return r.ok ? done(["/finances/early-pay", "/payroll/early-pay"], "Cancelled.") : { ok: false, message: r.message };
}

export async function payEwaAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const v = await admin(P.PAY_EWA_MANAGE);
  if (!v) return deny;
  const r = await payEwa(v.tenantId, String(fd.get("id") ?? ""), String(fd.get("reference") ?? ""), actor(v));
  return r.ok ? done(["/payroll/early-pay"], "Marked paid; recovery added to the month's payroll.") : { ok: false, message: r.message };
}

export async function rejectEwaAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const v = await admin(P.PAY_EWA_MANAGE);
  if (!v) return deny;
  const r = await rejectEwa(v.tenantId, String(fd.get("id") ?? ""), String(fd.get("reason") ?? ""), actor(v));
  return r.ok ? done(["/payroll/early-pay"], "Declined.") : { ok: false, message: r.message };
}

const ewaSettingsSchema = z.object({
  enabled: zBool(), needsApproval: zBool(), maxPct: zNumber({ min: 10, max: 80, required: true }), maxRequestsPerMonth: zNumber({ min: 1, max: 4, required: true }),
  minAmount: zNumber({ min: 100, max: 50000, required: true }), fee: zNumber({ min: 0, max: 500, required: true }), closeDaysBeforeMonthEnd: zNumber({ min: 0, max: 10, required: true }),
});
export async function saveEwaSettingsAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const v = await admin(P.PAY_EWA_MANAGE);
  if (!v) return deny;
  const parsed = parseForm(ewaSettingsSchema, fd);
  if (parsed.state) return parsed.state;
  const d = parsed.data;
  const r = await saveEwaSettings(v.tenantId, { enabled: d.enabled, needsApproval: d.needsApproval, maxPct: d.maxPct!, maxRequestsPerMonth: d.maxRequestsPerMonth!, minAmount: d.minAmount!, fee: d.fee!, closeDaysBeforeMonthEnd: d.closeDaysBeforeMonthEnd! }, actor(v));
  return r.ok ? done(["/payroll/early-pay"], "Saved.") : { ok: false, message: r.message, values: values(fd) };
}

// ---- Pay splits ----------------------------------------------------------------------------

const accountSchema = z.object({ bankName: zName(80), accountNumber: zName(30), ifsc: zName(11), accountHolder: zOptional(120) });
export async function addSavingsAccountAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const v = await self(P.PAY_SPLIT_SELF);
  if (!v) return deny;
  const parsed = parseForm(accountSchema, fd);
  if (parsed.state) return parsed.state;
  const r = await addSecondaryAccount(v.tenantId, v.employee.id, parsed.data, actor(v));
  return r.ok ? done(["/finances/pay-splits"], "Account added. Payroll verifies it before money goes there.") : { ok: false, message: r.message, values: values(fd) };
}

const splitSchema = z.object({ id: zOptionalId(), bankAccountId: zId(), label: zName(60), kind: z.enum(["FIXED", "PERCENT"]), value: zNumber({ min: 0.01, max: 10_000_000, required: true }), goalAmount: zNumber({ min: 1, max: 1_000_000_000 }), priority: zNumber({ min: 1, max: 9 }) });
export async function saveSplitAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const v = await self(P.PAY_SPLIT_SELF);
  if (!v) return deny;
  const parsed = parseForm(splitSchema, fd);
  if (parsed.state) return parsed.state;
  const d = parsed.data;
  const r = await saveSplit(v.tenantId, v.employee.id, { id: d.id, bankAccountId: d.bankAccountId, label: d.label, kind: d.kind, value: d.value!, goalAmount: d.goalAmount, priority: d.priority ?? 1 }, actor(v));
  return r.ok ? done(["/finances/pay-splits"], "Saved. It applies from the next salary transfer.") : { ok: false, message: r.message, values: values(fd) };
}

export async function removeSplitAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const v = await self(P.PAY_SPLIT_SELF);
  if (!v) return deny;
  const r = await removeSplit(v.tenantId, v.employee.id, String(fd.get("id") ?? ""), actor(v));
  return r.ok ? done(["/finances/pay-splits"], "Stopped.") : { ok: false, message: r.message };
}

// ---- Garnishments --------------------------------------------------------------------------

const garnSchema = z.object({
  id: zOptionalId(), employeeId: zId(), kind: z.enum(["ATTACHMENT", "MAINTENANCE", "TAX_RECOVERY", "OTHER"]), authority: zName(160), caseNumber: zName(80),
  orderDate: zRequiredDate(), payeeName: zName(160), payeeDetails: zOptional(500), totalAmount: zNumber({ min: 1, max: 1_000_000_000 }),
  monthlyAmount: zNumber({ min: 1, max: 100_000_000 }), percentOfNet: zNumber({ min: 0.01, max: 100 }), priority: zNumber({ min: 1, max: 9 }),
  start: z.string().regex(/^\d{4}-\d{2}$/, "Choose the first month"), notes: zOptional(1000),
});
export async function saveGarnishmentAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const v = await admin(P.PAY_GARNISHMENT_MANAGE);
  if (!v) return deny;
  const parsed = parseForm(garnSchema, fd);
  if (parsed.state) return parsed.state;
  const d = parsed.data;
  const [y, m] = d.start.split("-").map(Number);
  const r = await saveGarnishment(v.tenantId, { ...d, priority: d.priority ?? 1, startYear: y, startMonth: m }, actor(v));
  if (!r.ok) return { ok: false, message: r.message, values: values(fd) };
  redirect(`/payroll/garnishments?saved=${r.id}`);
}

export async function garnishmentStatusAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const v = await admin(P.PAY_GARNISHMENT_MANAGE);
  if (!v) return deny;
  const status = String(fd.get("status") ?? "");
  if (!["ACTIVE", "SUSPENDED", "WITHDRAWN"].includes(status)) return { ok: false, message: "Choose a status." };
  const r = await setGarnishmentStatus(v.tenantId, String(fd.get("id") ?? ""), status as "ACTIVE", actor(v));
  return r.ok ? done(["/payroll/garnishments"], "Updated.") : { ok: false, message: r.message };
}

export async function applyDeductionsAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const v = await requireViewer();
  if (!on(v) || !(can(v, P.PAY_GARNISHMENT_MANAGE) || can(v, P.PAY_GIVING_MANAGE))) return deny;
  const [y, m] = String(fd.get("month") ?? "").split("-").map(Number);
  if (!y || !m) return { ok: false, message: "Choose the month." };
  const r = await applyMonthlyDeductions(v.tenantId, y, m, actor(v));
  return done(["/payroll/garnishments", "/payroll/giving"], `Applied: ${r.garnishments} court order instalment(s)${r.capped ? ` (${r.capped} reduced to the legal limit)` : ""}, ${r.gifts} gift(s)${r.skipped ? `; ${r.skipped} skipped (month finalised or no payslip yet)` : ""}.`);
}

export async function remitGarnishmentsAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const v = await admin(P.PAY_GARNISHMENT_MANAGE);
  if (!v) return deny;
  const ids = fd.getAll("ids").map(String).filter(Boolean);
  if (!ids.length) return { ok: false, message: "Tick the deductions you paid over." };
  const r = await remitGarnishmentDeductions(v.tenantId, ids, String(fd.get("reference") ?? ""), actor(v));
  return r.ok ? done(["/payroll/garnishments"], `${r.count} marked paid over.`) : { ok: false, message: r.message };
}

// ---- Giving ---------------------------------------------------------------------------------

const givingSettingsSchema = z.object({ enabled: zBool(), matchPct: zNumber({ min: 0, max: 200, required: true }), matchCapMonthly: zNumber({ min: 0, max: 10_000_000, required: true }) });
export async function saveGivingSettingsAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const v = await admin(P.PAY_GIVING_MANAGE);
  if (!v) return deny;
  const parsed = parseForm(givingSettingsSchema, fd);
  if (parsed.state) return parsed.state;
  const r = await saveGivingSettings(v.tenantId, { enabled: parsed.data.enabled, matchPct: parsed.data.matchPct!, matchCapMonthly: parsed.data.matchCapMonthly! }, actor(v));
  return r.ok ? done(["/payroll/giving"], "Saved.") : { ok: false, message: r.message };
}

const charitySchema = z.object({ id: zOptionalId(), name: zName(160), registrationNo: zOptional(60), pan: zOptional(10), has80G: zBool(), isActive: zBool() });
export async function saveCharityAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const v = await admin(P.PAY_GIVING_MANAGE);
  if (!v) return deny;
  const parsed = parseForm(charitySchema, fd);
  if (parsed.state) return parsed.state;
  const r = await saveCharity(v.tenantId, { ...parsed.data, isActive: parsed.data.id ? parsed.data.isActive : true }, actor(v));
  return r.ok ? done(["/payroll/giving"], "Saved.") : { ok: false, message: r.message, values: values(fd) };
}

export async function pledgeAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const v = await self(P.PAY_GIVING_SELF);
  if (!v) return deny;
  const r = await pledge(v.tenantId, v.employee.id, { charityId: String(fd.get("charityId") ?? ""), monthlyAmount: Number(fd.get("monthlyAmount")) }, actor(v));
  return r.ok ? done(["/finances/giving"], "Thank you! Your gift is set up.") : { ok: false, message: r.message, values: values(fd) };
}

export async function stopPledgeAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const v = await self(P.PAY_GIVING_SELF);
  if (!v) return deny;
  const r = await stopPledge(v.tenantId, v.employee.id, String(fd.get("id") ?? ""), actor(v));
  return r.ok ? done(["/finances/giving"], "Stopped.") : { ok: false, message: r.message };
}

// ---- Cash check and autopilot ---------------------------------------------------------------

const cashSchema = z.object({ bankBalance: zNumber({ min: 0, max: 1e13, required: true }), upcomingBills: zNumber({ min: 0, max: 1e13, required: true }), note: zOptional(300) });
export async function recordCashAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const v = await admin(P.PAY_AUTOPILOT_MANAGE);
  if (!v) return deny;
  const parsed = parseForm(cashSchema, fd);
  if (parsed.state) return parsed.state;
  const r = await recordCashPosition(v.tenantId, { bankBalance: parsed.data.bankBalance!, upcomingBills: parsed.data.upcomingBills!, note: parsed.data.note }, actor(v));
  return r.ok ? done(["/payroll/autopilot"], "Recorded.") : { ok: false, message: r.message };
}

const autopilotSchema = z.object({ enabled: zBool(), daysBefore: zNumber({ min: 1, max: 10, required: true }), noticeHours: zNumber({ min: 4, max: 72, required: true }) });
export async function saveAutopilotAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const v = await admin(P.PAY_AUTOPILOT_MANAGE);
  if (!v) return deny;
  const parsed = parseForm(autopilotSchema, fd);
  if (parsed.state) return parsed.state;
  const r = await saveAutopilot(v.tenantId, { enabled: parsed.data.enabled, daysBefore: parsed.data.daysBefore!, noticeHours: parsed.data.noticeHours! }, actor(v));
  return r.ok ? done(["/payroll/autopilot"], parsed.data.enabled ? "Autopilot is on." : "Autopilot is off.") : { ok: false, message: r.message };
}

export async function cancelAutopilotAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const v = await admin(P.PAY_AUTOPILOT_MANAGE);
  if (!v) return deny;
  const r = await cancelAutopilotRun(v.tenantId, String(fd.get("runId") ?? ""), actor(v));
  return r.ok ? done(["/payroll/autopilot"], "Cancelled for this month; run it by hand.") : { ok: false, message: r.message };
}

export async function runAutopilotNowAction(_p: ActionState, _fd: FormData): Promise<ActionState> {
  const v = await admin(P.PAY_AUTOPILOT_MANAGE);
  if (!v) return deny;
  const r = await runAutopilot(v.tenantId);
  return done(["/payroll/autopilot"], `Checked: ${r.scheduled} scheduled, ${r.submitted} submitted, ${r.blocked} blocked.`);
}

// ---- Benchmarks -----------------------------------------------------------------------------

const surveySchema = z.object({ name: zName(120), source: zOptional(120), effectiveDate: zRequiredDate(), csv: z.string().min(1, "Paste the survey rows").max(500_000) });
export async function importSurveyAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const v = await admin(P.PAY_BENCHMARK_MANAGE);
  if (!v) return deny;
  const parsed = parseForm(surveySchema, fd);
  if (parsed.state) return parsed.state;
  const r = await importBenchmarkSurvey(v.tenantId, parsed.data, actor(v));
  if (!r.ok) return { ok: false, message: r.message, values: values(fd) };
  return done(["/payroll/benchmarks"], `Imported ${r.rows} role(s).${r.errors.length ? ` Skipped: ${r.errors.slice(0, 3).join(" ")}` : ""}`);
}

// ---- Employment verification ------------------------------------------------------------------

const verifySchema = z.object({ verifierName: zName(120), verifierEmail: zEmail(), purpose: zName(200), scope: z.enum(["EMPLOYMENT", "INCOME_BAND", "INCOME_EXACT"]), days: zNumber({ min: 1, max: 30, required: true }) });
export async function createVerificationAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const v = await requireViewer();
  if (!v.employee || !can(v, P.VERIFY_EMPLOYMENT_SELF)) return deny;
  const parsed = parseForm(verifySchema, fd);
  if (parsed.state) return parsed.state;
  const r = await createVerification(v.tenantId, v.employee.id, { ...parsed.data, days: parsed.data.days! }, actor(v));
  if (!r.ok) return { ok: false, message: r.message, values: values(fd) };
  return { ok: true, message: "Share the link and the PIN with the verifier separately. The PIN is shown only now.", data: { token: r.token, pin: r.pin } } as ActionState;
}

export async function revokeVerificationAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const v = await requireViewer();
  if (!v.employee || !can(v, P.VERIFY_EMPLOYMENT_SELF)) return deny;
  const r = await revokeVerification(v.tenantId, v.employee.id, String(fd.get("id") ?? ""), actor(v));
  return r.ok ? done(["/me/verifications"], "Withdrawn.") : { ok: false, message: r.message };
}
