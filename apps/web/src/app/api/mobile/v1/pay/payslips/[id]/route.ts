import { prisma } from "@keka/db";
import { isMyPayHidden } from "@keka/services";
import { json, mobileEmployee, monthLabel } from "../../../_lib";

/** GET /api/mobile/v1/pay/payslips/:id — one released payslip, line by line. */
export const dynamic = "force-dynamic";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { viewer, error } = await mobileEmployee(req);
  if (error) return error;
  if (await isMyPayHidden(viewer.tenantId)) return json({ error: "Your company has turned off pay in self-service." }, 403);
  const { id } = await ctx.params;
  const slip = await prisma.payslip.findFirst({
    where: { id, employeeId: viewer.employee.id, isSegregated: false, status: "RELEASED", run: { tenantId: viewer.tenantId, status: "FINALIZED" } },
    select: { id: true, year: true, month: true, netPay: true, releasedAt: true, runId: true },
  });
  if (!slip) return json({ error: "Payslip not found." }, 404);
  const run = await prisma.payrollRunEmployee.findUnique({
    where: { runId_employeeId: { runId: slip.runId, employeeId: viewer.employee.id } },
    select: {
      grossEarnings: true, totalDeductions: true, payableDays: true, lopDays: true,
      lines: { where: { showOnPayslip: true }, orderBy: { sequence: "asc" }, select: { name: true, type: true, amount: true } },
    },
  });
  const lines = (type: string) => (run?.lines ?? []).filter((l) => l.type === type && Number(l.amount) !== 0).map((l) => ({ name: l.name, amount: Number(l.amount) }));
  return json({
    id: slip.id, year: slip.year, month: slip.month, label: monthLabel(slip.year, slip.month), netPay: Number(slip.netPay),
    gross: run ? Number(run.grossEarnings) : null, deductions: run ? Number(run.totalDeductions) : null,
    releasedAt: slip.releasedAt?.toISOString() ?? null,
    earnings: lines("EARNING"), deductionLines: lines("DEDUCTION"),
    paidDays: run ? Number(run.payableDays) : null, lopDays: run ? Number(run.lopDays) : null,
  });
}
