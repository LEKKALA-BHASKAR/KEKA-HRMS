import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { prisma, Prisma } from "@keka/db";
import { notify, usersWithPermission } from "./lifecycle";
import { calculateRun, createRun } from "./payroll-run";
import { finalizePayrollRun } from "./payroll-close";
import { createPaymentBatch, runPayoutSummary } from "./payroll-payout";
import { opsLockGate } from "./ops-payroll";
import { currentCtcs } from "./insight-depth";
import {
  ewaQuote, splitPay, checkSplits, attachableLimit, garnishmentTakes, givingMatch, safeToPay, marketCompaRatio, benchmarkBand,
  parseBenchmarkCsv, findBenchmark, incomeBand, r2, type EwaQuote, type SafeToPay, type GarnishmentKindKey, type BenchmarkBand,
} from "./pay-plus-math";

/**
 * Pay features from Gusto and ADP on the database. Monthly amounts reach
 * payroll as one-off deductions tagged with their source (EwaRequest,
 * Garnishment, GivingPledge), which the run picks up for the month and
 * marks processed when it is finalised — so the payslip, ledger and bank
 * file need nothing new. Every lookup is fenced by tenantId and every
 * change is audited under PAY_PLUS.
 */

export type PayResult<T = object> = ({ ok: true } & T) | { ok: false; message: string };
export type PayActor = { userId: string | null; label?: string };
const fail = (message: string): { ok: false; message: string } => ({ ok: false, message });
const n = (d: Prisma.Decimal | number | null | undefined) => (d === null || d === undefined ? 0 : Number(d));
const DAY = 86_400_000;
const MONTH_NAMES = ["", "January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const period = (y: number, m: number) => `${MONTH_NAMES[m]} ${y}`;
const ist = (d: Date) => new Date(d.getTime() + 330 * 60_000);
const ymOf = (d: Date) => { const x = ist(d); return { year: x.getUTCFullYear(), month: x.getUTCMonth() + 1, day: x.getUTCDate() }; };
const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

export const PAY_SOURCES = { EWA: "EwaRequest", GARNISHMENT: "Garnishment", GIVING: "GivingPledge" } as const;
const PAYROLL_ADMIN = "payroll.run.execute";

async function audit(tenantId: string, actor: PayActor, action: "CREATE" | "UPDATE" | "APPROVE" | "REJECT" | "DELETE" | "VIEW", entityType: string, entityId: string | null, summary: string, tx: Prisma.TransactionClient = prisma) {
  await tx.auditLog.create({ data: { tenantId, module: "PAY_PLUS", action, entityType, entityId, summary, actorId: actor.userId, actorLabel: actor.userId ? null : actor.label ?? "System" } });
}

async function tellAdmins(tenantId: string, permission: string, title: string, body: string, link: string, email = false) {
  const ids = await usersWithPermission(tenantId, permission);
  if (ids.length) await notify({ tenantId, userIds: ids, kind: "PAYROLL", title, body, link, email });
}

const nameOf = (e: { displayName: string | null; firstName: string; lastName: string }) => e.displayName ?? `${e.firstName} ${e.lastName}`;

/** Is the month's regular payroll already finalised for this person? */
async function monthClosed(employeeId: string, year: number, month: number): Promise<boolean> {
  return !!(await prisma.payrollRunEmployee.findFirst({ where: { employeeId, run: { year, month, type: "REGULAR", status: "FINALIZED", rolledBackAt: null } }, select: { id: true } }));
}

/**
 * A month's take-home before our own deductions: the last finalised
 * payslip's net plus what early-pay recovery, garnishments and giving took
 * from it, so a draw or an order does not shrink next month's reference.
 */
export async function referenceNet(employeeId: string): Promise<{ net: number; year: number; month: number } | null> {
  const slip = await prisma.payslip.findFirst({
    where: { employeeId, isSegregated: false, run: { type: "REGULAR", status: "FINALIZED", rolledBackAt: null } },
    orderBy: [{ year: "desc" }, { month: "desc" }], select: { netPay: true, runId: true, year: true, month: true },
  });
  if (!slip) return null;
  const ours = await prisma.adhocTransaction.aggregate({ where: { employeeId, runId: slip.runId, type: "DEDUCTION", sourceType: { in: Object.values(PAY_SOURCES) } }, _sum: { amount: true } });
  return { net: r2(n(slip.netPay) + n(ours._sum.amount)), year: slip.year, month: slip.month };
}

/** Replace this source's unprocessed deduction for a month (idempotent). */
async function upsertDeduction(tx: Prisma.TransactionClient, input: { employeeId: string; year: number; month: number; name: string; amount: number; sourceType: string; sourceId: string; createdBy: string | null }): Promise<string | null> {
  await tx.adhocTransaction.deleteMany({ where: { employeeId: input.employeeId, year: input.year, month: input.month, sourceType: input.sourceType, sourceId: input.sourceId, isProcessed: false } });
  if (input.amount <= 0) return null;
  const a = await tx.adhocTransaction.create({
    data: { employeeId: input.employeeId, type: "DEDUCTION", name: input.name, amount: input.amount, taxTreatment: "NON_TAXABLE", year: input.year, month: input.month, sourceType: input.sourceType, sourceId: input.sourceId, createdBy: input.createdBy, comment: "Added automatically" },
  });
  return a.id;
}

// =====================================================================================
//  Earned wage access
// =====================================================================================

export async function ewaSettings(tenantId: string) {
  return prisma.ewaSettings.upsert({ where: { tenantId }, create: { tenantId }, update: {} });
}

export async function saveEwaSettings(tenantId: string, input: { enabled: boolean; maxPct: number; maxRequestsPerMonth: number; minAmount: number; fee: number; needsApproval: boolean; closeDaysBeforeMonthEnd: number }, actor: PayActor): Promise<PayResult> {
  if (!(Number.isInteger(input.maxPct) && input.maxPct >= 10 && input.maxPct <= 80)) return fail("Allow 10–80% of earned pay.");
  if (!(Number.isInteger(input.maxRequestsPerMonth) && input.maxRequestsPerMonth >= 1 && input.maxRequestsPerMonth <= 4)) return fail("Allow 1–4 draws a month.");
  if (!(input.minAmount >= 100 && input.minAmount <= 50_000)) return fail("The minimum draw is ₹100–₹50,000.");
  if (!(input.fee >= 0 && input.fee <= 500)) return fail("The fee is ₹0–₹500.");
  if (!(Number.isInteger(input.closeDaysBeforeMonthEnd) && input.closeDaysBeforeMonthEnd >= 0 && input.closeDaysBeforeMonthEnd <= 10)) return fail("Close 0–10 days before month end.");
  await ewaSettings(tenantId);
  await prisma.ewaSettings.update({ where: { tenantId }, data: input });
  await audit(tenantId, actor, "UPDATE", "EwaSettings", null, `Earned wage access ${input.enabled ? "on" : "off"}, ${input.maxPct}% of earned pay`);
  return { ok: true };
}

export interface EwaStatus {
  enabled: boolean; open: boolean; reason: string | null; year: number; month: number;
  quote: EwaQuote | null; monthlyNet: number | null; requestsLeft: number; minAmount: number; fee: number;
  taken: number;
}

/** What an employee may draw today, and why not if nothing. */
export async function ewaStatus(tenantId: string, employeeId: string, now = new Date()): Promise<EwaStatus> {
  const s = await ewaSettings(tenantId);
  const { year, month, day } = ymOf(now);
  const base = { enabled: s.enabled, year, month, minAmount: n(s.minAmount), fee: n(s.fee), quote: null, monthlyNet: null, requestsLeft: 0, taken: 0 };
  if (!s.enabled) return { ...base, open: false, reason: "Earned wage access is not switched on for your company." };
  const emp = await prisma.employee.findFirst({ where: { id: employeeId, tenantId }, select: { status: true } });
  if (!emp || !["CONFIRMED", "PROBATION"].includes(emp.status)) return { ...base, open: false, reason: "Early pay is for employees on the payroll (not during notice or after exit)." };
  const ref = await referenceNet(employeeId);
  if (!ref) return { ...base, open: false, reason: "Early pay opens after your first payslip." };
  const mine = await prisma.ewaRequest.findMany({ where: { tenantId, employeeId, year, month, status: { in: ["REQUESTED", "PAID"] } }, select: { amount: true, fee: true } });
  const taken = mine.reduce((a, r) => a + n(r.amount) + n(r.fee), 0);
  const dim = daysIn(year, month);
  const monthStart = new Date(Date.UTC(year, month - 1, 1));
  const unpaid = await prisma.attendanceRecord.count({ where: { tenantId, employeeId, date: { gte: monthStart, lt: new Date(Date.UTC(year, month - 1, day)) }, status: { in: ["ABSENT", "NO_ATTENDANCE"] } } });
  const halfDays = await prisma.attendanceRecord.count({ where: { tenantId, employeeId, date: { gte: monthStart, lt: new Date(Date.UTC(year, month - 1, day)) }, status: "HALF_DAY" } });
  const quote = ewaQuote({ monthlyNet: ref.net, daysInMonth: dim, daysElapsed: day - 1, unpaidDays: unpaid + halfDays * 0.5, maxPct: s.maxPct, alreadyTaken: taken });
  const requestsLeft = Math.max(0, s.maxRequestsPerMonth - mine.length);
  let reason: string | null = null;
  if (await monthClosed(employeeId, year, month)) reason = `${period(year, month)} payroll is already finalised.`;
  else if (dim - day < s.closeDaysBeforeMonthEnd) reason = `Requests close ${s.closeDaysBeforeMonthEnd} days before month end while payroll is prepared.`;
  else if (requestsLeft === 0) reason = `You have used your ${s.maxRequestsPerMonth} draw${s.maxRequestsPerMonth === 1 ? "" : "s"} this month.`;
  else if (quote.available < n(s.minAmount) + n(s.fee)) reason = `Less than the ₹${n(s.minAmount).toLocaleString("en-IN")} minimum is available so far this month.`;
  return { ...base, open: reason === null, reason, quote, monthlyNet: ref.net, requestsLeft, taken };
}

export async function requestEwa(tenantId: string, employeeId: string, amount: number, actor: PayActor, now = new Date()): Promise<PayResult<{ id: string; paid: boolean }>> {
  const st = await ewaStatus(tenantId, employeeId, now);
  if (!st.open) return fail(st.reason ?? "Early pay is not available.");
  const amt = Math.floor(amount);
  if (!(amt >= st.minAmount)) return fail(`The minimum is ₹${st.minAmount.toLocaleString("en-IN")}.`);
  if (amt + st.fee > st.quote!.available) return fail(`You can draw up to ₹${Math.max(0, st.quote!.available - st.fee).toLocaleString("en-IN")} now${st.fee ? ` (after the ₹${st.fee} fee)` : ""}.`);
  const s = await ewaSettings(tenantId);
  const r = await prisma.ewaRequest.create({
    data: { tenantId, employeeId, year: st.year, month: st.month, amount: amt, fee: st.fee, earnedAtRequest: st.quote!.earned, availableAtRequest: st.quote!.available },
  });
  await audit(tenantId, actor, "CREATE", "EwaRequest", r.id, `Requested ₹${amt} of earned pay for ${period(st.year, st.month)}`);
  if (!s.needsApproval) {
    const paid = await payEwa(tenantId, r.id, `AUTO-${r.id.slice(-6).toUpperCase()}`, { userId: null, label: "Automatic" });
    return paid.ok ? { ok: true, id: r.id, paid: true } : paid;
  }
  await tellAdmins(tenantId, "payroll.ewa.manage", "Early pay request", `₹${amt.toLocaleString("en-IN")} requested for ${period(st.year, st.month)}.`, "/payroll/early-pay");
  return { ok: true, id: r.id, paid: false };
}

/** Pay a request: record the transfer and add its recovery to the month's payroll. */
export async function payEwa(tenantId: string, id: string, reference: string, actor: PayActor): Promise<PayResult> {
  const r = await prisma.ewaRequest.findFirst({ where: { id, tenantId } });
  if (!r) return fail("That request was not found.");
  if (r.status !== "REQUESTED") return fail(`That request is ${r.status.toLowerCase()}.`);
  if (!reference.trim()) return fail("Enter the bank reference for the transfer.");
  if (await monthClosed(r.employeeId, r.year, r.month)) return fail(`${period(r.year, r.month)} payroll is finalised; it can no longer be recovered this month.`);
  await prisma.$transaction(async (tx) => {
    const adhocId = await upsertDeduction(tx, { employeeId: r.employeeId, year: r.year, month: r.month, name: "Early pay recovery", amount: n(r.amount) + n(r.fee), sourceType: PAY_SOURCES.EWA, sourceId: r.id, createdBy: actor.userId });
    await tx.ewaRequest.update({ where: { id }, data: { status: "PAID", paidAt: new Date(), paidReference: reference.trim(), decidedById: actor.userId, decidedAt: new Date(), adhocTransactionId: adhocId } });
    await audit(tenantId, actor, "APPROVE", "EwaRequest", id, `Paid ₹${n(r.amount)} early (ref ${reference.trim()}); recovered in ${period(r.year, r.month)} payroll`, tx);
  });
  const emp = await prisma.employee.findUnique({ where: { id: r.employeeId }, select: { userId: true } });
  if (emp?.userId) await notify({ tenantId, userIds: [emp.userId], kind: "PAYROLL", title: "Early pay sent", body: `₹${n(r.amount).toLocaleString("en-IN")} is on its way. It comes off your ${period(r.year, r.month)} salary.`, link: "/finances/early-pay" });
  return { ok: true };
}

export async function rejectEwa(tenantId: string, id: string, reason: string, actor: PayActor): Promise<PayResult> {
  const r = await prisma.ewaRequest.findFirst({ where: { id, tenantId } });
  if (!r) return fail("That request was not found.");
  if (r.status !== "REQUESTED") return fail(`That request is ${r.status.toLowerCase()}.`);
  if (!reason.trim()) return fail("Give a reason.");
  await prisma.ewaRequest.update({ where: { id }, data: { status: "REJECTED", rejectReason: reason.trim(), decidedById: actor.userId, decidedAt: new Date() } });
  await audit(tenantId, actor, "REJECT", "EwaRequest", id, `Declined early pay: ${reason.trim()}`);
  const emp = await prisma.employee.findUnique({ where: { id: r.employeeId }, select: { userId: true } });
  if (emp?.userId) await notify({ tenantId, userIds: [emp.userId], kind: "PAYROLL", title: "Early pay declined", body: reason.trim(), link: "/finances/early-pay" });
  return { ok: true };
}

export async function cancelEwa(tenantId: string, employeeId: string, id: string, actor: PayActor): Promise<PayResult> {
  const r = await prisma.ewaRequest.findFirst({ where: { id, tenantId, employeeId } });
  if (!r) return fail("That request was not found.");
  if (r.status !== "REQUESTED") return fail("Only a request not yet paid can be cancelled.");
  await prisma.ewaRequest.update({ where: { id }, data: { status: "CANCELLED", decidedAt: new Date() } });
  await audit(tenantId, actor, "UPDATE", "EwaRequest", id, "Cancelled an early pay request");
  return { ok: true };
}

// =====================================================================================
//  Pay splits and savings goals
// =====================================================================================

export interface SplitInput { id?: string | null; bankAccountId: string; label: string; kind: "FIXED" | "PERCENT"; value: number; goalAmount?: number | null; priority?: number }

export async function addSecondaryAccount(tenantId: string, employeeId: string, input: { bankName: string; accountNumber: string; ifsc: string; accountHolder?: string | null }, actor: PayActor): Promise<PayResult<{ id: string }>> {
  const emp = await prisma.employee.findFirst({ where: { id: employeeId, tenantId }, select: { id: true } });
  if (!emp) return fail("Employee not found.");
  const acct = input.accountNumber.replace(/\s+/g, "");
  if (!/^\d{9,18}$/.test(acct)) return fail("An account number is 9–18 digits.");
  const ifsc = input.ifsc.trim().toUpperCase();
  if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)) return fail("IFSC must be 4 letters, 0, then 6 characters.");
  if (!input.bankName.trim()) return fail("Enter the bank's name.");
  if (await prisma.employeeBankAccount.findFirst({ where: { employeeId, accountNumber: acct, ifsc } })) return fail("That account is already on file.");
  const a = await prisma.employeeBankAccount.create({ data: { employeeId, bankName: input.bankName.trim(), accountNumber: acct, ifsc, accountHolder: input.accountHolder?.trim() || null, isPrimary: false } });
  await audit(tenantId, actor, "CREATE", "EmployeeBankAccount", a.id, `Added a savings account ending ${acct.slice(-4)} (to be verified by payroll)`);
  return { ok: true, id: a.id };
}

