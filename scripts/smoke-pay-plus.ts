/**
 * The Gusto / ADP pay features end to end, through the real actions, pages,
 * public link and payroll:
 * - earned wage access: the quote (earned to date × share, less what is
 *   taken), limits (minimum, count, available, month-end close, notice
 *   period), approval, and recovery as a payroll deduction;
 * - wage garnishments: CPC s.60 limits, maintenance first, idempotent
 *   monthly application, deductions on the real payslip, suspension,
 *   remittance only after payroll, completion when recovered;
 * - payroll giving: pledges, the capped employer match, the 80G statement;
 * - pay splits: unverified accounts are skipped, splits add up to the net,
 *   the bank file sends each part to its account, savings-goal progress;
 * - automatic re-send of a failed salary transfer after a bank change;
 * - the cash check, and payroll autopilot from preparation through notice
 *   to finalisation (then rolled back with the product's own rollback);
 * - market benchmarks from a pasted survey; employment verification with a
 *   PIN, scopes, view limits and wrong-PIN lock-out;
 * - who may do what, and nothing across companies.
 * Everything created is removed at the end; settings are restored.
 */
import { signInAs, formData as fd, check, section, report } from "./_test-bootstrap";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const TAG = "Smoke Pay+";
const NOV = { year: 2026, month: 11 };
const at = (iso: string) => new Date(iso);

async function denied(fn: () => Promise<unknown>) {
  try { await fn(); return false; } catch (e) { return /HTTP_ERROR_FALLBACK;40[34]/.test((e as { digest?: string }).digest ?? ""); }
}
async function redirected(fn: () => Promise<unknown>): Promise<string | null> {
  try { await fn(); return null; } catch (e) { const d = (e as { digest?: string }).digest ?? ""; if (!d.startsWith("NEXT_REDIRECT")) throw e; return d.split(";")[2] ?? null; }
}

