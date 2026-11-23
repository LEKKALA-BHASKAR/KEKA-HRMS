import "server-only";
import { PERMISSIONS } from "@keka/rbac";
import { can, canAny, type Viewer } from "./context";

/**
 * The navigation of BOSS HR: a sidebar of sections in three zones — "You"
 * (Home, Inbox, Me, My team, My finances), "Company" (People, Engage,
 * Learn) and "Workspaces" (Hiring, Performance, Projects, Time & attendance,
 * Payroll, Visitors) — each opening, in place, into its pages, grouped under
 * short headings instead of one long row of tabs. People doubles as the
 * administrator's hub: the people dashboard, employees, structure,
 * lifecycle, operations and governance. It is assembled from permissions,
 * so a viewer never sees a link they cannot follow.
 *
 * Every route belongs to exactly one section for a given viewer: the active
 * rail item and tab are the ones whose path is the longest prefix of the URL.
 * A route an admin reaches from a workspace (say /helpdesk) belongs to that
 * workspace; for everyone else the same route is one of their own apps.
 */

const P = PERMISSIONS;

export interface NavTab {
  label: string;
  href: string;
  /** Path prefixes that light this tab up; defaults to the href's path. */
  paths?: string[];
  count?: number;
  /** A small red dot: something here wants attention but has no number. */
  dot?: boolean;
  /** The heading this page sits under in the sidebar ("Run", "Setup"…). */
  group?: string;
}

/** Where a section sits in the sidebar. */
export type NavZone = "you" | "company" | "work";

export interface NavSection {
  key: string;
  label: string;
  icon: string;
  href: string;
  tabs: NavTab[];
  count?: number;
  /** A module workspace (Hire, Payroll…) rather than one of the viewer's own sections. */
  admin?: boolean;
  zone?: NavZone;
}

export interface NavCounts {
  approvals: number;
  leave: number;
  attendance: number;
  exits: number;
  runs: number;
  documents: number;
  acks: number;
  sheets: number;
  notifications: number;
  /** Survey invitations this viewer hasn't answered. */
  surveys?: number;
  /** Courses assigned to this viewer and not finished. */
  learning?: number;
  /** Probations past their end or in review, waiting on HR. */
  probation?: number;
  /** Asset requests and acknowledgements this viewer can act on. */
  assets?: number;
  /** Requisitions waiting for this viewer's decision. */
  requisitions?: number;
  /** Resource and project requests waiting for this viewer. */
  projectRequests?: number;
  /** Time requests (leave, attendance, overtime, comp off…) an HR administrator can decide. */
  time?: number;
  /** Open helpdesk tickets in this agent's queue. */
  tickets?: number;
}

export interface NavOptions {
  hasExit: boolean;
  managesProject: boolean;
  /** Heads and agents of a helpdesk category work tickets without HELPDESK_MANAGE. */
  isHelpdeskAgent?: boolean;
  /** Storyboards someone has shared with this viewer. */
  sharedBoards?: number;
  /** The Welcome page still has something for the viewer to fill in. */
  welcomeDot?: boolean;
  /** Payroll settings hide the My Pay page from employees. */
  hideMyPay?: boolean;
}

const path = (href: string) => href.split("?")[0];
/** Where a section's index route lands, so links skip the redirect. */
const landing = (p: string) => (p === "/analytics" ? "/analytics/summary" : p);