export async function saveSplit(tenantId: string, employeeId: string, input: SplitInput, actor: PayActor): Promise<PayResult<{ id: string }>> {
  if (!input.label.trim()) return fail("Name the split (e.g. Emergency fund).");
  const acct = await prisma.employeeBankAccount.findFirst({ where: { id: input.bankAccountId, employeeId, employee: { tenantId } } });
  if (!acct) return fail("Choose one of your bank accounts.");
  if (acct.isPrimary) return fail("Pay splits go to accounts other than your main one; the rest goes there anyway.");
  if (input.goalAmount != null && !(input.goalAmount > 0)) return fail("A goal must be above zero.");
  const others = await prisma.paySplit.findMany({ where: { tenantId, employeeId, isActive: true, ...(input.id ? { id: { not: input.id } } : {}) } });
  const problem = checkSplits([...others.map((o) => ({ kind: o.kind, value: n(o.value) })), { kind: input.kind, value: input.value }]);
  if (problem) return fail(problem);
  const data = { bankAccountId: acct.id, label: input.label.trim(), kind: input.kind, value: input.value, goalAmount: input.goalAmount ?? null, priority: input.priority ?? 1, isActive: true };
  if (input.id) {
    const ex = await prisma.paySplit.findFirst({ where: { id: input.id, tenantId, employeeId } });
    if (!ex) return fail("That split was not found.");
    await prisma.paySplit.update({ where: { id: ex.id }, data });
    await audit(tenantId, actor, "UPDATE", "PaySplit", ex.id, `Changed pay split "${data.label}"`);
    return { ok: true, id: ex.id };
  }
  const s = await prisma.paySplit.create({ data: { tenantId, employeeId, ...data } });
  await audit(tenantId, actor, "CREATE", "PaySplit", s.id, `Added pay split "${data.label}" (${input.kind === "FIXED" ? `₹${input.value}` : `${input.value}%`})`);
  return { ok: true, id: s.id };
}

