import "server-only";
import { prisma } from "@keka/db";
import type { Viewer } from "./context";

/** Small summaries of the viewer's own records, shared by Home and Ask BOSS. */

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const shortDate = (d: Date) => `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
const fmtDays = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
const inr = (n: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(n);
const REQUEST_LABEL: Record<string, string> = {
  ADJUSTMENT: "Attendance correction", REGULARISATION: "Regularisation", PARTIAL_DAY: "Partial day",
  WORK_FROM_HOME: "Work from home", ON_DUTY: "On duty", REMOTE_CLOCK_IN: "Remote clock-in", GEOFENCE_EXCEPTION: "Clock-in outside workplace", OFFLINE_PUNCH: "Punch recorded offline",
};

export interface MyRequest { key: string; kind: "leave" | "attendance" | "expense" | "ticket"; kindLabel: string; title: string; meta: string; status: string; href: string }

/** The viewer's own requests still waiting on someone else. */
export async function myRequests(viewer: Viewer): Promise<MyRequest[]> {
  const id = viewer.employee!.id;
  const tenantId = viewer.tenantId;
  const [leave, attendance, claims, tickets] = await Promise.all([
    prisma.leaveRequest.findMany({
      where: { employeeId: id, tenantId, status: "PENDING" }, orderBy: { createdAt: "desc" }, take: 4,
      select: { id: true, fromDate: true, toDate: true, totalDays: true, createdAt: true, leaveType: { select: { name: true } } },
    }),
    prisma.attendanceRequest.findMany({
      where: { employeeId: id, tenantId, status: "PENDING" }, orderBy: { createdAt: "desc" }, take: 4,
      select: { id: true, type: true, fromDate: true, createdAt: true },
    }),
    prisma.expenseClaim.findMany({
      where: { employeeId: id, tenantId, stage: { in: ["SUBMITTED", "PARTIALLY_APPROVED", "PAYMENT_PENDING"] } }, orderBy: { createdAt: "desc" }, take: 3,
      select: { id: true, title: true, claimNumber: true, claimedTotal: true, stage: true, createdAt: true },
    }),
    prisma.helpdeskTicket.findMany({
      where: { employeeId: id, tenantId, status: { in: ["OPEN", "IN_PROGRESS", "WAITING_ON_EMPLOYEE", "ON_HOLD"] } }, orderBy: { createdAt: "desc" }, take: 3,
      select: { id: true, number: true, subject: true, status: true, createdAt: true },
    }),
  ]);
  const rows: Array<MyRequest & { at: Date }> = [
    ...leave.map((l) => ({
      key: `l:${l.id}`, kind: "leave" as const, kindLabel: "Leave", at: l.createdAt, href: "/me/leave",
      title: `${l.leaveType.name}, ${shortDate(l.fromDate)}${l.toDate.getTime() !== l.fromDate.getTime() ? ` – ${shortDate(l.toDate)}` : ""}`,
      meta: `${fmtDays(Number(l.totalDays))} ${Number(l.totalDays) === 1 ? "day" : "days"}`, status: "Waiting for approval",
    })),
    ...attendance.map((a) => ({
      key: `a:${a.id}`, kind: "attendance" as const, kindLabel: "Attendance", at: a.createdAt, href: "/me/attendance",
      title: `${REQUEST_LABEL[a.type] ?? a.type}, ${shortDate(a.fromDate)}`, meta: `Asked ${shortDate(a.createdAt)}`, status: "Waiting for approval",
    })),
    ...claims.map((c) => ({
      key: `e:${c.id}`, kind: "expense" as const, kindLabel: "Expense", at: c.createdAt, href: "/me/expenses",
      title: c.title || c.claimNumber, meta: `${c.claimNumber} · ${inr(Number(c.claimedTotal))}`,
      status: c.stage === "PAYMENT_PENDING" ? "Approved, payment due" : c.stage === "PARTIALLY_APPROVED" ? "Partly approved" : "Waiting for approval",
    })),
    ...tickets.map((tk) => ({
      key: `t:${tk.id}`, kind: "ticket" as const, kindLabel: "Ticket", at: tk.createdAt, href: "/me/helpdesk",
      title: tk.subject, meta: `#${tk.number}`,
      status: tk.status === "WAITING_ON_EMPLOYEE" ? "Waiting on you" : tk.status === "IN_PROGRESS" ? "Being worked on" : tk.status === "ON_HOLD" ? "On hold" : "Open",
    })),
  ];
  return rows.sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, 6).map(({ at: _at, ...r }) => r);
}