export function buildNav(viewer: Viewer, counts: NavCounts, opts: NavOptions): NavSection[] {
  const sections: NavSection[] = [];
  const me = !!viewer.employee;
  const isManager = viewer.allReportIds.size > 0;
  const tabs = (list: Array<NavTab | false | null | undefined>) => list.filter((t): t is NavTab => !!t);
  /** Is this module switched on for the viewer's company? (The platform admin decides.) */
  const on = (module: string) => !viewer.tenant.disabledModules.includes(module);

  // ---- Home ------------------------------------------------------------------
  sections.push({
    key: "home", label: "Home", icon: "home", href: "/",
    tabs: tabs([
      { label: "Dashboard", href: "/", paths: ["/"] },
      me && { label: "Welcome", href: "/home/welcome", dot: opts.welcomeDot },
      on("analytics") && (can(viewer, P.ANALYTICS_VIEW) || (opts.sharedBoards ?? 0) > 0) && { label: "Storyboard", href: "/storyboards" },
    ]),
  });

  // ---- Me --------------------------------------------------------------------
  if (me) {
    sections.push({
      key: "me", label: "Me", icon: "user", href: "/me/attendance",
      tabs: tabs([
        { label: "Attendance", href: "/me/attendance" },
        { label: "My Shifts", href: "/me/shifts" },
        { label: "Leave", href: "/me/leave" },
        { label: "Work Log", href: "/me/work-log" },
        on("performance") && { label: "Performance", href: "/me/performance", paths: ["/me/performance"] },
        on("performance") && { label: "Career", href: "/me/career" },
        on("performance") && { label: "My Insights", href: "/me/insights" },
        on("expenses") && { label: "Expenses & Travel", href: "/me/expenses" },
        on("helpdesk") && { label: "Helpdesk", href: "/me/helpdesk" },
        { label: "Apps", href: "/me/apps", paths: ["/me/apps", "/me/assets"] },
        { label: "Requests", href: "/me/requests" },
        on("visitors") && can(viewer, P.VISITOR_INVITE) && { label: "Visitors", href: "/me/visitors" },
        { label: "My details", href: "/me/changes", paths: ["/me/changes", "/me/id-card", "/verify", "/me/privacy", "/me/preferences", "/me/security", "/me/nominees", "/me/timeline", "/me/activity", "/me/profile-wizard"] },
        { label: "Cases", href: "/me/cases", paths: ["/me/cases", "/me/sign", "/me/knowledge"] },
        { label: "Policies", href: "/me/policies" },
        { label: "Onboarding", href: "/me/onboarding" },
        can(viewer, P.VERIFY_EMPLOYMENT_SELF) && { label: "Verifications", href: "/me/verifications" },
      ]),
    });
  }

  // ---- Inbox -----------------------------------------------------------------
  sections.push({
    key: "inbox", label: "Inbox", icon: "inbox", href: "/inbox", count: counts.approvals,
    tabs: [
      { label: "Take Action", href: "/inbox", paths: ["/inbox"], count: counts.approvals },
      { label: "Notifications", href: "/inbox/notifications", paths: ["/inbox/notifications", "/notifications"], count: counts.notifications },
      { label: "Archive", href: "/inbox/archive" },
    ],
  });

  // ---- My Team and My Finances -------------------------------------------------
  // A manager decides their team's leave and attendance here; HR
  // administrators decide everyone's under Time Attend.
  const hrLeave = canAny(viewer, [P.LEAVE_MANAGE, P.HOLIDAY_MANAGE]);
  const hrAttendance = canAny(viewer, [P.ATTENDANCE_MANAGE, P.SHIFT_MANAGE]);
  if (me) {
    sections.push({
      key: "team", label: "My Team", icon: "team", href: "/team",
      tabs: tabs([
        { label: "Summary", href: "/team", paths: ["/team"] },
        isManager && can(viewer, P.LEAVE_APPROVE) && { label: "Leave", href: "/team/leave", count: counts.leave },
        isManager && can(viewer, P.ATTENDANCE_APPROVE) && { label: "Attendance", href: "/team/attendance", count: counts.attendance },
        isManager && { label: "Dashboard", href: "/team/dashboard" },
        isManager && { label: "Roster", href: "/team/roster" },
        isManager && { label: "Compare", href: "/team/compare" },
        isManager && { label: "Activity", href: "/team/activity" },
        isManager && { label: "Delegation", href: "/team/delegation" },
        isManager && { label: "Compensation", href: "/team/compensation" },
        isManager && on("performance") && { label: "Insights", href: "/team/insights" },
      ]),
    });
    if (on("payroll")) sections.push({
      key: "finances", label: "My Finances", icon: "finance", href: "/finances",
      tabs: [
        { label: "Summary", href: "/finances", paths: ["/finances"] },
        ...(opts.hideMyPay ? [] : [{ label: "My Pay", href: "/finances/pay", paths: ["/finances/pay", "/me/pay"] }]),
        { label: "Manage Tax", href: "/finances/tax", paths: ["/finances/tax", "/me/tax"] },
        { label: "Loans", href: "/finances/loans", paths: ["/finances/loans", "/me/loans"] },
        { label: "Benefits", href: "/finances/benefits" },
        { label: "Compensation", href: "/finances/compensation" },
        ...(can(viewer, P.PAY_EWA_REQUEST) ? [{ label: "Early Pay", href: "/finances/early-pay" }] : []),
        ...(can(viewer, P.PAY_SPLIT_SELF) ? [{ label: "Pay Splits", href: "/finances/pay-splits" }] : []),
        ...(can(viewer, P.PAY_GIVING_SELF) ? [{ label: "Giving", href: "/finances/giving" }] : []),
      ],
    });
  }

  // ---- Org: the directory for everyone, the people hub for administrators ----
  const orgAdmin = canAny(viewer, [P.EMPLOYEE_VIEW_ALL, P.EMPLOYEE_CREATE, P.EMPLOYEE_UPDATE]);
  const dashboardPaths = [
    can(viewer, P.ANALYTICS_VIEW) && "/analytics",
    can(viewer, P.REPORT_VIEW) && "/reports",
    can(viewer, P.AUDIT_LOG_VIEW) && "/admin/audit",
  ].filter((p): p is string => !!p);
  const settingsHref = settingsLink(viewer);
  sections.push({
    key: "org", label: "Org", icon: "org", href: orgAdmin && dashboardPaths.length ? landing(dashboardPaths[0]) : "/directory",
    tabs: tabs([
      dashboardPaths.length > 0 && { label: "Dashboard", href: landing(dashboardPaths[0]), paths: dashboardPaths },
      orgAdmin
        ? { label: "Employees", href: "/employees", paths: ["/employees", "/directory"] }
        : { label: "Employees", href: "/directory" },
      canAny(viewer, [P.ANALYTICS_VIEW, P.REPORT_VIEW]) && { label: "Insights", href: "/insights", paths: ["/insights"] },
      can(viewer, P.ORG_MANAGE) && { label: "Org Structure", href: "/org", paths: ["/org"] },
      can(viewer, P.POSITION_VIEW) && { label: "Positions", href: "/positions" },
      can(viewer, P.WORKFORCE_PLAN_VIEW) && { label: "Workforce Planning", href: "/workforce-planning" },
      can(viewer, P.CONTINGENT_VIEW) && { label: "Contingent Workforce", href: "/contingent" },
      canAny(viewer, [P.EMPLOYEE_UPDATE, P.LETTER_GENERATE]) && { label: "HR Operations", href: "/hr-ops", paths: ["/hr-ops"] },
      can(viewer, P.ORG_SETTINGS_MANAGE) && { label: "Company Setup", href: "/admin/setup", paths: ["/admin/setup"] },
      canAny(viewer, [P.EMPLOYEE_UPDATE, P.ORG_MANAGE, P.ORG_SETTINGS_MANAGE]) && { label: "Change Requests", href: "/admin/change-requests" },
      can(viewer, P.ONBOARDING_VIEW) && { label: "Onboarding", href: "/onboarding" },
      can(viewer, P.PROBATION_MANAGE) && { label: "Probation", href: "/probation", count: counts.probation },
      canAny(viewer, [P.EXIT_MANAGE, P.EXIT_APPROVE, P.FNF_MANAGE]) && { label: "Exits", href: "/exits", count: counts.exits },
      can(viewer, P.HR_ACTIVITY_MANAGE) && { label: "HR Activities", href: "/activities" },
      canAny(viewer, [P.EMPLOYEE_UPDATE, P.PROBATION_MANAGE]) && { label: "Lifecycle", href: "/lifecycle" },
      canAny(viewer, [P.EXPENSE_MANAGE, P.TRAVEL_MANAGE, P.ADVANCE_APPROVE]) && { label: "Expenses & Travel", href: "/expenses" },
      can(viewer, P.DOCUMENT_VIEW) && { label: "Documents", href: "/documents", count: counts.documents },
      canAny(viewer, [P.ASSET_MANAGE, P.ASSET_ASSIGN]) && { label: "Assets", href: "/assets", count: counts.assets },
      on("helpdesk") && (can(viewer, P.HELPDESK_MANAGE) || opts.isHelpdeskAgent) && { label: "Helpdesk", href: "/helpdesk", count: counts.tickets },
      canAny(viewer, [P.ER_CASE_MANAGE, P.ER_CASE_APPROVE]) && { label: "Employee Relations", href: "/relations" },
      can(viewer, P.WORKFLOW_MANAGE) && { label: "Workflows", href: "/admin/workflows" },
      can(viewer, P.SECURITY_GOVERN) && { label: "Security", href: "/admin/security" },
      can(viewer, P.COMPLIANCE_VIEW) && { label: "Compliance Hub", href: "/compliance-hub" },
      can(viewer, P.COMPLIANCE_VIEW) && { label: "Compliance", href: "/admin/compliance" },
      can(viewer, P.PARTNER_ACCESS_MANAGE) && { label: "Accountant Access", href: "/admin/accountants" },
      !!settingsHref && { label: "Settings", href: settingsHref, paths: ["/admin"] },
    ]),
  });

  // ---- Engage and Learn ---------------------------------------------------------
  const engage = tabs([
    can(viewer, P.ANNOUNCEMENT_VIEW) && { label: "Announcements", href: "/announcements", count: counts.acks },
    can(viewer, P.AWARD_VIEW) && { label: "Praise & Awards", href: "/awards" },
    (me || canAny(viewer, [P.SURVEY_MANAGE, P.SURVEY_RESULTS])) && { label: "Surveys & Polls", href: "/engage/surveys", paths: ["/engage/surveys", "/engage/survey-admin"], count: counts.surveys },
    can(viewer, P.AWARD_VIEW) && { label: "Rewards", href: "/engage/rewards" },
    (me || can(viewer, P.WELLNESS_MANAGE)) && { label: "Wellness", href: "/engage/wellness" },
    (me || can(viewer, P.SERVICE_MANAGE)) && { label: "Employee Services", href: "/engage/services" },
    (me || can(viewer, P.ANNOUNCEMENT_MANAGE)) && { label: "Communities", href: "/engage/communities" },
    (me || can(viewer, P.ANNOUNCEMENT_MANAGE)) && { label: "Events", href: "/engage/events" },
    can(viewer, P.MEETING_VIEW) && { label: "Meetings", href: "/meetings" },
  ]);
  if (engage.length && on("engage")) sections.push({ key: "engage", label: "Engage", icon: "engage", href: engage[0].href, tabs: engage });

  const learn = tabs([
    (me || can(viewer, P.LEARNING_VIEW)) && { label: "My Courses", href: "/learn/my-courses", paths: ["/learn/my-courses", "/learn/courses", "/learn"], count: counts.learning },
    (me || can(viewer, P.LEARNING_VIEW)) && { label: "Course Library", href: "/learn/library" },
    (me || can(viewer, P.LEARNING_VIEW)) && { label: "Learning Paths", href: "/learn/paths" },
    (me || can(viewer, P.LEARNING_VIEW)) && { label: "Sessions", href: "/learn/sessions" },
    canAny(viewer, [P.TRAINING_MANAGE, P.COURSE_MANAGE]) && { label: "Manage Courses", href: "/learn/manage-courses" },
    (isManager || canAny(viewer, [P.COURSE_ASSIGN, P.COURSE_MANAGE, P.TRAINING_MANAGE])) && { label: "Approvals", href: "/learn/approvals" },
    canAny(viewer, [P.COURSE_ASSIGN, P.COURSE_MANAGE]) && { label: "Reports", href: "/learn/reports" },
    can(viewer, P.TRAINING_VIEW) && { label: "Programmes", href: "/training" },
  ]);
  if (learn.length && on("learn")) sections.push({ key: "learn", label: "Learn", icon: "learn", href: learn[0].href, tabs: learn });

  // ---- Modules ------------------------------------------------------------------
  // Interviewers give feedback from their apps; the workspace is for those who run hiring.
  if (canAny(viewer, [P.REQUISITION_VIEW, P.REQUISITION_MANAGE, P.REQUISITION_APPROVE, P.JOB_MANAGE, P.CANDIDATE_MANAGE, P.INTERVIEW_MANAGE])) {
    const hire = tabs([
      canAny(viewer, [P.REQUISITION_VIEW, P.REQUISITION_MANAGE, P.REQUISITION_APPROVE]) && { label: "Requisitions", href: "/hiring/requisitions", count: counts.requisitions },
      canAny(viewer, [P.JOB_MANAGE, P.CANDIDATE_MANAGE]) && { label: "Jobs", href: "/hiring/jobs", paths: ["/hiring/jobs", "/hiring/applications", "/hiring"] },
      me && { label: "Interviews", href: "/hiring/interviews" },
      can(viewer, P.OFFER_MANAGE) && { label: "Offers", href: "/hiring/offers" },
      can(viewer, P.CANDIDATE_MANAGE) && { label: "Talent Pools", href: "/hiring/pools" },
      can(viewer, P.CANDIDATE_MANAGE) && { label: "Candidates", href: "/hiring/candidates" },
      canAny(viewer, [P.CANDIDATE_MANAGE, P.JOB_MANAGE]) && { label: "Sourcing", href: "/hiring/sourcing", paths: ["/hiring/sourcing", "/hiring/referrals"] },
      canAny(viewer, [P.CANDIDATE_MANAGE, P.JOB_MANAGE]) && { label: "Tasks", href: "/hiring/tasks", paths: ["/hiring/tasks", "/hiring/exceptions"] },
      canAny(viewer, [P.CANDIDATE_MANAGE, P.JOB_MANAGE]) && { label: "Insights", href: "/hiring/insights" },
      me && { label: "Refer & Apply", href: "/hiring/refer" },
      can(viewer, P.JOB_MANAGE) && { label: "Reports", href: "/hiring/reports" },
      can(viewer, P.JOB_MANAGE) && { label: "Settings", href: "/hiring/settings" },
    ]);
    if (hire.length) sections.push({ key: "hire", label: "Hire", icon: "hire", href: hire[0].href, tabs: hire, admin: true });
  }

  if (on("performance") && (isManager || canAny(viewer, [P.PERFORMANCE_MANAGE, P.PERFORMANCE_CALIBRATE, P.GOALS_MANAGE, P.PIP_MANAGE, P.CAREER_PATH_MANAGE, P.SKILL_MANAGE, P.SUCCESSION_MANAGE, P.MOBILITY_MANAGE]))) {
    sections.push({
      key: "performance", label: "Performance", icon: "performance", href: "/performance/goals", admin: true,
      tabs: tabs([
        { label: "Goals", href: "/performance/goals", paths: ["/performance/goals", "/performance"] },
        { label: "1:1 Meetings", href: "/performance/one-on-ones" },
        { label: "Reviews", href: "/performance/reviews", paths: ["/performance/reviews", "/performance/cycles"] },
        canAny(viewer, [P.PIP_MANAGE, P.PERFORMANCE_MANAGE]) || isManager ? { label: "Improvement Plans", href: "/performance/plans" } : false,
        (isManager || canAny(viewer, [P.CAREER_PATH_MANAGE, P.SKILL_MANAGE])) && { label: "Skills & Career Paths", href: "/performance/careers" },
        (isManager || canAny(viewer, [P.PERFORMANCE_MANAGE, P.CAREER_PATH_MANAGE])) && { label: "Growth Plans", href: "/performance/growth" },
        canAny(viewer, [P.PERFORMANCE_MANAGE, P.PERFORMANCE_CALIBRATE, P.PERFORMANCE_VIEW]) && { label: "Analytics", href: "/performance/analytics" },
        can(viewer, P.PERFORMANCE_MANAGE) && { label: "Settings", href: "/performance/settings" },
        (isManager || canAny(viewer, [P.CAREER_PATH_MANAGE, P.PIP_MANAGE, P.SKILL_MANAGE])) && { label: "Development & Coaching", href: "/performance/development" },
        can(viewer, P.SKILL_MANAGE) && { label: "Competencies", href: "/performance/skills" },
        (isManager || canAny(viewer, [P.MOBILITY_MANAGE, P.CAREER_PATH_MANAGE])) && { label: "Internal Mobility", href: "/performance/mobility" },
        can(viewer, P.SUCCESSION_MANAGE) && { label: "Talent Reviews", href: "/performance/talent-reviews" },
        can(viewer, P.SUCCESSION_MANAGE) && { label: "Succession", href: "/performance/succession" },
        can(viewer, P.PERFORMANCE_MANAGE) && { label: "Feedback Templates", href: "/performance/feedback-templates" },
        canAny(viewer, [P.PERFORMANCE_MANAGE, P.PERFORMANCE_CALIBRATE]) && { label: "Review Operations", href: "/performance/operations" },
        { label: "OKRs", href: "/performance/okr" },
        { label: "Feedback Hub", href: "/performance/feedback-hub" },
        can(viewer, P.PIP_MANAGE) && { label: "PIP Operations", href: "/performance/pip-ops" },
      ]),
    });
  }

  // Line managers approve timesheets from the inbox; the workspace is for project people.
  // Every link here is a page that exists: the tabs of /projects, the pipeline, the
  // resource planner, billing, time controls and settings.
  if (on("projects") && (opts.managesProject || canAny(viewer, [P.PROJECT_VIEW, P.PROJECT_MANAGE, P.INVOICE_MANAGE, P.OPPORTUNITY_VIEW, P.RESOURCE_VIEW]))) {
    const approver = opts.managesProject || can(viewer, P.TIMESHEET_APPROVE);
    const project = tabs([
      { label: "Projects", href: "/projects?tab=projects", paths: ["/projects"] },
      me && { label: "My time", href: "/projects?tab=time" },
      approver && { label: "Timesheet approvals", href: "/projects?tab=approvals", count: counts.sheets + (counts.projectRequests ?? 0) },
      canAny(viewer, [P.INVOICE_MANAGE, P.CLIENT_MANAGE, P.CLIENT_VIEW]) && { label: "Clients", href: "/projects?tab=billing" },
      canAny(viewer, [P.OPPORTUNITY_VIEW, P.OPPORTUNITY_MANAGE]) && { label: "Pipeline", href: "/projects/pipeline" },
      canAny(viewer, [P.RESOURCE_VIEW, P.RESOURCE_MANAGE]) || opts.managesProject ? { label: "Resources", href: "/projects/resources" } : false,
      can(viewer, P.INVOICE_MANAGE) && { label: "Billing", href: "/projects/billing" },
      (opts.managesProject || canAny(viewer, [P.PROJECT_MANAGE, P.TIMESHEET_APPROVE])) && { label: "Time controls", href: "/projects/time-controls" },
      canAny(viewer, [P.PROJECT_MANAGE, P.RATE_CARD_MANAGE, P.BILLING_MANAGE]) && { label: "Settings", href: "/projects/settings" },
    ]);
    sections.push({ key: "projects", label: "Project", icon: "projects", href: project[0].href, tabs: project, admin: true });
  }

  if (hrLeave || hrAttendance) {
    sections.push({
      key: "time", label: "Time Attend", icon: "time", href: "/attendance?tab=today", admin: true,
      tabs: tabs([
        // Links go straight to where /time, /time/approvals… redirect, so the right page lights up.
        { label: "Today", href: "/attendance?tab=today", paths: ["/attendance", "/time"] },
        { label: "Approvals", href: "/attendance?tab=requests", count: counts.time },
        hrLeave && { label: "Leave", href: "/leave", paths: ["/leave", "/time/leave"] },
        hrAttendance && { label: "Attendance register", href: "/attendance?tab=register" },
        canAny(viewer, [P.ATTENDANCE_MANAGE, P.ATTENDANCE_APPROVE]) && { label: "Geo-fencing", href: "/time/geofences", paths: ["/time/geofences"] },
        canAny(viewer, [P.SHIFT_MANAGE, P.HOLIDAY_MANAGE]) && { label: "Shifts & weekly offs", href: "/attendance?tab=shifts", paths: ["/time/shifts"] },
        can(viewer, P.HOLIDAY_MANAGE) && { label: "Holidays", href: "/time/holidays" },
        can(viewer, P.SHIFT_MANAGE) && { label: "Roster", href: "/attendance/roster" },
        can(viewer, P.SHIFT_MANAGE) && { label: "Labour Planner", href: "/attendance/roster/planner" },
        (hrAttendance || can(viewer, P.PAYROLL_RUN)) && { label: "Overtime", href: "/time/overtime" },
        canAny(viewer, [P.LEAVE_MANAGE, P.ATTENDANCE_MANAGE, P.SHIFT_MANAGE]) && { label: "Settings", href: "/time/settings" },
        canAny(viewer, [P.ATTENDANCE_MANAGE, P.LEAVE_MANAGE, P.WORKFLOW_MANAGE]) && { label: "Controls", href: "/time/controls" },
        canAny(viewer, [P.ATTENDANCE_MANAGE, P.ATTENDANCE_APPROVE]) && { label: "Insights", href: "/time/insights" },
        canAny(viewer, [P.LEAVE_MANAGE, P.LEAVE_APPROVE]) && { label: "Leave Controls", href: "/time/leave-controls" },
      ]),
    });
  }

  // ---- Visitors (BOSS VMS) ------------------------------------------------------
  if (on("visitors") && canAny(viewer, [P.VISITOR_VIEW, P.VISITOR_MANAGE, P.VISITOR_SETTINGS])) {
    const desk = canAny(viewer, [P.VISITOR_VIEW, P.VISITOR_MANAGE]);
    const visitors = tabs([
      desk && { label: "Today", href: "/visitors", paths: ["/visitors"] },
      can(viewer, P.VISITOR_MANAGE) && { label: "Register a visitor", href: "/visitors/new" },
      desk && { label: "Roll-call", href: "/visitors/roll-call" },
      desk && { label: "Visitor log", href: "/visitors/log" },
      desk && { label: "Devices & events", href: "/visitors/devices" },
      can(viewer, P.VISITOR_SETTINGS) && { label: "Watchlist", href: "/visitors/watchlist" },
      can(viewer, P.VISITOR_SETTINGS) && { label: "Settings", href: "/visitors/settings" },
    ]);
    if (visitors.length) sections.push({ key: "visitors", label: "Visitors", icon: "visitors", href: visitors[0].href, tabs: visitors, admin: true });
  }

  // ---- Staffing (placing temps and hires with clients) --------------------------------
  if (on("staffing") && canAny(viewer, [P.STAFFING_VIEW, P.STAFFING_MANAGE, P.STAFFING_APPROVE, P.STAFFING_FINANCE])) {
    const staffing = tabs([
      { label: "Dashboard", href: "/staffing", paths: ["/staffing"] },
      { label: "Job Orders", href: "/staffing/job-orders" },
      { label: "Placements", href: "/staffing/placements" },
      { label: "Timesheets", href: "/staffing/timesheets" },
      { label: "Redeployment", href: "/staffing/redeployment" },
      { label: "Clients & Contacts", href: "/staffing/clients" },
      { label: "Messages", href: "/staffing/messages" },
      can(viewer, P.STAFFING_MANAGE) && can(viewer, P.CANDIDATE_MANAGE) && { label: "Add from CV", href: "/staffing/add-from-cv" },
      can(viewer, P.STAFFING_FINANCE) && { label: "Client Invoices", href: "/staffing/invoices" },
      can(viewer, P.STAFFING_SETTINGS) && { label: "Settings", href: "/staffing/settings" },
    ]);
    sections.push({ key: "staffing", label: "Staffing", icon: "staffing", href: "/staffing", tabs: staffing, admin: true });
  }

  const payroll = tabs([
    can(viewer, P.PAYROLL_VIEW) && { label: "Run Payroll", href: "/payroll/runs", paths: ["/payroll/runs", "/payroll/payslips"], count: counts.runs },
    can(viewer, P.PAY_REGISTER_VIEW) && { label: "Pay Register", href: "/payroll/register" },
    can(viewer, P.PAYGROUP_MANAGE) && { label: "Pay Groups", href: "/payroll/pay-groups" },
    can(viewer, P.SALARY_STRUCTURE_MANAGE) && { label: "Salary Structures", href: "/payroll/structures" },
    can(viewer, P.STATUTORY_MANAGE) && { label: "Statutory", href: "/payroll/statutory" },
    can(viewer, P.STATUTORY_MANAGE) && { label: "Filings", href: "/payroll/filings" },
    (can(viewer, P.PAYROLL_VIEW) || can(viewer, P.PAYROLL_APPROVE)) && { label: "Approvals", href: "/payroll/approvals" },
    can(viewer, P.PAYROLL_RUN) && { label: "Bonuses", href: "/payroll/bonuses" },
    can(viewer, P.PAYROLL_RUN) && { label: "Flexible Benefits", href: "/payroll/fbp" },
    can(viewer, P.PAYROLL_RUN) && { label: "Perks", href: "/payroll/perks" },
    can(viewer, P.LOAN_MANAGE) && { label: "Loans", href: "/payroll/loans" },
    can(viewer, P.BENEFIT_MANAGE) && { label: "Benefits", href: "/payroll/benefits" },
    can(viewer, P.SALARY_REVISE) && { label: "Compensation", href: "/payroll/compensation" },
    can(viewer, P.TAX_DECLARATION_APPROVE) && { label: "Tax Proofs", href: "/payroll/tax-proofs" },
    can(viewer, P.TAX_DECLARATION_APPROVE) && { label: "Tax Admin", href: "/payroll/tax-admin" },
    can(viewer, P.SALARY_REVISE) && { label: "Salary Overrides", href: "/payroll/salary-overrides" },
    can(viewer, P.PAYROLL_VIEW) && { label: "Variance", href: "/payroll/variance" },
    can(viewer, P.PAYROLL_VIEW) && { label: "Budget", href: "/payroll/budget" },
    can(viewer, P.STATUTORY_MANAGE) && { label: "Compliance", href: "/payroll/compliance", paths: ["/payroll/compliance", "/payroll/statutory-bonus"] },
    canAny(viewer, [P.PAYROLL_RUN, P.PAYROLL_LOCK, P.STATUTORY_MANAGE, P.PAYROLL_SETTINGS]) && { label: "Controls", href: "/payroll/controls" },
    can(viewer, P.PAYROLL_SETTINGS) && { label: "Payroll Settings", href: "/payroll/settings" },
    can(viewer, P.PAY_AUTOPILOT_MANAGE) && { label: "Autopilot", href: "/payroll/autopilot" },
    can(viewer, P.PAY_EWA_MANAGE) && { label: "Early Pay", href: "/payroll/early-pay" },
    can(viewer, P.PAY_GARNISHMENT_MANAGE) && { label: "Garnishments", href: "/payroll/garnishments" },
    can(viewer, P.PAY_GIVING_MANAGE) && { label: "Giving", href: "/payroll/giving" },
    can(viewer, P.PAY_BENCHMARK_VIEW) && { label: "Benchmarks", href: "/payroll/benchmarks" },
    can(viewer, P.LEDGER_VIEW) && { label: "Accounting", href: "/accounting" },
  ]);
  if (payroll.length) sections.push({ key: "payroll", label: "Payroll", icon: "payroll", href: payroll[0].href, tabs: payroll, admin: true });

  // Routes an employee reaches as one of their own apps, unless a workspace
  // above already owns them for this viewer.
  const owned = new Set(sections.flatMap((s) => s.tabs.flatMap((t) => t.paths ?? [path(t.href)])));
  const meSection = sections.find((s) => s.key === "me");
  if (meSection) {
    const apps = meSection.tabs.find((t) => t.href === "/me/apps")!;
    for (const p of ["/helpdesk", "/projects", "/assets", "/hiring", "/onboarding"]) if (!owned.has(p)) apps.paths!.push(p);
    const expenses = meSection.tabs.find((t) => t.href === "/me/expenses")!;
    if (!owned.has("/expenses")) expenses.paths = ["/me/expenses", "/expenses"];
    const perf = meSection.tabs.find((t) => t.href === "/me/performance")!;
    if (!owned.has("/performance")) perf.paths!.push("/performance");
    if (opts.hasExit) apps.paths!.push("/me/exit");
    const myVisitors = meSection.tabs.find((t) => t.href === "/me/visitors");
    if (myVisitors && !owned.has("/visitors")) myVisitors.paths = ["/me/visitors", "/visitors"];
  }
  const teamSection = sections.find((s) => s.key === "team");
  if (teamSection && !owned.has("/employees")) teamSection.tabs[0].paths = ["/team", "/employees"];
  return sections.map(decorate);
}