async function main() {
  (globalThis as { React?: unknown }).React = await import("react");
  const act = await import("../apps/web/src/app/actions/pay-plus");
  const verifyAct = await import("../apps/web/src/app/verify-employment/[token]/actions");
  const svc = await import("@keka/services");
  const pages: Record<string, () => Promise<unknown>> = {};

  const tenant = await prisma.tenant.findUniqueOrThrow({ where: { subdomain: "acme" } });
  const tenantId = tenant.id;
  const since = new Date();
  const user = (email: string) => prisma.user.findFirstOrThrow({ where: { tenantId, email } });
  const [vikramU, arjunU] = await Promise.all([user("vikram.menon@acme.test"), user("arjun.nair@acme.test")]);
  const arjun = await prisma.employee.findFirstOrThrow({ where: { userId: arjunU.id } });
  const vikram = { userId: vikramU.id };
  const before = {
    ewa: await svc.ewaSettings(tenantId), giving: await svc.givingSettings(tenantId), autopilot: await svc.autopilotSettings(tenantId),
    survey: await prisma.payBenchmarkSurvey.findFirst({ where: { tenantId, isActive: true } }),
  };
  const sepRun = await prisma.payrollRun.findFirst({ where: { tenantId, year: 2026, month: 9 } });
  const lockRules = sepRun ? await prisma.payrollApprovalRule.findMany({ where: { payGroupId: sepRun.payGroupId, action: "LOCK_PAYROLL", isActive: true } }) : [];
  let novRunId: string | null = null;
  const rival = await prisma.tenant.upsert({ where: { subdomain: "payplus-rival-smoke" }, create: { subdomain: "payplus-rival-smoke", name: "Pay+ Rival" }, update: {} });

  console.log("\nPay plus (Gusto & ADP)\n" + "=".repeat(72));
  try {
    // ------------------------------------------------------------------------------------
    section("Who may do what");
    await signInAs("meera.krishnan@acme.test");
    const ewaAdminPage = await import("../apps/web/src/app/(app)/payroll/early-pay/page");
    check("An employee cannot open payroll's early-pay desk", await denied(() => ewaAdminPage.default()));
    check("…or change its rules", (await act.saveEwaSettingsAction({}, fd({ enabled: true, maxPct: 50, maxRequestsPerMonth: 2, minAmount: 500, fee: 0, closeDaysBeforeMonthEnd: 3 }))).ok === false);
    check("…or record a court order", (await act.saveGarnishmentAction({}, fd({ employeeId: arjun.id }))).ok === false);

    // ------------------------------------------------------------------------------------
    section("Earned wage access");
    await signInAs("vikram.menon@acme.test");
    check("Payroll switches it on: 50% of earned pay, 2 draws, ₹500 minimum", (await act.saveEwaSettingsAction({}, fd({ enabled: true, needsApproval: true, maxPct: 50, maxRequestsPerMonth: 2, minAmount: 500, fee: 0, closeDaysBeforeMonthEnd: 3 }))).ok === true);
    check("Rules are checked (90% is refused)", (await act.saveEwaSettingsAction({}, fd({ enabled: true, maxPct: 90, maxRequestsPerMonth: 2, minAmount: 500, fee: 0, closeDaysBeforeMonthEnd: 3 }))).ok === false);
    const ref = await svc.referenceNet(arjun.id);
    const mid = at("2026-11-15T06:00:00Z"); // 15 Nov IST: 14 days done
    const st = await svc.ewaStatus(tenantId, arjun.id, mid);
    const earned = Math.round((ref!.net * 14 / 30) * 100) / 100;
    check("The quote: usual take-home × 14/30 days, half of it available", st.open && st.quote?.earned === earned && st.quote.available === Math.floor(earned / 2), JSON.stringify({ ref: ref?.net, quote: st.quote }));
    check("Below the minimum is refused", (await svc.requestEwa(tenantId, arjun.id, 100, { userId: arjunU.id }, mid)).ok === false);
    check("More than available is refused", (await svc.requestEwa(tenantId, arjun.id, st.quote!.available + 1, { userId: arjunU.id }, mid)).ok === false);
    const r1 = await svc.requestEwa(tenantId, arjun.id, 10000, { userId: arjunU.id }, mid);
    const r2 = await svc.requestEwa(tenantId, arjun.id, 5000, { userId: arjunU.id }, mid);
    check("Two draws are requested (waiting for payroll)", r1.ok && r2.ok && !r1.paid);
    const third = await svc.requestEwa(tenantId, arjun.id, 1000, { userId: arjunU.id }, mid);
    check("A third draw in the month is refused", third.ok === false && /2 draws/.test(third.message), third.ok ? "" : third.message);
    const after = await svc.ewaStatus(tenantId, arjun.id, mid);
    check("What is taken comes off what is available", after.quote!.available === st.quote!.available - 15000);
    check("Requests close in the month's last days", !(await svc.ewaStatus(tenantId, arjun.id, at("2026-11-29T06:00:00Z"))).open);
    check("Paying needs a bank reference", (await act.payEwaAction({}, fd({ id: r1.ok ? r1.id : "" }))).ok === false);
    check("Payroll pays it", (await act.payEwaAction({}, fd({ id: r1.ok ? r1.id : "", reference: "UTR123" }))).ok === true);
    const rec = await prisma.adhocTransaction.findFirst({ where: { employeeId: arjun.id, sourceType: "EwaRequest", sourceId: r1.ok ? r1.id : "" } });
    check("…and its recovery is a November payroll deduction", rec?.type === "DEDUCTION" && Number(rec.amount) === 10000 && rec.year === 2026 && rec.month === 11);
    check("Declining needs a reason", (await act.rejectEwaAction({}, fd({ id: r2.ok ? r2.id : "" }))).ok === false && (await act.rejectEwaAction({}, fd({ id: r2.ok ? r2.id : "", reason: "Over the limit for interns" }))).ok === true);
    const onNotice = await prisma.employee.findFirst({ where: { tenantId, status: "NOTICE_PERIOD" }, select: { id: true } });
    if (onNotice) check("Someone serving notice cannot draw early", !(await svc.ewaStatus(tenantId, onNotice.id, mid)).open);
    await signInAs("arjun.nair@acme.test");
    const today = await act.requestEwaAction({}, fd({ amount: 1000 }));
    check("The employee's own request today gets a clear answer", typeof today.message === "string" && today.message.length > 0, today.message);

    // ------------------------------------------------------------------------------------
    section("Wage garnishments (CPC s.60)");
    await signInAs("vikram.menon@acme.test");
    check("An instalment is needed — fixed or %, not both", (await act.saveGarnishmentAction({}, fd({ employeeId: arjun.id, kind: "ATTACHMENT", authority: "City Civil Court", caseNumber: "OS 1/2026", orderDate: "2026-10-01", payeeName: "Court", totalAmount: 100000, start: "2026-11" }))).ok === false);
    const g1to = await redirected(() => act.saveGarnishmentAction({}, fd({ employeeId: arjun.id, kind: "ATTACHMENT", authority: `${TAG} City Civil Court`, caseNumber: "OS 101/2026", orderDate: "2026-10-01", payeeName: "Registrar, City Civil Court", totalAmount: 500000, monthlyAmount: 120000, start: "2026-11" })));
    const g2to = await redirected(() => act.saveGarnishmentAction({}, fd({ employeeId: arjun.id, kind: "MAINTENANCE", authority: `${TAG} Family Court`, caseNumber: "MC 7/2026", orderDate: "2026-10-05", payeeName: "Spouse", percentOfNet: 25, start: "2026-11" })));
    check("Two orders are recorded", !!g1to && !!g2to);
    const [g1, g2] = await Promise.all([prisma.garnishment.findFirstOrThrow({ where: { tenantId, caseNumber: "OS 101/2026" } }), prisma.garnishment.findFirstOrThrow({ where: { tenantId, caseNumber: "MC 7/2026" } })]);
    const applied = await act.applyDeductionsAction({}, fd({ month: "2026-11" }));
    check("They are applied to November's payroll", applied.ok === true, applied.message);
    const net = ref!.net;
    const maint = Math.floor(net * 0.25);
    const general = Math.floor((net - 1000) / 3);
    const d1 = await prisma.garnishmentDeduction.findUniqueOrThrow({ where: { garnishmentId_year_month: { garnishmentId: g1.id, ...NOV } } });
    const d2 = await prisma.garnishmentDeduction.findUniqueOrThrow({ where: { garnishmentId_year_month: { garnishmentId: g2.id, ...NOV } } });
    check("Maintenance takes its 25% first", Number(d2.amount) === maint, `${d2.amount} vs ${maint}`);
    check("The court attachment gets only what the protected amount still allows", Number(d1.amount) === general - maint && d1.capped, `${d1.amount} vs ${general - maint}`);
    await act.applyDeductionsAction({}, fd({ month: "2026-11" }));
    check("Applying again does not double up", (await prisma.adhocTransaction.count({ where: { employeeId: arjun.id, year: 2026, month: 11, sourceType: "Garnishment" } })) === 2);
    // The deductions reach the real payslip.
    const run = sepRun ? await svc.createRun({ tenantId, payGroupId: sepRun.payGroupId, year: 2026, month: 11 }) : null;
    novRunId = run;
    if (run) {
      await svc.calculateRun(run);
      const lines = await prisma.payslipLine.findMany({ where: { runEmployee: { runId: run, employeeId: arjun.id } }, select: { name: true, amount: true } });
      check("November's payslip shows the court orders and the early-pay recovery", lines.some((l) => /Court order OS 101/.test(l.name) && Number(l.amount) === Number(d1.amount)) && lines.some((l) => /Court order MC 7/.test(l.name)) && lines.some((l) => /Early pay recovery/.test(l.name)), lines.filter((l) => /Court|Early/.test(l.name)).map((l) => `${l.name}=${l.amount}`).join("; "));
    }
    check("Suspending an order removes its pending deduction", (await act.garnishmentStatusAction({}, fd({ id: g2.id, status: "SUSPENDED" }))).ok === true && (await prisma.adhocTransaction.count({ where: { sourceType: "Garnishment", sourceId: g2.id, isProcessed: false } })) === 0);
    check("Nothing can be paid over before payroll deducts it", (await act.remitGarnishmentsAction({}, fd({ ids: d1.id, reference: "CHQ 1" }))).ok === false);
    // Re-applying replaced the deduction, so read the current one.
    const d1now = await prisma.garnishmentDeduction.findUniqueOrThrow({ where: { id: d1.id } });
    await prisma.adhocTransaction.updateMany({ where: { id: d1now.adhocTransactionId! }, data: { isProcessed: true } }); // what finalising November does
    check("Once deducted, it is paid over with a reference", (await act.remitGarnishmentsAction({}, fd({ ids: d1.id, reference: "CHQ 556677" }))).ok === true && !!(await prisma.garnishmentDeduction.findUniqueOrThrow({ where: { id: d1.id } })).remittedAt);
    await prisma.garnishment.update({ where: { id: g1.id }, data: { totalAmount: Number(d1.amount) } });
    await svc.applyMonthlyDeductions(tenantId, 2026, 12, vikram);
    check("An order recovered in full is marked complete", (await prisma.garnishment.findUniqueOrThrow({ where: { id: g1.id } })).status === "COMPLETED");
    await prisma.adhocTransaction.updateMany({ where: { id: d1now.adhocTransactionId! }, data: { isProcessed: false } });

    // ------------------------------------------------------------------------------------
    section("Payroll giving");
    check("Payroll sets a 50% match, capped at ₹300", (await act.saveGivingSettingsAction({}, fd({ enabled: true, matchPct: 50, matchCapMonthly: 300 }))).ok === true);
    check("A charity is listed (PAN checked)", (await act.saveCharityAction({}, fd({ name: `${TAG} Akshaya Patra`, pan: "BAD" }))).ok === false && (await act.saveCharityAction({}, fd({ name: `${TAG} Akshaya Patra`, registrationNo: "80G/2024/1", pan: "AAATA1234B", has80G: true }))).ok === true);
    const charity = await prisma.charity.findFirstOrThrow({ where: { tenantId, name: `${TAG} Akshaya Patra` } });
    await signInAs("arjun.nair@acme.test");
    check("An employee pledges ₹1,000 a month", (await act.pledgeAction({}, fd({ charityId: charity.id, monthlyAmount: 1000 }))).ok === true);
    check("…but not twice to the same charity", (await act.pledgeAction({}, fd({ charityId: charity.id, monthlyAmount: 500 }))).ok === false);
    await svc.applyMonthlyDeductions(tenantId, 2026, 11, vikram);
    const pl = await prisma.givingPledge.findFirstOrThrow({ where: { employeeId: arjun.id, charityId: charity.id } });
    const gc = await prisma.givingContribution.findUniqueOrThrow({ where: { pledgeId_year_month: { pledgeId: pl.id, ...NOV } } });
    check("November: ₹1,000 from salary, the match capped at ₹300", Number(gc.amount) === 1000 && Number(gc.matchAmount) === 300);
    await prisma.adhocTransaction.updateMany({ where: { id: gc.adhocTransactionId! }, data: { isProcessed: true } });
    const stmt = await svc.givingStatement(tenantId, arjun.id, 2026);
    check("The 80G statement counts what was deducted", stmt.total >= 1000 && stmt.rows.some((r) => r.id === gc.id));
    await prisma.adhocTransaction.updateMany({ where: { id: gc.adhocTransactionId! }, data: { isProcessed: false } });
    check("Stopping a gift removes its pending deduction", (await act.stopPledgeAction({}, fd({ id: pl.id }))).ok === true && (await prisma.adhocTransaction.count({ where: { sourceType: "GivingPledge", sourceId: pl.id, isProcessed: false } })) === 0);

    // ------------------------------------------------------------------------------------
    section("Pay splits and savings goals");
    check("A bad IFSC is refused", (await act.addSavingsAccountAction({}, fd({ bankName: "Kotak", accountNumber: "1234567890", ifsc: "BAD" }))).ok === false);
    check("An employee adds a savings account", (await act.addSavingsAccountAction({}, fd({ bankName: `${TAG} Kotak`, accountNumber: "991122334455", ifsc: "KKBK0000123" }))).ok === true);
    const sav = await prisma.employeeBankAccount.findFirstOrThrow({ where: { employeeId: arjun.id, bankName: `${TAG} Kotak` } });
    check("…as a second, unverified account", !sav.isPrimary && !sav.isVerified);
    check("A split of more than 100% is refused", (await act.saveSplitAction({}, fd({ bankAccountId: sav.id, label: "x", kind: "PERCENT", value: 120 }))).ok === false);
    check("A ₹20,000 'Emergency fund' split with a ₹1,00,000 goal", (await act.saveSplitAction({}, fd({ bankAccountId: sav.id, label: "Emergency fund", kind: "FIXED", value: 20000, goalAmount: 100000 }))).ok === true);
    const primary = await prisma.employeeBankAccount.findFirst({ where: { employeeId: arjun.id, isPrimary: true } });
    const pInfo = { bankName: primary?.bankName ?? null, accountNumber: primary?.accountNumber ?? null, ifsc: primary?.ifsc ?? null, verified: primary?.isVerified ?? false };
    check("An unverified account gets nothing yet", (await svc.allocationsFor(arjun.id, 100000, pInfo)) === null);
    await svc.setBankAccountVerified({ tenantId, accountId: sav.id, verified: true, byUserId: vikramU.id });
    const alloc = await svc.allocationsFor(arjun.id, 100000, pInfo);
    check("Once verified: ₹20,000 to savings, ₹80,000 to the main account", !!alloc && alloc.length === 2 && alloc[0].amount === 20000 && alloc[1].splitId === null && alloc[1].amount === 80000);
    const aug = await prisma.payrollRun.findFirst({ where: { tenantId, year: 2026, month: 8, status: "FINALIZED" } });
    let testBatchId: string | null = null;
    if (aug) {
      const last = await prisma.paymentBatch.findFirst({ where: { runId: aug.id }, orderBy: { number: "desc" } });
      const b = await prisma.paymentBatch.create({ data: { tenantId, runId: aug.id, number: (last?.number ?? 0) + 1, note: TAG, items: { create: [{ employeeId: arjun.id, amount: 100000, bankName: pInfo.bankName, accountNumber: pInfo.accountNumber, ifsc: pInfo.ifsc, accountVerified: true, allocations: alloc as never }] } } });
      testBatchId = b.id;
      const file = await svc.buildBatchBankFile(b.id, tenantId);
      const text = file.content.toString("utf8");
      check("The bank file sends each part to its own account", text.includes("991122334455") && (pInfo.accountNumber ? text.includes(pInfo.accountNumber) : true) && /20000/.test(text) && /80000/.test(text), file.summary);
      await prisma.paymentBatchItem.updateMany({ where: { batchId: b.id }, data: { status: "PAID" } });
      const prog = (await svc.splitProgress(tenantId, arjun.id)).find((s) => s.label === "Emergency fund");
      check("The savings goal shows ₹20,000 of ₹1,00,000", prog?.saved === 20000 && Number(prog.goalAmount) === 100000);
    }

    // ------------------------------------------------------------------------------------
    section("Failed salary re-sent after a bank change");
    if (aug) {
      const last = await prisma.paymentBatch.findFirst({ where: { runId: aug.id }, orderBy: { number: "desc" } });
      const fb = await prisma.paymentBatch.create({ data: { tenantId, runId: aug.id, number: (last?.number ?? 0) + 1, note: `${TAG} failed`, items: { create: [{ employeeId: arjun.id, amount: 50000, accountNumber: "000111", ifsc: "HDFC0000001", status: "FAILED", failureReason: "Account closed" }] } } });
      const beforeBatches = await prisma.paymentBatch.count({ where: { runId: aug.id } });
      const rr = await svc.rerouteFailedPayments(tenantId, arjun.id, vikramU.id);
      const resent = await prisma.paymentBatch.findFirst({ where: { runId: aug.id, note: "Automatic re-send: bank details changed" }, include: { items: true } });
      check("A failed transfer is re-batched to the current account automatically", rr.batches >= 1 && (await prisma.paymentBatch.count({ where: { runId: aug.id } })) > beforeBatches && !!resent?.items.some((i) => i.employeeId === arjun.id && i.status === "PENDING"));
      check("…and payroll is told", (await prisma.notification.count({ where: { tenantId, title: "Failed salary re-sent to new account", createdAt: { gte: since } } })) > 0);
      await prisma.paymentBatch.deleteMany({ where: { id: { in: [fb.id, ...(resent ? [resent.id] : [])] } } });
    }

    // ------------------------------------------------------------------------------------
    section("Cash check and payroll autopilot");
    await signInAs("vikram.menon@acme.test");
    const ledger = await svc.cashCheck(tenantId);
    check("The cash check reads the books and the payroll's full cost", ledger.balanceSource === "LEDGER" && ledger.need > 1_000_000 && ledger.status !== null, JSON.stringify({ b: ledger.balance, need: ledger.need, s: ledger.status }));
    check("Cash entered by hand wins over the books", (await act.recordCashAction({}, fd({ bankBalance: 1000, upcomingBills: 0 }))).ok === true && (await svc.cashCheck(tenantId)).status === "LOW");
    if (novRunId) check("Autopilot's pre-check flags low cash", (await svc.autopilotPreflight(tenantId, novRunId)).some((r) => /Cash check is low/.test(r)));
    await prisma.cashPosition.deleteMany({ where: { tenantId, createdAt: { gte: since } } });
    check("Autopilot needs sensible timing", (await act.saveAutopilotAction({}, fd({ enabled: true, daysBefore: 0, noticeHours: 24 }))).ok === false);
    check("Payroll switches autopilot on", (await act.saveAutopilotAction({}, fd({ enabled: true, daysBefore: 2, noticeHours: 24 }))).ok === true);
    const prep = at("2026-11-28T00:30:00Z");
    const p1 = await svc.runAutopilot(tenantId, prep);
    const apRow = novRunId ? await prisma.payrollAutopilotRun.findUnique({ where: { runId: novRunId } }) : null;
    check("With lock approvals on, autopilot stops and says why", p1.blocked === 1 && apRow?.status === "BLOCKED" && apRow.reasons.some((r) => /Lock approvals/.test(r)), JSON.stringify(apRow?.reasons));
    check("Cancelling hands the month back to a person", (await act.cancelAutopilotAction({}, fd({ runId: novRunId ?? "" }))).ok === true && (await svc.runAutopilot(tenantId, prep)).scheduled === 0);
    await prisma.payrollAutopilotRun.deleteMany({ where: { runId: novRunId ?? "" } });
    await prisma.payrollApprovalRule.updateMany({ where: { id: { in: lockRules.map((r) => r.id) } }, data: { isActive: false } });
    const p2 = await svc.runAutopilot(tenantId, prep);
    const sched = novRunId ? await prisma.payrollAutopilotRun.findUnique({ where: { runId: novRunId } }) : null;
    check("Ready: it schedules submission after 24 hours' notice and tells payroll", p2.scheduled === 1 && sched?.status === "SCHEDULED" && sched.scheduledFor!.getTime() === prep.getTime() + 24 * 3_600_000, JSON.stringify({ p2, reasons: sched?.reasons }));
    check("Nothing happens before the notice is up", (await svc.runAutopilot(tenantId, new Date(prep.getTime() + 3_600_000))).submitted === 0);
    const p3 = await svc.runAutopilot(tenantId, new Date(sched!.scheduledFor!.getTime() + 60_000));
    const fin = novRunId ? await prisma.payrollRun.findUniqueOrThrow({ where: { id: novRunId } }) : null;
    check("When the notice is up it locks and finalises the run by itself", p3.submitted === 1 && fin?.status === "FINALIZED" && fin.finalizedBy === vikramU.id, JSON.stringify(p3));
    check("…payslips are made, and the month's deductions consumed", (await prisma.payslip.count({ where: { runId: novRunId ?? "" } })) > 0 && (await prisma.adhocTransaction.count({ where: { employeeId: arjun.id, year: 2026, month: 11, sourceType: "EwaRequest", isProcessed: true } })) === 1);
    check("A finalised month refuses new early-pay recovery", (await svc.ewaStatus(tenantId, arjun.id, mid)).reason?.includes("finalised") === true);

    // ------------------------------------------------------------------------------------
    section("Market pay benchmarks");
    const title = arjun.jobTitleName ?? "Director of Engineering";
    const city = (await prisma.location.findFirst({ where: { id: arjun.locationId ?? "" } }))?.city ?? "";
    const csv = `Job title,City,P25,P50,P75,P90\n"${title}",${city},2500000,3000000,3600000,4200000\n"${title}",,2000000,2600000,3100000,3800000\nBroken row,Pune,9,8,7,6`;
    const imp = await act.importSurveyAction({}, fd({ name: `${TAG} Aon India 2026`, source: "Aon", effectiveDate: "2026-07-01", csv }));
    check("A survey is imported; bad rows are reported, not guessed", imp.ok === true && /Imported 2/.test(imp.message ?? "") && /Line 4/.test(imp.message ?? ""), imp.message);
    const rep = await svc.benchmarkReport(tenantId);
    const mine = rep.lines.find((l) => l.employeeId === arjun.id);
    check("An employee is compared with their role in their city", !!mine && mine.p50 === (city ? 3_000_000 : 2_600_000) && mine.compa === Math.round((mine.ctc / mine.p50) * 100) / 100, JSON.stringify(mine));

    // ------------------------------------------------------------------------------------
    section("Employment and income verification");
    await signInAs("arjun.nair@acme.test");
    const made = await act.createVerificationAction({}, fd({ verifierName: "HDFC Home Loans", verifierEmail: "loans@hdfc.example", purpose: "Home loan", scope: "INCOME_BAND", days: 7 }));
    const tok = String(made.data?.token ?? ""), pin = String(made.data?.pin ?? "");
    check("An employee creates a link and a 6-digit PIN", made.ok === true && tok.length > 20 && /^\d{6}$/.test(pin));
    const noPin = await svc.verifyEmployment(tok, null, "1.1.1.1");
    check("Without the PIN nothing is shown", noPin.ok === false && !!noPin.needPin);
    const wrong = await verifyAct.verifyEmploymentAction({}, fd({ token: tok, pin: pin === "000000" ? "111111" : "000000" }));
    check("A wrong PIN is refused", wrong.ok === false && /not right/.test(wrong.message ?? ""));
    const good = await verifyAct.verifyEmploymentAction({}, fd({ token: tok, pin }));
    check("With the PIN: current employee, designation, an income band — not the salary", good.ok === true && good.data?.status === "CURRENT" && typeof good.data?.incomeBand === "string" && good.data?.annualCtc === null, JSON.stringify(good.data));
    const v = await prisma.employmentVerification.findFirstOrThrow({ where: { token: tok } });
    check("The view is logged for the employee", (await prisma.employmentVerificationView.count({ where: { verificationId: v.id, ok: true } })) === 1);
    const exact = await act.createVerificationAction({}, fd({ verifierName: "Landlord", purpose: "Rental", scope: "INCOME_EXACT", days: 3 }));
    const ex = await svc.verifyEmployment(String(exact.data?.token), String(exact.data?.pin), null);
    const latestNet = await svc.referenceNet(arjun.id);
    check("'Exact' shares the annual CTC and last net pay", ex.ok && ex.statement.annualCtc !== null && ex.statement.lastNetPay === latestNet?.net, ex.ok ? `${ex.statement.annualCtc} ${ex.statement.lastNetPay} vs ${latestNet?.net}` : ex.message);
    check("The employee withdraws a link and it stops working", (await act.revokeVerificationAction({}, fd({ id: v.id }))).ok === true && (await svc.verifyEmployment(tok, pin, null)).ok === false);
    const brute = await act.createVerificationAction({}, fd({ verifierName: "Unknown", purpose: "Test", scope: "EMPLOYMENT", days: 1 }));
    for (let i = 0; i < 5; i++) await svc.verifyEmployment(String(brute.data?.token), "999999" === String(brute.data?.pin) ? "888888" : "999999", null);
    check("Five wrong PINs close the link for good", !!(await prisma.employmentVerification.findFirstOrThrow({ where: { token: String(brute.data?.token) } })).revokedAt && (await svc.verifyEmployment(String(brute.data?.token), String(brute.data?.pin), null)).ok === false);

    // ------------------------------------------------------------------------------------
    section("Pages");
    await signInAs("vikram.menon@acme.test");
    for (const [name, path] of [["Early pay (payroll)", "payroll/early-pay"], ["Garnishments", "payroll/garnishments"], ["Giving (payroll)", "payroll/giving"], ["Autopilot", "payroll/autopilot"], ["Benchmarks", "payroll/benchmarks"]] as const) {
      const m = await import(`../apps/web/src/app/(app)/${path}/page`);
      let ok = true, err = "";
      try { await m.default({ searchParams: Promise.resolve({}) }); } catch (e) { ok = false; err = (e as Error).message?.slice(0, 160); }
      check(`${name} opens`, ok, err);
    }
    await signInAs("arjun.nair@acme.test");
    for (const [name, path] of [["Early pay", "finances/early-pay"], ["Pay splits", "finances/pay-splits"], ["Giving", "finances/giving"], ["Verifications", "me/verifications"]] as const) {
      const m = await import(`../apps/web/src/app/(app)/${path}/page`);
      let ok = true, err = "";
      try { await m.default(); } catch (e) { ok = false; err = (e as Error).message?.slice(0, 160); }
      check(`${name} opens`, ok, err);
    }
    void pages;

    // ------------------------------------------------------------------------------------
    section("Company isolation");
    const rivalEmp = await prisma.employee.upsert({ where: { tenantId_employeeNumber: { tenantId: rival.id, employeeNumber: "R1" } }, create: { tenantId: rival.id, employeeNumber: "R1", firstName: "Rival", lastName: "Person", dateOfJoining: new Date("2024-01-01"), status: "CONFIRMED" }, update: {} });
    await signInAs("vikram.menon@acme.test");
    check("A court order cannot name another company's employee", (await act.saveGarnishmentAction({}, fd({ employeeId: rivalEmp.id, kind: "ATTACHMENT", authority: "X", caseNumber: "Y", orderDate: "2026-10-01", payeeName: "Z", totalAmount: 1000, monthlyAmount: 100, start: "2026-11" }))).ok === false);
    check("Another company's early-pay request cannot be paid", (await svc.payEwa(tenantId, "nonexistent-or-foreign", "UTR", vikram)).ok === false);
    check("Every change was audited", (await prisma.auditLog.count({ where: { tenantId, module: "PAY_PLUS", createdAt: { gte: since } } })) >= 20);
  } finally {
    // Undo November and everything the test made.
    if (novRunId) {
      const r = await prisma.payrollRun.findUnique({ where: { id: novRunId } });
      if (r?.status === "FINALIZED") await svc.rollbackPayrollRun(novRunId, "Smoke test clean-up");
      await prisma.payrollAutopilotRun.deleteMany({ where: { runId: novRunId } });
      await prisma.payrollRun.deleteMany({ where: { id: novRunId } });
    }
    await prisma.payrollApprovalRule.updateMany({ where: { id: { in: lockRules.map((r) => r.id) } }, data: { isActive: true } });
    await prisma.adhocTransaction.deleteMany({ where: { employeeId: arjun.id, sourceType: { in: ["EwaRequest", "Garnishment", "GivingPledge"] }, createdAt: { gte: since } } });
    await prisma.ewaRequest.deleteMany({ where: { tenantId, employeeId: arjun.id, requestedAt: { gte: since } } });
    await prisma.garnishment.deleteMany({ where: { tenantId, authority: { startsWith: TAG } } });
    await prisma.charity.deleteMany({ where: { tenantId, name: { startsWith: TAG } } });
    await prisma.paymentBatch.deleteMany({ where: { tenantId, note: { startsWith: TAG } } });
    await prisma.employeeBankAccount.deleteMany({ where: { employeeId: arjun.id, bankName: { startsWith: TAG } } });
    await prisma.cashPosition.deleteMany({ where: { tenantId, createdAt: { gte: since } } });
    await prisma.payBenchmarkSurvey.deleteMany({ where: { tenantId, name: { startsWith: TAG } } });
    if (before.survey) await prisma.payBenchmarkSurvey.update({ where: { id: before.survey.id }, data: { isActive: true } });
    await prisma.employmentVerification.deleteMany({ where: { tenantId, employeeId: arjun.id, createdAt: { gte: since } } });
    const { id: _e, tenantId: _t, updatedAt: _u, ...ewa } = before.ewa; await prisma.ewaSettings.update({ where: { tenantId }, data: ewa });
    const { id: _g, tenantId: _t2, updatedAt: _u2, ...giving } = before.giving; await prisma.givingSettings.update({ where: { tenantId }, data: giving });
    const { id: _a, tenantId: _t3, updatedAt: _u3, ...ap } = before.autopilot; await prisma.payrollAutopilot.update({ where: { tenantId }, data: ap });
    await prisma.notification.deleteMany({ where: { tenantId, kind: "PAYROLL", createdAt: { gte: since } } });
    await prisma.emailOutbox.deleteMany({ where: { tenantId, createdAt: { gte: since }, OR: [{ subject: { contains: "autopilot" } }, { subject: { contains: "Autopilot" } }, { subject: { contains: "payroll submits itself" } }] } });
    await prisma.tenant.deleteMany({ where: { subdomain: "payplus-rival-smoke" } });
    await prisma.$disconnect();
  }
  report("pay plus");
}

main().catch((e) => { console.error(e); process.exit(1); });