export async function removeSplit(tenantId: string, employeeId: string, id: string, actor: PayActor): Promise<PayResult> {
  const s = await prisma.paySplit.findFirst({ where: { id, tenantId, employeeId } });
  if (!s) return fail("That split was not found.");
  await prisma.paySplit.update({ where: { id }, data: { isActive: false } });
  await audit(tenantId, actor, "DELETE", "PaySplit", id, `Stopped pay split "${s.label}"`);
  return { ok: true };
}

export interface AllocationSnapshot { splitId: string | null; label: string; amount: number; bankName: string | null; accountNumber: string | null; ifsc: string | null; verified: boolean }

/**
 * How a transfer is divided: each active split to a verified account
 * (an unverified account is skipped, so its share stays in the main
 * account until payroll verifies it), the rest to the primary account.
 */
export async function allocationsFor(employeeId: string, amount: number, primary: { bankName: string | null; accountNumber: string | null; ifsc: string | null; verified: boolean }): Promise<AllocationSnapshot[] | null> {
  const splits = await prisma.paySplit.findMany({ where: { employeeId, isActive: true, bankAccount: { isVerified: true } }, include: { bankAccount: true } });
  if (!splits.length) return null;
  const parts = splitPay(amount, splits.map((s) => ({ id: s.id, kind: s.kind, value: n(s.value), priority: s.priority })));
  return parts.map((p) => {
    const s = splits.find((x) => x.id === p.splitId);
    return s
      ? { splitId: s.id, label: s.label, amount: p.amount, bankName: s.bankAccount.bankName, accountNumber: s.bankAccount.accountNumber, ifsc: s.bankAccount.ifsc.toUpperCase(), verified: true }
      : { splitId: null, label: "Main account", amount: p.amount, ...primary };
  });
}

/** Each split with what has reached it so far (from transfers marked paid). */
export async function splitProgress(tenantId: string, employeeId: string) {
  const splits = await prisma.paySplit.findMany({ where: { tenantId, employeeId }, include: { bankAccount: true }, orderBy: [{ isActive: "desc" }, { priority: "asc" }, { createdAt: "asc" }] });
  const paid = await prisma.paymentBatchItem.findMany({ where: { employeeId, status: "PAID", NOT: { allocations: { equals: Prisma.DbNull } } }, select: { allocations: true } });
  const saved = new Map<string, number>();
  for (const p of paid) for (const a of (p.allocations as unknown as AllocationSnapshot[]) ?? []) if (a.splitId) saved.set(a.splitId, r2((saved.get(a.splitId) ?? 0) + a.amount));
  return splits.map((s) => ({ ...s, saved: saved.get(s.id) ?? 0 }));
}

// =====================================================================================
//  Failed payments: automatic re-send when bank details change
// =====================================================================================

/**
 * After someone's bank details change, re-send any of their salary
 * transfers that the bank returned as failed (last 12 months), to the new
 * account, and tell payroll. Gusto calls this automated payment routing.
 */
export async function rerouteFailedPayments(tenantId: string, employeeId: string, actorUserId: string | null): Promise<{ batches: number }> {
  const since = new Date(Date.now() - 365 * DAY);
  const runs = await prisma.payrollRun.findMany({ where: { tenantId, status: "FINALIZED", rolledBackAt: null, finalizedAt: { gte: since }, paymentBatches: { some: { items: { some: { employeeId, status: "FAILED" } } } } }, select: { id: true, year: true, month: true } });
  let batches = 0;
  for (const run of runs) {
    const { state } = await runPayoutSummary(run.id);
    if (!state.failed.some((p) => p.employeeId === employeeId)) continue;
    const r = await createPaymentBatch({ tenantId, runId: run.id, mode: "FAILED", employeeIds: [employeeId], note: "Automatic re-send: bank details changed", byUserId: actorUserId ?? "system" });
    if (r.ok) {
      batches++;
      await audit(tenantId, { userId: actorUserId, label: "Automatic" }, "CREATE", "PaymentBatch", r.batchId ?? null, `Re-sent a failed ${period(run.year, run.month)} salary transfer to the new bank account`);
      await tellAdmins(tenantId, PAYROLL_ADMIN, "Failed salary re-sent to new account", `A ${period(run.year, run.month)} transfer that failed is in a new batch for the updated bank account. Upload it to the bank.`, `/payroll/runs/${run.id}/payouts`);
    }
  }
  return { batches };
}

// =====================================================================================
//  Garnishments
// =====================================================================================