// ---- Presentation: zones, labels and page groups ---------------------------------
// Kept apart from the permission logic above: these only name and arrange
// what a viewer may already open. Keys and hrefs never change here.

const SECTION_PRESENTATION: Record<string, { label: string; zone: NavZone }> = {
  home: { label: "Home", zone: "you" },
  inbox: { label: "Inbox", zone: "you" },
  me: { label: "Me", zone: "you" },
  team: { label: "My Team", zone: "you" },
  finances: { label: "My Finances", zone: "you" },
  org: { label: "Org", zone: "company" },
  engage: { label: "Engage", zone: "company" },
  learn: { label: "Learn", zone: "company" },
  hire: { label: "Hire", zone: "work" },
  performance: { label: "Performance", zone: "work" },
  projects: { label: "Projects", zone: "work" },
  time: { label: "Time", zone: "work" },
  payroll: { label: "Payroll", zone: "work" },
  visitors: { label: "Visitors", zone: "work" },
  staffing: { label: "Staffing", zone: "work" },
};

/** Labels that differ from the builder's (tab rows show them in capitals). */
const TAB_LABELS: Record<string, string> = {
  "/inbox": "Take Action",
  "/payroll/runs": "Run Payroll",
  "/performance/one-on-ones": "1:1 Meetings",
  "/performance/okr": "OKRs",
  "/me/changes": "My Details",
};

