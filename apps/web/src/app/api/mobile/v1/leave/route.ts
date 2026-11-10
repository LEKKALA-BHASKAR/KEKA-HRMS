import { prisma } from "@keka/db";
import { istToday, myLeaveBalances } from "@/app/(app)/home/_lib/data";
import { dayKey, json, mobileEmployee } from "../_lib";

/** GET /api/mobile/v1/leave — balances, the types you can apply for, and your requests. */
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const { viewer, error } = await mobileEmployee(req);
  if (error) return error;
  const today = istToday();
  const employeeId = viewer.employee.id, tenantId = viewer.tenantId;
  const [balances, planRows, requests] = await Promise.all([
    myLeaveBalances(viewer, today),
    // The types on the employee's plan this year are the ones they can apply for.
    prisma.leaveBalance.findMany({
      where: { employeeId, yearStart: { lte: today.date }, leaveType: { tenantId, isActive: true, isHiddenFromEmployee: false } },
      orderBy: { yearStart: "desc" },
      select: { yearStart: true, leaveType: { select: { id: true, name: true, code: true, unit: true, allowHalfDay: true, isPaid: true } } },
    }),
    prisma.leaveRequest.findMany({
      where: { employeeId, tenantId },
      orderBy: { createdAt: "desc" },
      take: 30,
      select: { id: true, fromDate: true, toDate: true, totalDays: true, status: true, reason: true, leaveType: { select: { name: true } } },
    }),
  ]);
  const current = planRows.filter((r) => r.yearStart.getTime() === planRows[0]?.yearStart.getTime());
  const types = [...new Map(current.map((r) => [r.leaveType.id, r.leaveType])).values()].sort((a, b) => a.name.localeCompare(b.name));
  return json({
    balances: balances.map((b) => ({ id: b.id, name: b.name, code: b.code, available: b.available, total: b.total, colour: b.colour })),
    types,
    requests: requests.map((r) => ({
      id: r.id, type: r.leaveType.name, from: dayKey(r.fromDate), to: dayKey(r.toDate), days: Number(r.totalDays), status: r.status, reason: r.reason,
      // Pending leave can be withdrawn; approved leave until it starts (the server decides either way).
      canCancel: r.status === "PENDING" || (r.status === "APPROVED" && r.fromDate.getTime() > today.date.getTime()),
    })),
  });
}