export interface GarnishmentInput {
  id?: string | null; employeeId: string; kind: GarnishmentKindKey; authority: string; caseNumber: string; orderDate: Date;
  payeeName: string; payeeDetails?: string | null; totalAmount?: number | null; monthlyAmount?: number | null; percentOfNet?: number | null;
  priority?: number; startYear: number; startMonth: number; notes?: string | null;
}

export async function saveGarnishment(tenantId: string, input: GarnishmentInput, actor: PayActor): Promise<PayResult<{ id: string }>> {
  const emp = await prisma.employee.findFirst({ where: { id: input.employeeId, tenantId }, select: { id: true, firstName: true, lastName: true, displayName: true } });
  if (!emp) return fail("Choose the employee.");
  if (!input.authority.trim() || !input.caseNumber.trim() || !input.payeeName.trim()) return fail("Enter the authority, case number and who is paid.");
  if ((input.monthlyAmount == null) === (input.percentOfNet == null)) return fail("Give the instalment as either a fixed amount or a % of net pay.");
  if (input.monthlyAmount != null && !(input.monthlyAmount > 0)) return fail("The instalment must be above zero.");
  if (input.percentOfNet != null && !(input.percentOfNet > 0 && input.percentOfNet <= 100)) return fail("The % of net pay is 1–100.");
  if (input.kind !== "MAINTENANCE" && !(input.totalAmount && input.totalAmount > 0)) return fail("Enter the decree amount to recover.");
  if (input.totalAmount != null && !(input.totalAmount > 0)) return fail("The decree amount must be above zero.");
  if (!(input.startMonth >= 1 && input.startMonth <= 12 && input.startYear >= 2000)) return fail("Choose the first payroll month.");
  const data = {
    employeeId: emp.id, kind: input.kind, authority: input.authority.trim(), caseNumber: input.caseNumber.trim(), orderDate: input.orderDate,
    payeeName: input.payeeName.trim(), payeeDetails: input.payeeDetails?.trim() || null, totalAmount: input.totalAmount ?? null,
    monthlyAmount: input.monthlyAmount ?? null, percentOfNet: input.percentOfNet ?? null, priority: input.priority ?? 1,
    startYear: input.startYear, startMonth: input.startMonth, notes: input.notes?.trim() || null,
  };
  if (input.id) {
    const ex = await prisma.garnishment.findFirst({ where: { id: input.id, tenantId } });
    if (!ex) return fail("That order was not found.");
    await prisma.garnishment.update({ where: { id: ex.id }, data });
    await audit(tenantId, actor, "UPDATE", "Garnishment", ex.id, `Updated order ${data.caseNumber} for ${nameOf(emp)}`);
    return { ok: true, id: ex.id };
  }
  const g = await prisma.garnishment.create({ data: { tenantId, ...data, createdById: actor.userId } });
  await audit(tenantId, actor, "CREATE", "Garnishment", g.id, `Recorded ${input.kind.toLowerCase()} order ${data.caseNumber} (${data.authority}) against ${nameOf(emp)}`);
  return { ok: true, id: g.id };
}

export async function setGarnishmentStatus(tenantId: string, id: string, status: "ACTIVE" | "SUSPENDED" | "WITHDRAWN", actor: PayActor): Promise<PayResult> {
  const g = await prisma.garnishment.findFirst({ where: { id, tenantId } });
  if (!g) return fail("That order was not found.");
  if (g.status === "COMPLETED") return fail("This order is fully recovered.");
  await prisma.$transaction(async (tx) => {
    await tx.garnishment.update({ where: { id }, data: { status } });
    // Stopping an order removes this month's deduction if payroll has not used it yet.
    if (status !== "ACTIVE") await tx.adhocTransaction.deleteMany({ where: { sourceType: PAY_SOURCES.GARNISHMENT, sourceId: id, isProcessed: false } });
    await audit(tenantId, actor, "UPDATE", "Garnishment", id, `Order ${g.caseNumber} is now ${status.toLowerCase()}`, tx);
  });
  return { ok: true };
}

/** Recovered so far: deductions in finalised months. */
async function recovered(garnishmentId: string): Promise<number> {
  const rows = await prisma.garnishmentDeduction.findMany({ where: { garnishmentId }, select: { amount: true, adhocTransactionId: true } });
  if (!rows.length) return 0;
  const processed = await prisma.adhocTransaction.findMany({ where: { id: { in: rows.map((r) => r.adhocTransactionId).filter((x): x is string => !!x) }, isProcessed: true }, select: { id: true } });
  const done = new Set(processed.map((p) => p.id));
  return r2(rows.filter((r) => r.adhocTransactionId && done.has(r.adhocTransactionId)).reduce((a, r) => a + n(r.amount), 0));
}

export interface ApplyResult { garnishments: number; capped: number; gifts: number; skipped: number }

/**
 * Put this month's garnishment instalments and charity gifts into payroll
 * as deductions (run before calculating the month; re-running replaces
 * them). People whose month is already finalised are skipped. Orders
 * fully recovered by finalised months are marked complete.
 */
export async function applyMonthlyDeductions(tenantId: string, year: number, month: number, actor: PayActor): Promise<ApplyResult> {
  const out: ApplyResult = { garnishments: 0, capped: 0, gifts: 0, skipped: 0 };
  const ym = year * 12 + month;
  // ---- Garnishments, per employee (the legal limit is shared by their orders) ----
  const orders = await prisma.garnishment.findMany({ where: { tenantId, status: "ACTIVE" } });
  const byEmp = new Map<string, typeof orders>();
  for (const o of orders) if (o.startYear * 12 + o.startMonth <= ym) byEmp.set(o.employeeId, [...(byEmp.get(o.employeeId) ?? []), o]);
  for (const [employeeId, list] of byEmp) {
    if (await monthClosed(employeeId, year, month)) { out.skipped++; continue; }
    const ref = await referenceNet(employeeId);
    if (!ref) { out.skipped++; continue; }
    const rem = new Map<string, number | null>();
    for (const o of list) {
      const done = await recovered(o.id);
      if (o.totalAmount !== null && done >= n(o.totalAmount)) { await prisma.garnishment.update({ where: { id: o.id }, data: { status: "COMPLETED" } }); continue; }
      rem.set(o.id, o.totalAmount === null ? null : r2(n(o.totalAmount) - done));
    }
    const live = list.filter((o) => rem.has(o.id));
    const takes = garnishmentTakes(ref.net, live.map((o) => ({ id: o.id, kind: o.kind, priority: o.priority, monthlyAmount: o.monthlyAmount === null ? null : n(o.monthlyAmount), percentOfNet: o.percentOfNet === null ? null : n(o.percentOfNet), remaining: rem.get(o.id) ?? null })));
    for (const t of takes) {
      const o = live.find((x) => x.id === t.id)!;
      await prisma.$transaction(async (tx) => {
        const adhocId = await upsertDeduction(tx, { employeeId, year, month, name: `Court order ${o.caseNumber}`, amount: t.amount, sourceType: PAY_SOURCES.GARNISHMENT, sourceId: o.id, createdBy: actor.userId });
        await tx.garnishmentDeduction.upsert({
          where: { garnishmentId_year_month: { garnishmentId: o.id, year, month } },
          create: { tenantId, garnishmentId: o.id, year, month, amount: t.amount, referenceNet: ref.net, attachableLimit: attachableLimit(ref.net, o.kind), capped: t.capped, adhocTransactionId: adhocId },
          update: { amount: t.amount, referenceNet: ref.net, attachableLimit: attachableLimit(ref.net, o.kind), capped: t.capped, adhocTransactionId: adhocId },
        });
      });
      out.garnishments++;
      if (t.capped) out.capped++;
    }
  }
  // ---- Payroll giving ----
  const gs = await givingSettings(tenantId);
  if (gs.enabled) {
    const pledges = await prisma.givingPledge.findMany({ where: { tenantId, status: "ACTIVE" }, include: { charity: true } });
    const matchUsed = new Map<string, number>();
    for (const p of pledges.filter((x) => x.startYear * 12 + x.startMonth <= ym && x.charity.isActive)) {
      if (await monthClosed(p.employeeId, year, month)) { out.skipped++; continue; }
      const cap = n(gs.matchCapMonthly);
      const used = matchUsed.get(p.employeeId) ?? 0;
      const match = givingMatch(n(p.monthlyAmount), gs.matchPct, cap > 0 ? Math.max(0, cap - used) : null);
      matchUsed.set(p.employeeId, used + match);
      await prisma.$transaction(async (tx) => {
        const adhocId = await upsertDeduction(tx, { employeeId: p.employeeId, year, month, name: `Donation: ${p.charity.name}`, amount: n(p.monthlyAmount), sourceType: PAY_SOURCES.GIVING, sourceId: p.id, createdBy: actor.userId });
        await tx.givingContribution.upsert({
          where: { pledgeId_year_month: { pledgeId: p.id, year, month } },
          create: { tenantId, pledgeId: p.id, employeeId: p.employeeId, charityId: p.charityId, year, month, amount: n(p.monthlyAmount), matchAmount: match, adhocTransactionId: adhocId },
          update: { amount: n(p.monthlyAmount), matchAmount: match, adhocTransactionId: adhocId },
        });
      });
      out.gifts++;
    }
  }
  await audit(tenantId, actor, "UPDATE", "PayrollMonth", null, `Applied ${period(year, month)} deductions: ${out.garnishments} court order instalment(s) (${out.capped} capped by law), ${out.gifts} gift(s)`);
  return out;
}