/** Pages that lead a module's tab row, in this order; the rest follow by heading. */
const LEAD_TABS: Record<string, string[]> = {
  me: ["/me/attendance", "/me/leave", "/me/performance", "/me/expenses", "/me/apps"],
};

/** The headings each workspace's pages sit under, by href prefix order. */
const TAB_GROUPS: Record<string, Array<[string, string[]]>> = {
  me: [
    ["Time", ["/me/attendance", "/me/shifts", "/me/leave", "/me/work-log"]],
    ["Growth", ["/me/performance", "/me/career", "/me/insights"]],
    ["Requests", ["/me/expenses", "/me/helpdesk", "/me/requests", "/me/visitors", "/me/cases"]],
    ["About me", ["/me/changes", "/me/policies", "/me/onboarding", "/me/apps", "/me/verifications"]],
  ],
  org: [
    ["Overview", ["/analytics/summary", "/analytics", "/reports", "/admin/audit", "/insights"]],
    ["Workforce", ["/employees", "/directory", "/org", "/positions", "/workforce-planning", "/contingent"]],
    ["Lifecycle", ["/onboarding", "/probation", "/exits", "/lifecycle", "/admin/change-requests", "/hr-ops", "/activities"]],
    ["Operations", ["/expenses", "/documents", "/assets", "/helpdesk", "/relations"]],
    ["Governance", ["/admin/workflows", "/admin/security", "/compliance-hub", "/admin/compliance", "/admin/accountants", "/admin/setup", "/admin/settings", "/admin/roles"]],
  ],
  hire: [
    ["Pipeline", ["/hiring/requisitions", "/hiring/jobs", "/hiring/candidates", "/hiring/interviews", "/hiring/offers"]],
    ["Sourcing", ["/hiring/pools", "/hiring/sourcing", "/hiring/refer"]],
    ["Operate", ["/hiring/tasks", "/hiring/insights", "/hiring/reports", "/hiring/settings"]],
  ],
  performance: [
    ["Everyday", ["/performance/goals", "/performance/okr", "/performance/one-on-ones", "/performance/feedback-hub"]],
    ["Reviews", ["/performance/reviews", "/performance/operations", "/performance/feedback-templates", "/performance/analytics"]],
    ["Growth", ["/performance/plans", "/performance/pip-ops", "/performance/growth", "/performance/development", "/performance/careers", "/performance/skills", "/performance/mobility"]],
    ["Talent", ["/performance/talent-reviews", "/performance/succession"]],
    ["Setup", ["/performance/settings"]],
  ],
  projects: [
    ["Work", ["/projects?tab=projects", "/projects?tab=time", "/projects/pipeline", "/projects/resources"]],
    ["Money & time", ["/projects?tab=approvals", "/projects?tab=billing", "/projects/billing", "/projects/time-controls"]],
    ["Setup", ["/projects/settings"]],
  ],
  time: [
    ["Today", ["/attendance?tab=today", "/attendance?tab=requests", "/time/insights"]],
    ["Manage", ["/leave", "/attendance?tab=register", "/time/geofences", "/attendance/roster", "/time/overtime"]],
    ["Setup", ["/attendance?tab=shifts", "/time/holidays", "/time/settings", "/time/controls", "/time/leave-controls"]],
  ],
  visitors: [
    ["Front desk", ["/visitors", "/visitors/new", "/visitors/roll-call"]],
    ["Records", ["/visitors/log", "/visitors/devices"]],
    ["Setup", ["/visitors/watchlist", "/visitors/settings"]],
  ],
  payroll: [
    ["Run", ["/payroll/runs", "/payroll/approvals", "/payroll/register", "/payroll/variance", "/payroll/budget", "/payroll/autopilot"]],
    ["Pay", ["/payroll/compensation", "/payroll/salary-overrides", "/payroll/bonuses", "/payroll/fbp", "/payroll/perks", "/payroll/loans", "/payroll/benefits", "/payroll/early-pay", "/payroll/garnishments", "/payroll/giving", "/payroll/benchmarks"]],
    ["Tax & statutory", ["/payroll/tax-proofs", "/payroll/tax-admin", "/payroll/statutory", "/payroll/filings", "/payroll/compliance"]],
    ["Setup", ["/payroll/pay-groups", "/payroll/structures", "/payroll/controls", "/payroll/settings", "/accounting"]],
  ],
};

