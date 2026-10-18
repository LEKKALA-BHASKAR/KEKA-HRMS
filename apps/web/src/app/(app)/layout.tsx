import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { prisma } from "@keka/db";
import { PERMISSIONS } from "@keka/rbac";
import { helpdeskScope, hasHelpdeskScope, helpdeskScopeWhere, TICKET_ACTIVE_STATUSES, isMyPayHidden } from "@keka/services";
import { requireViewer, can } from "@/lib/context";
import { AppShell } from "@/components/shell";
import { buildNav, quickActions, createActions, settingsLink } from "@/lib/nav";
import { NavProgress } from "@/components/nav-progress";
import { EmergencyBanner } from "@/components/emergency-banner";
import { Suspense } from "react";
import { scopedEmployeeIds, inScope, scopedEmployeeWhere, timesheetsToApproveWhere } from "@/lib/scope";
import { brandingForViewer, appearanceCss } from "@/lib/core2";
import { takeActionSources } from "./inbox/_take/registry";

const P = PERMISSIONS;

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const viewer = await requireViewer();
  // An expired or administrator-reset password must be changed before anything else.
  if (viewer.user.mustChangePassword) redirect("/account/password?required=1");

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
  const [pendingExits, unreadNotifications, myExit, pendingSheets, managedProjects, myProfile] = await Promise.all([
    can(viewer, P.EXIT_APPROVE)
      ? prisma.exitRecord.count({
          where: {
            status: "PENDING_APPROVAL",
            employee: { ...scopedEmployeeWhere(viewer, P.EXIT_APPROVE), ...(viewer.employee ? { NOT: { id: viewer.employee.id } } : {}) },
          },
        })
      : Promise.resolve(0),
    prisma.notification.count({ where: { userId: viewer.user.id, readAt: null } }),
    viewer.employee
      ? prisma.exitRecord.findFirst({
          where: { employeeId: viewer.employee.id, status: { notIn: ["CANCELLED", "RETAINED", "REJECTED"] } },
          select: { id: true },
        })
      : Promise.resolve(null),
    viewer.employee ? prisma.timesheet.count({ where: timesheetsToApproveWhere(viewer) }) : Promise.resolve(0),
    viewer.employee ? prisma.project.count({ where: { tenantId: viewer.tenantId, projectManagerId: viewer.employee.id } }) : Promise.resolve(0),
    viewer.employee ? prisma.employee.findUnique({ where: { id: viewer.employee.id }, select: { profileCompletion: true } }) : Promise.resolve(null),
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

  // The navigation is assembled from permissions, so a viewer never sees a
  // link to something they cannot open.
  const sections = buildNav(viewer, {
    approvals: pendingApprovals, leave: pendingLeave + pendingCompOff + pendingEncash, attendance: pendingAttendance,
    surveys: pendingSurveys, learning: myCourses, exits: pendingExits, runs: openRunCount,
    documents: pendingDocuments, acks: pendingAcks, sheets: pendingSheets, notifications: unreadNotifications,
    probation: probationsToDecide, tickets: openTickets,
  }, {
    isHelpdeskAgent: hasHelpdeskScope(hdScope),
    hasExit: !!myExit, managesProject: managedProjects > 0,
    welcomeDot: !!myProfile && myProfile.profileCompletion < 100,
    hideMyPay: await isMyPayHidden(viewer.tenantId),
  });

  const name = viewer.employee?.displayName ?? viewer.user.email;
  // The viewer's brand (by business unit or entity) and their own accessibility choices.
  const [brand, pref] = await Promise.all([brandingForViewer(viewer), prisma.userPreference.findUnique({ where: { userId: viewer.user.id } })]);
  const css = appearanceCss(brand, pref);
  const collapsed = (await cookies()).get("boss_sidebar")?.value === "collapsed";
  return (
    <>
      {css ? <style data-appearance="">{css}</style> : null}
      <Suspense fallback={null}><NavProgress /></Suspense>
      <AppShell
        sections={sections}
        company={brand?.portalTitle ?? viewer.tenant.name}
        notifications={unreadNotifications}
        actions={quickActions(viewer)}
        creates={createActions(viewer)}
        settingsHref={settingsLink(viewer)}
        initialCollapsed={collapsed}
        user={{
          name, email: viewer.user.email, roles: viewer.roleNames, title: viewer.employee?.jobTitleName ?? null,
          employeeId: viewer.employee?.id ?? null, photoUrl: viewer.employee?.photoUrl ?? null,
        }}
      >
        <EmergencyBanner viewer={viewer} />
        {children}
      </AppShell>
    </>
  );
}