export async function remitGarnishmentDeductions(tenantId: string, ids: string[], reference: string, actor: PayActor): Promise<PayResult<{ count: number }>> {
  if (!reference.trim()) return fail("Enter the payment reference.");
  const rows = await prisma.garnishmentDeduction.findMany({ where: { id: { in: ids }, tenantId, remittedAt: null } });
  const processed = await prisma.adhocTransaction.findMany({ where: { id: { in: rows.map((r) => r.adhocTransactionId).filter((x): x is string => !!x) }, isProcessed: true }, select: { id: true } });
  const ok = new Set(processed.map((p) => p.id));
  const ready = rows.filter((r) => r.adhocTransactionId && ok.has(r.adhocTransactionId));
  if (!ready.length) return fail("Only amounts deducted in a finalised payroll can be marked paid over.");
  await prisma.garnishmentDeduction.updateMany({ where: { id: { in: ready.map((r) => r.id) } }, data: { remittedAt: new Date(), remittanceRef: reference.trim() } });
  await audit(tenantId, actor, "UPDATE", "GarnishmentDeduction", null, `Paid over ${ready.length} court order deduction(s), ref ${reference.trim()}`);
  return { ok: true, count: ready.length };
}

// =====================================================================================
//  Payroll giving
// =====================================================================================

export async function givingSettings(tenantId: string) {
  return prisma.givingSettings.upsert({ where: { tenantId }, create: { tenantId }, update: {} });
}

export async function saveGivingSettings(tenantId: string, input: { enabled: boolean; matchPct: number; matchCapMonthly: number }, actor: PayActor): Promise<PayResult> {
  if (!(Number.isInteger(input.matchPct) && input.matchPct >= 0 && input.matchPct <= 200)) return fail("The match is 0–200%.");
  if (!(input.matchCapMonthly >= 0)) return fail("The cap cannot be negative.");
  await givingSettings(tenantId);
  await prisma.givingSettings.update({ where: { tenantId }, data: input });
  await audit(tenantId, actor, "UPDATE", "GivingSettings", null, `Payroll giving ${input.enabled ? "on" : "off"}, match ${input.matchPct}%`);
  return { ok: true };
}

export async function saveCharity(tenantId: string, input: { id?: string | null; name: string; registrationNo?: string | null; pan?: string | null; has80G: boolean; isActive?: boolean }, actor: PayActor): Promise<PayResult<{ id: string }>> {
  if (!input.name.trim()) return fail("Enter the charity's name.");
  if (input.pan && !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(input.pan.toUpperCase())) return fail("PAN must be 5 letters, 4 digits, 1 letter.");
  const data = { name: input.name.trim(), registrationNo: input.registrationNo?.trim() || null, pan: input.pan?.toUpperCase() || null, has80G: input.has80G, isActive: input.isActive ?? true };
  const clash = await prisma.charity.findFirst({ where: { tenantId, name: data.name, ...(input.id ? { id: { not: input.id } } : {}) } });
  if (clash) return fail("A charity with that name is already listed.");
  if (input.id) {
    const ex = await prisma.charity.findFirst({ where: { id: input.id, tenantId } });
    if (!ex) return fail("That charity was not found.");
    await prisma.charity.update({ where: { id: ex.id }, data });
    await audit(tenantId, actor, "UPDATE", "Charity", ex.id, `Updated charity ${data.name}`);
    return { ok: true, id: ex.id };
  }
  const c = await prisma.charity.create({ data: { tenantId, ...data } });
  await audit(tenantId, actor, "CREATE", "Charity", c.id, `Listed charity ${data.name}`);
  return { ok: true, id: c.id };
}

export async function pledge(tenantId: string, employeeId: string, input: { charityId: string; monthlyAmount: number }, actor: PayActor, now = new Date()): Promise<PayResult<{ id: string }>> {
  const gs = await givingSettings(tenantId);
  if (!gs.enabled) return fail("Payroll giving is not switched on for your company.");
  const c = await prisma.charity.findFirst({ where: { id: input.charityId, tenantId, isActive: true } });
  if (!c) return fail("Choose one of the listed charities.");
  if (!(input.monthlyAmount >= 50 && input.monthlyAmount <= 500_000)) return fail("Give ₹50–₹5,00,000 a month.");
  if (await prisma.givingPledge.findFirst({ where: { tenantId, employeeId, charityId: c.id, status: "ACTIVE" } })) return fail(`You already give to ${c.name}; stop that gift to change the amount.`);
  const { year, month } = ymOf(now);
  // Starts this month unless this month's payroll is already finalised.
  const closed = await monthClosed(employeeId, year, month);
  const start = closed ? (month === 12 ? { y: year + 1, m: 1 } : { y: year, m: month + 1 }) : { y: year, m: month };
  const p = await prisma.givingPledge.create({ data: { tenantId, employeeId, charityId: c.id, monthlyAmount: Math.round(input.monthlyAmount * 100) / 100, startYear: start.y, startMonth: start.m } });
  await audit(tenantId, actor, "CREATE", "GivingPledge", p.id, `Pledged ₹${input.monthlyAmount} a month to ${c.name} from ${period(start.y, start.m)}`);
  return { ok: true, id: p.id };
}

export async function stopPledge(tenantId: string, employeeId: string, id: string, actor: PayActor): Promise<PayResult> {
  const p = await prisma.givingPledge.findFirst({ where: { id, tenantId, employeeId, status: "ACTIVE" }, include: { charity: true } });
  if (!p) return fail("That gift was not found.");
  await prisma.$transaction(async (tx) => {
    await tx.givingPledge.update({ where: { id }, data: { status: "STOPPED", stoppedAt: new Date() } });
    await tx.adhocTransaction.deleteMany({ where: { sourceType: PAY_SOURCES.GIVING, sourceId: id, isProcessed: false } });
    await tx.givingContribution.deleteMany({ where: { pledgeId: id, adhocTransactionId: null } });
    await audit(tenantId, actor, "UPDATE", "GivingPledge", id, `Stopped giving to ${p.charity.name}`, tx);
  });
  return { ok: true };
}