function decorate(section: NavSection): NavSection {
  const pres = SECTION_PRESENTATION[section.key];
  const groups = TAB_GROUPS[section.key];
  const tabs = section.tabs.map((t) => {
    const href = path(t.href);
    // A heading lists hrefs (with their query, for tabs of one page) or plain paths.
    const group = (groups?.find(([, hrefs]) => hrefs.includes(t.href)) ?? groups?.find(([, hrefs]) => hrefs.includes(href)))?.[0];
    return { ...t, label: TAB_LABELS[href] ?? t.label, ...(group ? { group } : {}) };
  });
  if (groups) {
    // Pages in heading order, so each heading appears once.
    const order = (t: NavTab) => (t.group ? groups.findIndex(([g]) => g === t.group) : groups.length);
    tabs.sort((a, b) => order(a) - order(b));
  }
  const lead = LEAD_TABS[section.key];
  if (lead) {
    const rank = (t: NavTab) => { const i = lead.indexOf(path(t.href)); return i < 0 ? lead.length : i; };
    tabs.sort((a, b) => rank(a) - rank(b));
  }
  return { ...section, label: pres?.label ?? section.label, zone: pres?.zone ?? (section.admin ? "work" : "you"), tabs };
}

/** Where the settings gear in the top bar goes, if anywhere. */
export function settingsLink(viewer: Viewer): string | null {
  return can(viewer, P.ORG_SETTINGS_MANAGE) ? "/admin/settings" : can(viewer, P.ROLE_MANAGE) ? "/admin/roles" : null;
}

