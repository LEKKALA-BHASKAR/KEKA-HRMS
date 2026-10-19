import "server-only";
import { prisma } from "@keka/db";
import { PERMISSIONS } from "@keka/rbac";
import { helpdeskScope, hasHelpdeskScope, helpdeskScopeWhere, TICKET_ACTIVE_STATUSES, isMyPayHidden } from "@keka/services";
import { can, type Viewer } from "./context";
import { buildNav, type NavOptions, type NavSection } from "./nav";
import { scopedEmployeeIds, inScope, scopedEmployeeWhere, timesheetsToApproveWhere } from "./scope";
import { takeActionSources } from "@/app/(app)/inbox/_take/registry";

/**
 * The navigation in two parts. `navOptions` decides which links exist — a
 * handful of cheap lookups the layout needs before it can draw anything.
 * `navCounts` fills in the badges — around forty counts, so it runs in
 * /api/me/nav-counts after the page is on screen instead of holding every
 * page load up.
 */

const P = PERMISSIONS;

export async function navOptions(viewer: Viewer): Promise<NavOptions> {
  const [myExit, managedProjects, myProfile, hdScope, hideMyPay] = await Promise.all([
    viewer.employee
      ? prisma.exitRecord.findFirst({ where: { employeeId: viewer.employee.id, status: { notIn: ["CANCELLED", "RETAINED", "REJECTED"] } }, select: { id: true } })
      : Promise.resolve(null),
    viewer.employee ? prisma.project.count({ where: { tenantId: viewer.tenantId, projectManagerId: viewer.employee.id } }) : Promise.resolve(0),
    viewer.employee ? prisma.employee.findUnique({ where: { id: viewer.employee.id }, select: { profileCompletion: true } }) : Promise.resolve(null),
    helpdeskScope(viewer.tenantId, viewer.user.id, can(viewer, P.HELPDESK_MANAGE)),
    isMyPayHidden(viewer.tenantId),
  ]);
  return {
    isHelpdeskAgent: hasHelpdeskScope(hdScope),
    hasExit: !!myExit, managesProject: managedProjects > 0,
    welcomeDot: !!myProfile && myProfile.profileCompletion < 100,
    hideMyPay,
  };
}