/** An employee's gifts in a financial year that were actually deducted (for their 80G claim). */
export async function givingStatement(tenantId: string, employeeId: string, fyStartYear: number) {
  const rows = await prisma.givingContribution.findMany({
    where: { tenantId, employeeId, OR: [{ year: fyStartYear, month: { gte: 4 } }, { year: fyStartYear + 1, month: { lte: 3 } }] },
    include: { charity: true }, orderBy: [{ year: "asc" }, { month: "asc" }],
  });
  const processed = new Set((await prisma.adhocTransaction.findMany({ where: { id: { in: rows.map((r) => r.adhocTransactionId).filter((x): x is string => !!x) }, isProcessed: true }, select: { id: true } })).map((a) => a.id));
  const given = rows.filter((r) => r.adhocTransactionId && processed.has(r.adhocTransactionId));
  return { rows: given, total: r2(given.reduce((a, r) => a + n(r.amount), 0)), matched: r2(given.reduce((a, r) => a + n(r.matchAmount), 0)) };
}

// =====================================================================================
//  The cash check ("safe to pay")
// =====================================================================================

export async function recordCashPosition(tenantId: string, input: { bankBalance: number; upcomingBills: number; note?: string | null }, actor: PayActor): Promise<PayResult> {
  if (!(input.bankBalance >= 0) || !(input.upcomingBills >= 0)) return fail("Amounts cannot be negative.");
  await prisma.cashPosition.create({ data: { tenantId, asOf: new Date(), bankBalance: input.bankBalance, upcomingBills: input.upcomingBills, note: input.note?.trim() || null, enteredById: actor.userId } });
  await audit(tenantId, actor, "CREATE", "CashPosition", null, `Recorded cash on hand ₹${input.bankBalance.toLocaleString("en-IN")}, bills due ₹${input.upcomingBills.toLocaleString("en-IN")}`);
  return { ok: true };
}

/** Bank and cash accounts' balance in the books (opening plus posted lines). */
async function ledgerBank(tenantId: string): Promise<number | null> {
  const banks = await prisma.account.findMany({ where: { tenantId, isBankAccount: true }, select: { id: true, openingBalance: true } });
  if (!banks.length) return null;
  const sums = await prisma.ledgerLine.groupBy({ by: ["accountId"], where: { accountId: { in: banks.map((b) => b.id) } }, _sum: { debit: true, credit: true } });
  return r2(banks.reduce((a, b) => { const s = sums.find((x) => x.accountId === b.id); return a + n(b.openingBalance) + n(s?._sum.debit) - n(s?._sum.credit); }, 0));
}

export interface CashCheck {
  balance: number | null; balanceSource: "ENTERED" | "LEDGER" | null; asOf: Date | null; bills: number;
  need: number; needSource: "RUN" | "AVERAGE" | null; year: number; month: number;
  status: SafeToPay | null; cover: number | null; shortfall: number;
}

/**
 * Can this month's payroll be paid? The cash on hand (the latest figure
 * entered, else the books' bank balance) less bills due, against what the
 * payroll costs: the month's calculated runs (gross pay — net to employees
 * plus deductions to remit — and the employer's contributions), or the
 * average of the last three finalised months while the run is not ready.
 */
export async function cashCheck(tenantId: string, now = new Date()): Promise<CashCheck> {
  const { year, month } = ymOf(now);
  const latest = await prisma.cashPosition.findFirst({ where: { tenantId }, orderBy: { asOf: "desc" } });
  const ledger = latest ? null : await ledgerBank(tenantId);
  const balance = latest ? n(latest.bankBalance) : ledger;
  const bills = latest ? n(latest.upcomingBills) : 0;
  // Cash out = gross pay (net to employees + deductions to remit) + the employer's own contributions.
  const current = await prisma.payrollRun.findMany({ where: { tenantId, year, month, type: "REGULAR", status: { in: ["IN_PROGRESS", "PENDING_APPROVAL", "LOCKED"] } }, select: { totalGross: true, totalEmployerCost: true } });
  let need = current.reduce((a, r) => a + n(r.totalGross) + n(r.totalEmployerCost), 0);
  let needSource: CashCheck["needSource"] = current.length && need > 0 ? "RUN" : null;
  if (!needSource) {
    const last = await prisma.payrollRun.groupBy({ by: ["year", "month"], where: { tenantId, type: "REGULAR", status: "FINALIZED", rolledBackAt: null }, _sum: { totalGross: true, totalEmployerCost: true }, orderBy: [{ year: "desc" }, { month: "desc" }], take: 3 });
    if (last.length) { need = r2(last.reduce((a, r) => a + n(r._sum.totalGross) + n(r._sum.totalEmployerCost), 0) / last.length); needSource = "AVERAGE"; }
  }
  const verdict = balance === null || !needSource ? null : safeToPay(balance, bills, need);
  return { balance, balanceSource: latest ? "ENTERED" : ledger !== null ? "LEDGER" : null, asOf: latest?.asOf ?? null, bills, need: r2(need), needSource, year, month, status: verdict?.status ?? null, cover: verdict?.cover ?? null, shortfall: verdict?.shortfall ?? 0 };
}

// =====================================================================================
//  Payroll on autopilot
// =====================================================================================

export async function autopilotSettings(tenantId: string) {
  return prisma.payrollAutopilot.upsert({ where: { tenantId }, create: { tenantId }, update: {} });
}

export async function saveAutopilot(tenantId: string, input: { enabled: boolean; daysBefore: number; noticeHours: number }, actor: PayActor): Promise<PayResult> {
  if (!(Number.isInteger(input.daysBefore) && input.daysBefore >= 1 && input.daysBefore <= 10)) return fail("Submit 1–10 days before the pay date.");
  if (!(Number.isInteger(input.noticeHours) && input.noticeHours >= 4 && input.noticeHours <= 72)) return fail("Give 4–72 hours' notice.");
  if (input.enabled && !actor.userId) return fail("Autopilot needs a person to finalise in the name of.");
  await autopilotSettings(tenantId);
  await prisma.payrollAutopilot.update({ where: { tenantId }, data: { ...input, ...(input.enabled ? { enabledById: actor.userId, enabledAt: new Date() } : {}) } });
  await audit(tenantId, actor, "UPDATE", "PayrollAutopilot", null, `Payroll autopilot ${input.enabled ? `on: submits ${input.daysBefore} day(s) before pay day after ${input.noticeHours} h notice` : "off"}`);
  return { ok: true };
}

/** What stops a run from going through on its own (empty = ready). */
export async function autopilotPreflight(tenantId: string, runId: string): Promise<string[]> {
  const run = await prisma.payrollRun.findFirst({ where: { id: runId, tenantId }, include: { lines: { select: { employeeId: true, payAction: true } } } });
  if (!run) return ["Payroll run not found."];
  const reasons: string[] = [];
  const rule = await prisma.payrollApprovalRule.findFirst({ where: { payGroupId: run.payGroupId, action: "LOCK_PAYROLL", isActive: true } });
  if (rule) reasons.push("Lock approvals are on for this pay group (autopilot needs them off, like Gusto).");
  const paid = run.lines.filter((l) => l.payAction === "PROCESS_AS_SALARY").map((l) => l.employeeId);
  if (!paid.length) reasons.push("Nobody is in the run.");
  const withBank = new Set((await prisma.employeeBankAccount.findMany({ where: { employeeId: { in: paid }, isPrimary: true }, select: { employeeId: true } })).map((a) => a.employeeId));
  const missing = paid.filter((id) => !withBank.has(id)).length;
  if (missing) reasons.push(`${missing} employee(s) have no bank account for direct deposit.`);
  const gate = await opsLockGate(tenantId, runId);
  if (gate) reasons.push(gate);
  const cash = await cashCheck(tenantId);
  if (cash.status === "LOW") reasons.push(`Cash check is low: ₹${cash.shortfall.toLocaleString("en-IN")} short of this payroll.`);
  return reasons;
}