/** The quick actions offered by ⌘K, filtered to what this viewer can do. */
export function quickActions(viewer: Viewer): Array<{ label: string; href: string; keywords: string }> {
  const me = !!viewer.employee;
  const list: Array<{ label: string; href: string; keywords: string } | false> = [
    me && { label: "Apply leave", href: "/me/leave?apply=1", keywords: "leave request time off vacation sick" },
    me && { label: "Clock in / out", href: "/me/attendance", keywords: "attendance punch web clock" },
    me && { label: "Request work from home", href: "/me/attendance?request=WFH", keywords: "wfh remote on duty" },
    me && { label: "Request overtime", href: "/me/shifts?tab=requests", keywords: "overtime ot extra hours" },
    me && { label: "Swap a shift", href: "/me/shifts?tab=swaps", keywords: "shift swap trade marketplace roster" },
    me && { label: "Request comp off", href: "/me/leave?compoff=1", keywords: "comp off compensatory holiday worked" },
    me && { label: "Encash leave", href: "/me/leave?encash=1", keywords: "leave encashment" },
    me && { label: "Log work hours", href: "/me/work-log", keywords: "work log timesheet hours daily" },
    canAny(viewer, [P.LEAVE_MANAGE, P.LEAVE_APPROVE]) && { label: "Encash leave for an employee", href: "/time/settings?tab=encash", keywords: "leave encashment on behalf" },
    can(viewer, P.ATTENDANCE_MANAGE) && { label: "Attendance kiosks", href: "/time/settings?tab=kiosks", keywords: "kiosk punch pin tablet" },
    canAny(viewer, [P.ATTENDANCE_MANAGE, P.ATTENDANCE_APPROVE]) && { label: "Geo-fencing workplaces", href: "/time/geofences", keywords: "geofence geo-fence gps location radius map clock-in office site branch warehouse" },
    canAny(viewer, [P.ATTENDANCE_MANAGE, P.ATTENDANCE_APPROVE]) && { label: "Geo-fence attempts log", href: "/time/geofences/audit", keywords: "geofence refused rejected clock-in location audit spoofing" },
    me && { label: "Update my details", href: "/me/changes", keywords: "profile change bank address dependent contact" },
    me && { label: "Request a letter", href: "/me/changes?tab=documents", keywords: "salary certificate noc letter address proof" },
    me && { label: "My ID card", href: "/me/id-card", keywords: "id card badge identity" },
    me && { label: "My privacy", href: "/me/privacy", keywords: "privacy hide birthday data request erasure" },
    me && { label: "My preferences", href: "/me/preferences", keywords: "notifications digest accessibility font contrast" },
    { label: "Sign-in & security", href: "/me/security", keywords: "two factor 2fa authenticator app otp security password recovery codes sign in history" },
    me && { label: "My nominees", href: "/me/nominees", keywords: "nominee pf gratuity insurance share" },
    me && { label: "My timeline", href: "/me/timeline", keywords: "career history anniversary promotion" },
    me && { label: "View my payslips", href: "/finances/pay/payslips", keywords: "salary payslip pay slip" },
    me && { label: "Declare investments", href: "/finances/tax", keywords: "tax declaration 80c regime" },
    me && { label: "Claim a reimbursement", href: "/finances/pay/component-claims", keywords: "fbp reimbursement claim fuel telephone" },
    me && { label: "Declare flexible benefits", href: "/finances/pay/fbp", keywords: "fbp flexible benefit plan declaration special allowance" },
    me && { label: "Apply for a loan", href: "/finances/loans?apply=1", keywords: "loan advance emi" },
    me && { label: "Add an expense", href: "/me/expenses?new=1", keywords: "claim reimbursement expense" },
    me && { label: "Log time", href: "/projects?tab=time", keywords: "timesheet hours project" },
    me && { label: "Raise a helpdesk ticket", href: "/me/helpdesk?new=1", keywords: "help support ticket hr question ask" },
    me && { label: "Request an asset", href: "/me/assets?request=1", keywords: "asset laptop device request" },
    me && { label: "Raise a grievance", href: "/me/cases", keywords: "grievance complaint harassment report concern anonymous whistle" },
    me && { label: "Sign documents", href: "/me/sign", keywords: "e-sign esign signature sign letter envelope" },
    me && { label: "Search the knowledge base", href: "/me/knowledge", keywords: "faq how to answer article help" },
    me && { label: "Book a shared asset", href: "/me/assets/bookings", keywords: "asset booking reserve projector loaner pool" },
    me && { label: "Give praise", href: "/?compose=praise", keywords: "praise kudos appreciation" },
    me && { label: "Create a post", href: "/?compose=post", keywords: "wall post share" },
    me && { label: "Create a poll", href: "/?compose=poll", keywords: "wall poll vote survey" },
    me && { label: "View holidays", href: `/?holidays=${new Date().getFullYear()}`, keywords: "holiday calendar" },
    me && { label: "Schedule a 1:1", href: "/performance/one-on-ones?new=1", keywords: "one on one meeting manager" },
    me && { label: "My courses", href: "/learn/my-courses", keywords: "learning course training lms quiz" },
    me && { label: "Training sessions", href: "/learn/sessions", keywords: "classroom training session workshop register" },
    me && { label: "Internal jobs", href: "/me/career?tab=jobs", keywords: "internal job posting apply mobility transfer" },
    me && { label: "Request a transfer", href: "/me/career?tab=moves", keywords: "transfer relocation move department mobility" },
    me && { label: "My development plan", href: "/me/career?tab=development", keywords: "idp development plan coaching growth" },
    can(viewer, P.SUCCESSION_MANAGE) && { label: "Succession plans", href: "/performance/succession", keywords: "succession successor critical role 9-box talent review" },
    { label: "Employee directory", href: "/directory", keywords: "people colleagues search" },
    { label: "Organisation tree", href: "/directory/tree", keywords: "org chart hierarchy reporting" },
    { label: "Find expertise", href: "/directory/expertise", keywords: "skills certification language expert" },
    can(viewer, P.PAYROLL_VIEW) && { label: "Run payroll", href: "/payroll/runs", keywords: "payroll process month" },
    (can(viewer, P.PAYROLL_APPROVE) || can(viewer, P.SALARY_REVISE)) && { label: "Payroll approvals", href: "/payroll/approvals", keywords: "approve salary revision compensation lock maker checker" },
    can(viewer, P.TAX_DECLARATION_APPROVE) && { label: "Review tax proofs", href: "/payroll/tax-proofs", keywords: "investment declaration proof 80c verify" },
    can(viewer, P.EMPLOYEE_CREATE) && { label: "Add an employee", href: "/employees/new", keywords: "hire onboard new joinee" },
    canAny(viewer, [P.EMPLOYEE_CREATE, P.LEAVE_MANAGE, P.SALARY_REVISE, P.EMPLOYEE_MANAGE_FINANCIALS]) && { label: "Bulk import", href: "/admin/import", keywords: "import csv upload spreadsheet migrate employees balances salary bank" },
    canAny(viewer, [P.API_KEY_MANAGE, P.ATTENDANCE_MANAGE]) && { label: "Integrations", href: "/admin/integrations", keywords: "api key biometric device punch integration token webhook" },
    me && { label: "Raise a request", href: "/me/requests", keywords: "general request letter approval workflow ask" },
    me && { label: "Request access", href: "/me/requests?tab=access", keywords: "access role permission elevated temporary" },
    can(viewer, P.WORKFLOW_MANAGE) && { label: "Workflows and automation", href: "/admin/workflows", keywords: "workflow approval route automation rule trigger escalation sla" },
    can(viewer, P.SECURITY_GOVERN) && { label: "Security and access reviews", href: "/admin/security", keywords: "security access review certification ip allowlist mfa inactive accounts" },
    can(viewer, P.COMPLIANCE_VIEW) && { label: "Compliance", href: "/admin/compliance", keywords: "compliance retention legal hold consent policy acknowledgement audit findings" },
    can(viewer, P.ORG_SETTINGS_MANAGE) && { label: "Custom fields", href: "/admin/settings?tab=fields", keywords: "custom field profile extra attribute dropdown" },
    can(viewer, P.DOCUMENT_MANAGE) && { label: "Document types", href: "/admin/settings?tab=documents", keywords: "document folder type mandatory request upload settings" },
    can(viewer, P.EXIT_MANAGE) && { label: "Notice periods and exit reasons", href: "/admin/settings?tab=exits", keywords: "notice period policy exit reason resignation settings" },
    can(viewer, P.LEDGER_VIEW) && { label: "Accounting", href: "/accounting", keywords: "ledger books journal trial balance" },
    can(viewer, P.REPORT_VIEW) && { label: "Reports", href: "/reports", keywords: "employee reports export" },
    !!viewer.employee && { label: "Clock in from phone", href: "/me/clock", keywords: "mobile clock in out punch selfie location app" },
    can(viewer, P.ANALYTICS_VIEW) && { label: "Org analytics", href: "/analytics/summary", keywords: "analytics headcount attrition dashboard" },
    can(viewer, P.ANALYTICS_VIEW) && { label: "Attrition analysis", href: "/analytics/attrition", keywords: "attrition storyboard exits leavers" },
    canAny(viewer, [P.REQUISITION_MANAGE, P.REQUISITION_VIEW]) && { label: "Raise a requisition", href: "/hiring/requisitions?new=1", keywords: "requisition hire headcount position" },
    can(viewer, P.ASSET_MANAGE) && { label: "Add an asset", href: "/assets/list?new=1", keywords: "asset inventory add" },
    can(viewer, P.ATTENDANCE_APPROVE) && { label: "Attendance approvals", href: "/team/attendance", keywords: "attendance regularize approve" },
    can(viewer, P.OPPORTUNITY_MANAGE) && { label: "Sales pipeline", href: "/projects/pipeline", keywords: "opportunity pipeline deal add" },
    can(viewer, P.RESOURCE_VIEW) && { label: "Resource planner", href: "/projects/resources", keywords: "resource allocation bench planner" },
    me && { label: "Take a survey", href: "/engage/surveys", keywords: "survey poll pulse feedback enps" },
    me && can(viewer, P.VISITOR_INVITE) && { label: "Invite a visitor", href: "/me/visitors", keywords: "visitor guest invite pass reception meeting vms" },
    canAny(viewer, [P.VISITOR_VIEW, P.VISITOR_MANAGE]) && { label: "Visitors today", href: "/visitors", keywords: "visitor front desk reception check in check out vms gate" },
    canAny(viewer, [P.VISITOR_VIEW, P.VISITOR_MANAGE]) && { label: "Emergency roll-call", href: "/visitors/roll-call", keywords: "evacuation fire drill muster roll call who is on site headcount" },
  ];
  // Shortcuts into a module the company has switched off are dropped.
  const off = (href: string) => MODULE_ROUTES.some(([prefix, mod]) => href.startsWith(prefix) && viewer.tenant.disabledModules.includes(mod));
  return list.filter((x): x is { label: string; href: string; keywords: string } => !!x && !off(x.href));
}

