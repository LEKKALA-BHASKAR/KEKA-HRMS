import { prisma } from "@keka/db";
import { isMyPayHidden } from "@keka/services";
import { istToday, myLeaveBalances, myPlacement, upcomingHolidays, liveAnnouncements } from "@/app/(app)/home/_lib/data";
import { figures } from "@/app/(app)/me/attendance/_lib";
import { myRequests } from "@/lib/me-summary";
import { approvalsJson, json, mobileEmployee, releasedPayslips, todayJson } from "../_lib";

/**
 * GET /api/mobile/v1/home — everything the Home tab shows, in one call:
 * today's session, balances, this month's punctuality, what is waiting on
 * you, the last payout, announcements, holidays and your open requests.
 */
export const dynamic = "force-dynamic";

const SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export async function GET(req: Request) {
  const { viewer, error } = await mobileEmployee(req);
  if (error) return error;
  const today = istToday();
  const monthStart = new Date(Date.UTC(today.year, today.month, 1));
  const yesterday = new Date(today.date.getTime() - 86_400_000);

  const placement = await myPlacement(viewer);
  const [attendance, location, balances, records, approvals, payHidden, slips, announcements, holidays, mine, unread] = await Promise.all([
    todayJson(viewer),
    placement?.locationId ? prisma.location.findFirst({ where: { id: placement.locationId, tenantId: viewer.tenantId }, select: { name: true } }) : null,
    myLeaveBalances(viewer, today),
    yesterday.getTime() >= monthStart.getTime()
      ? prisma.attendanceRecord.findMany({
          where: { tenantId: viewer.tenantId, employeeId: viewer.employee.id, date: { gte: monthStart, lte: yesterday } },
          select: { date: true, status: true, firstIn: true, effectiveHours: true, remark: true },
        })
      : Promise.resolve([]),
    approvalsJson(viewer),
    isMyPayHidden(viewer.tenantId),
    releasedPayslips(viewer, 1),
    liveAnnouncements(viewer, placement, 3),
    upcomingHolidays(viewer, today, placement?.locationId),
    myRequests(viewer),
    prisma.notification.count({ where: { userId: viewer.user.id, tenantId: viewer.tenantId, readAt: null } }),
  ]);

  const arrivals = records.filter((r) => r.firstIn && r.status !== "WEEKLY_OFF" && r.status !== "HOLIDAY");
  const f = figures(records, monthStart, yesterday);
  const leaveCount = approvals.filter((a) => ["leave", "compoff", "encashment"].includes(a.category)).length;
  const last = slips[0];

  return json({
    attendance,
    location: location?.name ?? null,
    balances: balances.map((b) => ({ id: b.id, name: b.name, code: b.code, available: b.available, total: b.total, colour: b.colour })),
    punctuality: {
      onTimePct: f.onTimePct,
      present: arrivals.length,
      late: arrivals.filter((r) => r.remark?.includes("Late by")).length,
      avgMinutes: f.avgHours == null ? null : Math.round(f.avgHours * 60),
      monthLabel: `${SHORT[today.month]} ${today.year}`,
    },
    queue: {
      count: approvals.length,
      lines: [
        ...(leaveCount ? [{ key: "leave", label: "Leave requests", count: leaveCount }] : []),
        ...(approvals.length - leaveCount ? [{ key: "attendance", label: "Attendance requests", count: approvals.length - leaveCount }] : []),
      ],
      people: [...new Map(approvals.map((a) => [a.employee.id, a.employee])).values()].slice(0, 3),
    },
    approvals: approvals.filter((a) => a.canDecide).slice(0, 2),
    lastPayout: payHidden || !last ? null : { id: last.id, label: last.label, netPay: last.netPay, paidOn: last.releasedAt },
    payHidden,
    announcements: announcements.map((a) => ({ id: a.id, title: a.title, excerpt: a.excerpt, date: a.date, pinned: a.pinned, needsAck: a.needsAck })),
    holidays: holidays.slice(0, 3).map((h) => ({ id: h.id, name: h.name, date: h.iso.slice(0, 10), optional: h.optional, inDays: h.inDays })),
    myRequests: mine.map((r) => ({ key: r.key, kind: r.kind, kindLabel: r.kindLabel, title: r.title, meta: r.meta, status: r.status })),
    unreadNotifications: unread,
  });
}