/**
 * The daily autopilot pass. From `daysBefore` days ahead of the pay date it
 * prepares the month's run (creates, calculates), checks it, and schedules
 * submission after the notice period, telling payroll admins (who can
 * cancel). When the notice is up it re-checks, recalculates, locks and
 * finalises in the name of whoever switched autopilot on. Anything that
 * blocks it is reported, and the month is left for a person.
 */
export async function runAutopilot(tenantId: string, now = new Date()): Promise<{ scheduled: number; submitted: number; blocked: number }> {
  const s = await autopilotSettings(tenantId);
  const out = { scheduled: 0, submitted: 0, blocked: 0 };
  if (!s.enabled || !s.enabledById) return out;
  const { year, month } = ymOf(now);
  const groups = await prisma.payGroup.findMany({ where: { tenantId }, select: { id: true, name: true } });
  for (const g of groups) {
    const runId = await createRun({ tenantId, payGroupId: g.id, year, month });
    const run = await prisma.payrollRun.findUniqueOrThrow({ where: { id: runId }, include: { autopilot: true } });
    if (run.status === "FINALIZED" || run.autopilot?.status === "CANCELLED" || run.autopilot?.status === "SUBMITTED") continue;
    const payDate = run.payDate ?? run.periodEnd;
    const due = new Date(payDate.getTime() - s.daysBefore * DAY);
    if (now < new Date(due.getTime() - s.noticeHours * 3_600_000)) continue;
    if (!run.autopilot || run.autopilot.status === "BLOCKED") {
      if (run.status === "DRAFT" || run.status === "IN_PROGRESS") await calculateRun(runId);
      const reasons = await autopilotPreflight(tenantId, runId);
      if (reasons.length) {
        const changed = run.autopilot?.reasons.join("|") !== reasons.join("|");
        await prisma.payrollAutopilotRun.upsert({ where: { runId }, create: { tenantId, runId, status: "BLOCKED", reasons }, update: { status: "BLOCKED", reasons } });
        if (changed) await tellAdmins(tenantId, PAYROLL_ADMIN, `Autopilot can't run ${g.name} ${period(year, month)} payroll`, reasons.join(" "), `/payroll/runs/${runId}`, true);
        out.blocked++;
        continue;
      }
      const at = new Date(Math.max(now.getTime() + s.noticeHours * 3_600_000, due.getTime()));
      await prisma.payrollAutopilotRun.upsert({ where: { runId }, create: { tenantId, runId, status: "SCHEDULED", scheduledFor: at, reasons: [] }, update: { status: "SCHEDULED", scheduledFor: at, reasons: [] } });
      await tellAdmins(tenantId, PAYROLL_ADMIN, `${g.name} ${period(year, month)} payroll submits itself on ${ist(at).toISOString().slice(0, 16).replace("T", " ")} IST`, "Check it now; cancel autopilot for this month to run it by hand.", `/payroll/autopilot`, true);
      out.scheduled++;
      continue;
    }
    if (run.autopilot.status === "SCHEDULED" && run.autopilot.scheduledFor && run.autopilot.scheduledFor <= now) {
      if (run.status !== "LOCKED") await calculateRun(runId);
      const reasons = await autopilotPreflight(tenantId, runId);
      if (reasons.length) {
        await prisma.payrollAutopilotRun.update({ where: { runId }, data: { status: "BLOCKED", reasons } });
        await tellAdmins(tenantId, PAYROLL_ADMIN, `Autopilot stopped ${g.name} ${period(year, month)} payroll`, reasons.join(" "), `/payroll/runs/${runId}`, true);
        out.blocked++;
        continue;
      }
      if (run.status !== "LOCKED") await prisma.payrollRun.update({ where: { id: runId }, data: { status: "LOCKED", lockedAt: new Date(), lockedBy: s.enabledById } });
      const fin = await finalizePayrollRun(runId, s.enabledById);
      if (!fin.ok) {
        await prisma.payrollAutopilotRun.update({ where: { runId }, data: { status: "BLOCKED", reasons: [fin.message] } });
        out.blocked++;
        continue;
      }
      await prisma.payrollAutopilotRun.update({ where: { runId }, data: { status: "SUBMITTED", submittedAt: new Date() } });
      await audit(tenantId, { userId: s.enabledById }, "APPROVE", "PayrollRun", runId, `Autopilot finalised ${g.name} ${period(year, month)} payroll`);
      await tellAdmins(tenantId, PAYROLL_ADMIN, `${g.name} ${period(year, month)} payroll finalised by autopilot`, fin.message, `/payroll/runs/${runId}`, true);
      out.submitted++;
    }
  }
  return out;
}

export async function cancelAutopilotRun(tenantId: string, runId: string, actor: PayActor): Promise<PayResult> {
  const a = await prisma.payrollAutopilotRun.findFirst({ where: { runId, tenantId } });
  if (!a || !["SCHEDULED", "BLOCKED"].includes(a.status)) return fail("Nothing is scheduled for that run.");
  await prisma.payrollAutopilotRun.update({ where: { id: a.id }, data: { status: "CANCELLED", cancelledById: actor.userId, cancelledAt: new Date() } });
  await audit(tenantId, actor, "UPDATE", "PayrollAutopilotRun", a.id, "Cancelled autopilot for this month; it will be run by hand");
  return { ok: true };
}

// =====================================================================================
//  Market pay benchmarks
// =====================================================================================

export async function importBenchmarkSurvey(tenantId: string, input: { name: string; source?: string | null; effectiveDate: Date; csv: string }, actor: PayActor): Promise<PayResult<{ id: string; rows: number; errors: string[] }>> {
  if (!input.name.trim()) return fail("Name the survey.");
  const { rows, errors } = parseBenchmarkCsv(input.csv);
  if (!rows.length) return fail(errors.length ? `No usable rows. ${errors.slice(0, 3).join(" ")}` : "Paste the survey rows: title, city, p25, p50, p75, p90.");
  const s = await prisma.$transaction(async (tx) => {
    await tx.payBenchmarkSurvey.updateMany({ where: { tenantId, isActive: true }, data: { isActive: false } });
    const survey = await tx.payBenchmarkSurvey.create({ data: { tenantId, name: input.name.trim(), source: input.source?.trim() || null, effectiveDate: input.effectiveDate, createdById: actor.userId } });
    await tx.payBenchmarkRate.createMany({ data: rows.map((r) => ({ tenantId, surveyId: survey.id, ...r })) });
    await audit(tenantId, actor, "CREATE", "PayBenchmarkSurvey", survey.id, `Imported pay survey "${survey.name}" (${rows.length} roles${errors.length ? `, ${errors.length} lines skipped` : ""})`, tx);
    return survey;
  });
  return { ok: true, id: s.id, rows: rows.length, errors };
}

export interface BenchmarkLine { employeeId: string; name: string; title: string | null; city: string | null; ctc: number; p25: number; p50: number; p75: number; p90: number; compa: number | null; band: BenchmarkBand }