/**
 * The "New" menu in the top bar: the few things people start most, for
 * this viewer. Employees first, then what their roles let them begin.
 */
export function createActions(viewer: Viewer): Array<{ label: string; href: string; hint: string }> {
  const me = !!viewer.employee;
  const list: Array<{ label: string; href: string; hint: string } | false> = [
    me && { label: "Apply leave", href: "/me/leave?apply=1", hint: "See your balance and who else is away" },
    me && { label: "Work from home or on duty", href: "/me/attendance?request=WFH", hint: "Ask your manager for a day away from the office" },
    me && { label: "Expense claim", href: "/me/expenses?new=1", hint: "Snap a bill and get reimbursed" },
    me && { label: "Helpdesk ticket", href: "/me/helpdesk?new=1", hint: "Ask HR, IT or finance a question" },
    me && can(viewer, P.VISITOR_INVITE) && { label: "Invite a visitor", href: "/me/visitors", hint: "They get a pass by email; reception expects them" },
    can(viewer, P.VISITOR_MANAGE) && { label: "Walk-in visitor", href: "/visitors/new", hint: "Register someone at the front desk and check them in" },
    me && { label: "Praise a colleague", href: "/?compose=praise", hint: "Say thanks where everyone can see it" },
    can(viewer, P.EMPLOYEE_CREATE) && { label: "Employee", href: "/employees/new", hint: "Add a new joiner and start onboarding" },
    canAny(viewer, [P.REQUISITION_MANAGE, P.REQUISITION_VIEW]) && { label: "Job requisition", href: "/hiring/requisitions?new=1", hint: "Ask for headcount to hire" },
    can(viewer, P.PAYROLL_RUN) && { label: "Payroll run", href: "/payroll/runs", hint: "Process this month's salaries" },
    can(viewer, P.ASSET_MANAGE) && { label: "Asset", href: "/assets/list?new=1", hint: "Add a laptop, phone or other item" },
  ];
  const off = (href: string) => MODULE_ROUTES.some(([prefix, mod]) => href.startsWith(prefix) && viewer.tenant.disabledModules.includes(mod));
  return list.filter((x): x is { label: string; href: string; hint: string } => !!x && !off(x.href));
}

/** Which module a self-service route belongs to, for hiding shortcuts. */
const MODULE_ROUTES: Array<[string, string]> = [
  ["/finances", "payroll"], ["/payroll", "payroll"], ["/accounting", "payroll"],
  ["/me/expenses", "expenses"], ["/expenses", "expenses"],
  ["/me/assets", "assets"], ["/assets", "assets"],
  ["/me/helpdesk", "helpdesk"], ["/helpdesk", "helpdesk"],
  ["/me/performance", "performance"], ["/performance", "performance"],
  ["/hiring", "hire"], ["/projects", "projects"],
  ["/engage", "engage"], ["/wall", "engage"],
  ["/learn", "learn"], ["/analytics", "analytics"], ["/storyboards", "analytics"],
  ["/visitors", "visitors"], ["/me/visitors", "visitors"],
  ["/staffing", "staffing"],
];