/** Badge counts for this viewer: by section key and by tab href, plus unread notifications. */
export async function navCounts(viewer: Viewer): Promise<{ sections: Record<string, number>; tabs: Record<string, number>; notifications: number }> {
  // Counts shown as nav badges. Only queried when the viewer may see them.
  // Approvals count only what this viewer could actually decide.
  const leaveScope = can(viewer, P.LEAVE_APPROVE) ? await scopedEmployeeIds(viewer, P.LEAVE_APPROVE) : [];
  const [pendingLeave, pendingAttendance, openRunCount, pendingDocuments, pendingAcks] = await Promise.all([
    can(viewer, P.LEAVE_APPROVE)
      ? prisma.leaveRequest.count({
          where: {
            tenantId: viewer.tenantId, status: "PENDING", ...inScope(leaveScope),
            ...(viewer.employee ? { NOT: { employeeId: viewer.employee.id } } : {}),
          },
        })
      : Promise.resolve(0),
    can(viewer, P.ATTENDANCE_APPROVE)
      ? prisma.attendanceRequest.count({
          where: {
            tenantId: viewer.tenantId, status: "PENDING",
            employee: scopedEmployeeWhere(viewer, P.ATTENDANCE_APPROVE),
            ...(viewer.employee ? { NOT: { employeeId: viewer.employee.id } } : {}),
          },
        })
      : Promise.resolve(0),
    can(viewer, P.PAYROLL_VIEW)
      ? prisma.payrollRun.count({
          where: { tenantId: viewer.tenantId, status: { in: ["DRAFT", "IN_PROGRESS", "PENDING_APPROVAL"] } },
        })
      : Promise.resolve(0),
    can(viewer, P.DOCUMENT_VERIFY)
      ? prisma.employeeDocument.count({
          where: { tenantId: viewer.tenantId, status: "PENDING_VERIFICATION" },
        })
      : Promise.resolve(0),
    // Announcements this viewer still has to acknowledge.
    viewer.employee
      ? prisma.announcement.count({
          where: {
            tenantId: viewer.tenantId,
            status: "PUBLISHED",
            requireAck: true,
            reads: { none: { employeeId: viewer.employee.id, acknowledgedAt: { not: null } } },
          },
        })
      : Promise.resolve(0),
  ]);
  const [pendingExits, unreadNotifications, pendingSheets] = await Promise.all([
    can(viewer, P.EXIT_APPROVE)
      ? prisma.exitRecord.count({
          where: {
            status: "PENDING_APPROVAL",
            employee: { ...scopedEmployeeWhere(viewer, P.EXIT_APPROVE), ...(viewer.employee ? { NOT: { id: viewer.employee.id } } : {}) },
          },
        })
      : Promise.resolve(0),
    prisma.notification.count({ where: { userId: viewer.user.id, readAt: null } }),
    viewer.employee ? prisma.timesheet.count({ where: timesheetsToApproveWhere(viewer) }) : Promise.resolve(0),
  ]);
  const myDept = viewer.employee
    ? (await prisma.employee.findUnique({ where: { id: viewer.employee.id }, select: { departmentId: true } }))?.departmentId ?? null
    : null;
  const [pendingSurveys, pendingCompOff, pendingEncash, myCourses] = await Promise.all([
    viewer.employee
      ? prisma.survey.count({
          where: {
            tenantId: viewer.tenantId, status: "ACTIVE", kind: { not: "EXIT" },
            participants: { none: { employeeId: viewer.employee.id } },
            OR: [{ departmentIds: { isEmpty: true } }, { departmentIds: { has: myDept ?? "-" } }],
          },
        })
      : Promise.resolve(0),
    can(viewer, P.LEAVE_APPROVE)
      ? prisma.compOffRequest.count({
          where: {
            tenantId: viewer.tenantId, status: "PENDING", ...inScope(leaveScope),
            ...(viewer.employee ? { NOT: { employeeId: viewer.employee.id } } : {}),
          },
        })
      : Promise.resolve(0),
    can(viewer, P.LEAVE_MANAGE)
      ? prisma.leaveEncashmentRequest.count({
          where: {
            tenantId: viewer.tenantId, status: "PENDING",
            employee: scopedEmployeeWhere(viewer, P.LEAVE_MANAGE),
            ...(viewer.employee ? { NOT: { employeeId: viewer.employee.id } } : {}),
          },
        })
      : Promise.resolve(0),
    viewer.employee
      ? prisma.courseEnrolment.count({ where: { employeeId: viewer.employee.id, status: { not: "COMPLETED" }, course: { status: "PUBLISHED" } } })
      : Promise.resolve(0),
  ]);
  const [probationsToDecide] = await Promise.all([
    can(viewer, P.PROBATION_MANAGE)
      ? prisma.employeeProbation.count({
          where: {
            tenantId: viewer.tenantId,
            OR: [{ status: "IN_REVIEW" }, { status: "ACTIVE", endDate: { lt: new Date() } }],
            employee: { ...scopedEmployeeWhere(viewer, P.PROBATION_MANAGE), ...(viewer.employee ? { NOT: { id: viewer.employee.id } } : {}) },
          },
        })
      : Promise.resolve(0),
  ]);
  // Category heads and agents work tickets without HELPDESK_MANAGE; the badge counts their queue.
  const hdScope = await helpdeskScope(viewer.tenantId, viewer.user.id, can(viewer, P.HELPDESK_MANAGE));
  const openTickets = hasHelpdeskScope(hdScope)
    ? await prisma.helpdeskTicket.count({ where: { tenantId: viewer.tenantId, ...helpdeskScopeWhere(hdScope), status: { in: TICKET_ACTIVE_STATUSES } } })
    : 0;
  // The Inbox badge counts exactly what Inbox › Take Action lists, category by category.
  const sources = await takeActionSources(viewer);
  const pendingApprovals = (await Promise.all(sources.map((src) => src.count()))).reduce((a, n) => a + n, 0);

  const opts = await navOptions(viewer);
  const sections: NavSection[] = buildNav(viewer, {
    approvals: pendingApprovals, leave: pendingLeave + pendingCompOff + pendingEncash, attendance: pendingAttendance,
    surveys: pendingSurveys, learning: myCourses, exits: pendingExits, runs: openRunCount,
    documents: pendingDocuments, acks: pendingAcks, sheets: pendingSheets, notifications: unreadNotifications,
    probation: probationsToDecide, tickets: openTickets,
  }, opts);
  const bySection: Record<string, number> = {};
  const byTab: Record<string, number> = {};
  for (const s of sections) {
    if (s.count) bySection[s.key] = s.count;
    for (const t of s.tabs) if (t.count) byTab[t.href] = t.count;
  }
  return { sections: bySection, tabs: byTab, notifications: unreadNotifications };
}