/** Each employee's annual CTC against the active survey's market range for their role and city. */
export async function benchmarkReport(tenantId: string): Promise<{ survey: { id: string; name: string; effectiveDate: Date } | null; lines: BenchmarkLine[]; unmatched: number }> {
  const survey = await prisma.payBenchmarkSurvey.findFirst({ where: { tenantId, isActive: true }, include: { rates: true }, orderBy: { createdAt: "desc" } });
  if (!survey) return { survey: null, lines: [], unmatched: 0 };
  const emps = await prisma.employee.findMany({ where: { tenantId, status: { in: ["CONFIRMED", "PROBATION", "NOTICE_PERIOD"] } }, select: { id: true, firstName: true, lastName: true, displayName: true, jobTitleName: true, location: { select: { city: true } } } });
  const ctcs = await currentCtcs(tenantId, emps.map((e) => e.id));
  const rates = survey.rates.map((r) => ({ jobTitle: r.jobTitle, city: r.city, p25: n(r.p25), p50: n(r.p50), p75: n(r.p75), p90: n(r.p90) }));
  const lines: BenchmarkLine[] = [];
  let unmatched = 0;
  for (const e of emps) {
    const ctc = ctcs.get(e.id);
    const m = findBenchmark(rates, e.jobTitleName, e.location?.city ?? null);
    if (!ctc || !m) { unmatched++; continue; }
    lines.push({ ...m, employeeId: e.id, name: nameOf(e), title: e.jobTitleName, city: e.location?.city ?? null, ctc, compa: marketCompaRatio(ctc, m.p50), band: benchmarkBand(ctc, m) });
  }
  lines.sort((a, b) => (a.compa ?? 0) - (b.compa ?? 0));
  return { survey: { id: survey.id, name: survey.name, effectiveDate: survey.effectiveDate }, lines, unmatched };
}

/** Market range for one role, for an offer or a revision. */
export async function marketFor(tenantId: string, jobTitle: string, city: string | null) {
  const survey = await prisma.payBenchmarkSurvey.findFirst({ where: { tenantId, isActive: true }, include: { rates: true }, orderBy: { createdAt: "desc" } });
  if (!survey) return null;
  return findBenchmark(survey.rates.map((r) => ({ jobTitle: r.jobTitle, city: r.city, p25: n(r.p25), p50: n(r.p50), p75: n(r.p75), p90: n(r.p90) })), jobTitle, city);
}

// =====================================================================================
//  Employment and income verification
// =====================================================================================

const pinHash = (token: string, pin: string) => createHash("sha256").update(`${token}:${pin}`).digest("hex");

export async function createVerification(tenantId: string, employeeId: string, input: { verifierName: string; verifierEmail?: string | null; purpose: string; scope: "EMPLOYMENT" | "INCOME_BAND" | "INCOME_EXACT"; days: number }, actor: PayActor): Promise<PayResult<{ id: string; token: string; pin: string }>> {
  if (!input.verifierName.trim() || !input.purpose.trim()) return fail("Say who will verify and why.");
  if (input.verifierEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.verifierEmail)) return fail("Enter a valid email address.");
  if (!(Number.isInteger(input.days) && input.days >= 1 && input.days <= 30)) return fail("A verification link lasts 1–30 days.");
  const active = await prisma.employmentVerification.count({ where: { tenantId, employeeId, revokedAt: null, expiresAt: { gt: new Date() } } });
  if (active >= 5) return fail("You have five live verifications; revoke one first.");
  const token = randomBytes(24).toString("base64url");
  const pin = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const v = await prisma.employmentVerification.create({
    data: { tenantId, employeeId, verifierName: input.verifierName.trim(), verifierEmail: input.verifierEmail?.trim().toLowerCase() || null, purpose: input.purpose.trim(), scope: input.scope, token, pinHash: pinHash(token, pin), expiresAt: new Date(Date.now() + input.days * DAY) },
  });
  await audit(tenantId, actor, "CREATE", "EmploymentVerification", v.id, `Shared ${input.scope === "EMPLOYMENT" ? "employment" : input.scope === "INCOME_BAND" ? "employment and income band" : "employment and exact income"} with ${v.verifierName} for ${input.days} day(s)`);
  return { ok: true, id: v.id, token, pin };
}

export async function revokeVerification(tenantId: string, employeeId: string, id: string, actor: PayActor): Promise<PayResult> {
  const v = await prisma.employmentVerification.findFirst({ where: { id, tenantId, employeeId, revokedAt: null } });
  if (!v) return fail("That verification was not found.");
  await prisma.employmentVerification.update({ where: { id }, data: { revokedAt: new Date() } });
  await audit(tenantId, actor, "UPDATE", "EmploymentVerification", id, `Revoked verification for ${v.verifierName}`);
  return { ok: true };
}

export type VerificationOutcome =
  | { ok: true; statement: { company: string; employee: string; employeeNumber: string; status: "CURRENT" | "FORMER"; designation: string | null; joined: Date; left: Date | null; department: string | null; incomeBand: string | null; annualCtc: number | null; lastNetPay: number | null; asOf: Date; verifier: string; purpose: string; reference: string } }
  | { ok: false; message: string; needPin?: boolean };

/**
 * What a verifier sees with the link and PIN. Wrong PINs are counted; five
 * failures revoke the link. Each successful view is logged and counts
 * against the link's limit. Only what the employee chose is shown.
 */
export async function verifyEmployment(token: string, pin: string | null, ip: string | null): Promise<VerificationOutcome> {
  if (!token || token.length < 20) return { ok: false, message: "This verification link is not valid." };
  const v = await prisma.employmentVerification.findUnique({
    where: { token },
    include: { tenant: { select: { name: true } }, employee: { select: { id: true, firstName: true, lastName: true, displayName: true, employeeNumber: true, status: true, dateOfJoining: true, lastWorkingDay: true, jobTitleName: true, department: { select: { name: true } } } }, views: { select: { ok: true } } },
  });
  if (!v || v.revokedAt || v.expiresAt < new Date()) return { ok: false, message: "This verification link has expired or was withdrawn by the employee." };
  if (v.views.filter((x) => x.ok).length >= v.maxViews) return { ok: false, message: "This link has been used the maximum number of times." };
  if (!pin) return { ok: false, message: "Enter the 6-digit PIN the employee gave you.", needPin: true };
  const a = Buffer.from(pinHash(token, pin.trim())), b = Buffer.from(v.pinHash);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    await prisma.employmentVerificationView.create({ data: { verificationId: v.id, ip, ok: false } });
    const bad = v.views.filter((x) => !x.ok).length + 1;
    if (bad >= 5) await prisma.employmentVerification.update({ where: { id: v.id }, data: { revokedAt: new Date() } });
    return { ok: false, message: bad >= 5 ? "Too many wrong PINs; this link is now closed." : "That PIN is not right.", needPin: bad < 5 };
  }
  await prisma.employmentVerificationView.create({ data: { verificationId: v.id, ip, ok: true } });
  const e = v.employee;
  const current = ["CONFIRMED", "PROBATION", "NOTICE_PERIOD", "ONBOARDING"].includes(e.status);
  const ctc = v.scope !== "EMPLOYMENT" && current ? (await currentCtcs(v.tenantId, [e.id])).get(e.id) ?? null : null;
  const ref = v.scope === "INCOME_EXACT" && current ? await referenceNet(e.id) : null;
  await audit(v.tenantId, { userId: null, label: `Verifier: ${v.verifierName}` }, "VIEW", "EmploymentVerification", v.id, `${v.verifierName} viewed the employment verification`);
  return {
    ok: true,
    statement: {
      company: v.tenant.name, employee: nameOf(e), employeeNumber: e.employeeNumber, status: current ? "CURRENT" : "FORMER",
      designation: e.jobTitleName, joined: e.dateOfJoining, left: current ? null : e.lastWorkingDay, department: e.department?.name ?? null,
      incomeBand: v.scope === "INCOME_BAND" && ctc ? incomeBand(ctc) : null,
      annualCtc: v.scope === "INCOME_EXACT" ? ctc : null, lastNetPay: v.scope === "INCOME_EXACT" ? ref?.net ?? null : null,
      asOf: new Date(), verifier: v.verifierName, purpose: v.purpose, reference: v.id.slice(-10).toUpperCase(),
    },
  };
}
