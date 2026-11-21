import "server-only";
import { NextResponse } from "next/server";
import { prisma } from "@keka/db";
import { PERMISSIONS } from "@keka/rbac";
import { isMyPayHidden, resolveTimePolicy, localDateKey } from "@keka/services";
import { can, getViewer, type Viewer } from "@/lib/context";
import { clockGeo } from "@/lib/clock-geo";
import { TIME_CATEGORIES, CATEGORY_COLUMNS, listApprovals, type ApprovalRow } from "@/lib/time-approvals";
import type { ActionState } from "@/lib/forms";

/**
 * The mobile API (/api/mobile/v1) used by the BOSS HRMS phone app
 * (apps/mobile). It is a thin layer: every write goes through the same
 * server action the web form uses, and every read through the same scoped
 * queries, so permissions, validation and audit are identical.
 *
 * Authentication is the web session itself. The app keeps the signed
 * session token in the phone's keystore and sends it as the `keka_session`
 * cookie, so expiry, "sign out everywhere", password changes and disabled
 * logins apply to the phone exactly as to a browser.
 *
 * Every call must carry `X-Boss-Client: boss-mobile/…`. A browser cannot
 * send that header to another site without a CORS preflight this API never
 * approves, so a web page elsewhere cannot use someone's session here.
 */

export const json = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

const CLIENT_HEADER = "x-boss-client";

/** Refuses anything that is not the mobile app. */
export function notFromApp(req: Request): NextResponse | null {
  const h = req.headers.get(CLIENT_HEADER) ?? "";
  return h.startsWith("boss-mobile/") ? null : json({ error: "This endpoint is for the BOSS HRMS mobile app." }, 403);
}

/** The signed-in viewer, or the response to send instead. */
export async function mobileViewer(req: Request): Promise<{ viewer: Viewer; error: null } | { viewer: null; error: NextResponse }> {
  const refused = notFromApp(req);
  if (refused) return { viewer: null, error: refused };
  const viewer = await getViewer();
  if (!viewer) return { viewer: null, error: json({ error: "Your session has ended. Sign in again." }, 401) };
  return { viewer, error: null };
}

/** Same, for the employee's own records: a login without an employee record gets a clear 403. */
export async function mobileEmployee(req: Request) {
  const r = await mobileViewer(req);
  if (r.error) return r;
  if (!r.viewer.employee) return { viewer: null, error: json({ error: "This login is not linked to an employee record." }, 403) };
  return r as { viewer: Viewer & { employee: NonNullable<Viewer["employee"]> }; error: null };
}

/** Builds the FormData a server action expects from plain values. */
export function formOf(values: Record<string, string | number | boolean | null | undefined>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(values)) if (v !== null && v !== undefined && v !== "") fd.set(k, String(v));
  return fd;
}

/** A server action's outcome as the app reads it. */
export function actionJson(state: ActionState) {
  return json({ ok: !!state.ok, message: state.message ?? (state.ok ? "Done." : "That did not work."), errors: state.errors ?? {}, data: state.data ?? {} });
}

export async function readJson(req: Request): Promise<Record<string, unknown>> {
  try {
    const body = await req.json();
    return body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export const str = (v: unknown, max = 2000) => (typeof v === "string" ? v.slice(0, max) : v == null ? "" : String(v).slice(0, max));

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const monthLabel = (year: number, month1: number) => `${MONTHS[month1 - 1]} ${year}`;
export const dayKey = (d: Date) => d.toISOString().slice(0, 10);
const num = (v: unknown) => Number(v ?? 0);
const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
};

// ---------------------------------------------------------------------------
//  Who is signed in
// ---------------------------------------------------------------------------

export async function meJson(viewer: Viewer) {
  const e = viewer.employee;
  const [placement, payHidden] = await Promise.all([
    e ? prisma.employee.findFirst({ where: { id: e.id, tenantId: viewer.tenantId }, select: { location: { select: { name: true } } } }) : null,
    isMyPayHidden(viewer.tenantId),
  ]);
  return {
    user: { id: viewer.user.id, email: viewer.user.email, mustChangePassword: viewer.user.mustChangePassword },
    employee: e
      ? {
          id: e.id, number: e.employeeNumber, name: e.displayName, firstName: e.firstName,
          title: e.jobTitleName, department: e.departmentName, location: placement?.location?.name ?? null, photoUrl: e.photoUrl,
        }
      : null,
    tenant: { name: viewer.tenant.name, subdomain: viewer.tenant.subdomain, currency: viewer.tenant.currency },
    roles: viewer.roleNames,
    can: {
      approveLeave: can(viewer, PERMISSIONS.LEAVE_APPROVE),
      approveAttendance: can(viewer, PERMISSIONS.ATTENDANCE_APPROVE),
      viewPay: !payHidden,
    },
  };
}

// ---------------------------------------------------------------------------
//  Today's attendance (Home and Shift)
// ---------------------------------------------------------------------------

export async function todayJson(viewer: Viewer & { employee: NonNullable<Viewer["employee"]> }) {
  const employeeId = viewer.employee.id;
  const now = new Date();
  const policy = await resolveTimePolicy(employeeId, now);
  const [geo, shiftRow] = await Promise.all([
    clockGeo(employeeId, { policy }),
    policy.defaultShiftId ? prisma.shift.findFirst({ where: { id: policy.defaultShiftId, tenantId: viewer.tenantId }, select: { name: true } }) : null,
  ]);
  const tz = policy.tzOffset;
  const dayStart = new Date(new Date(`${localDateKey(now, tz)}T00:00:00Z`).getTime() - tz * 60_000);
  const punches = await prisma.attendanceLog.findMany({
    where: { employeeId, tenantId: viewer.tenantId, status: { not: "REJECTED" }, timestamp: { gte: dayStart, lt: new Date(dayStart.getTime() + 86_400_000) } },
    orderBy: { timestamp: "asc" },
    select: { id: true, timestamp: true, direction: true, source: true, status: true },
  });
  // Each IN opens a session and the next OUT closes it, as the clock page pairs them.
  let openSince: Date | null = null;
  let closed = 0;
  for (const p of punches) {
    if (p.direction === 0) openSince ??= p.timestamp;
    else if (openSince) {
      closed += (p.timestamp.getTime() - openSince.getTime()) / 60_000;
      openSince = null;
    }
  }
  const s = policy.defaultShift;
  const start = toMin(s.startTime), end = toMin(s.endTime);
  const span = (end - start + 1440) % 1440 || 1440;
  const required = s.isFlexible && s.requiredHours ? Math.round(s.requiredHours * 60) : Math.max(0, span - (s.breakMinutes ?? 0));
  return {
    now: now.toISOString(),
    clockedInSince: openSince?.toISOString() ?? null,
    closedMinutes: Math.round(closed),
    punches: punches.map((p) => ({ id: p.id, at: p.timestamp.toISOString(), direction: p.direction === 0 ? "IN" : "OUT", source: p.source, pending: p.status === "PENDING" })),
    shift: { name: shiftRow?.name ?? "General", startMinute: start, endMinute: end, requiredMinutes: required, graceMinutes: policy.rules.graceMinutes },
    policy: {
      allowed: policy.allowMobileClockIn,
      requireComment: policy.requireClockInComment,
      requireLocation: policy.requireGeofence,
      requireSelfie: policy.requireSelfie,
      maxAccuracyM: geo.maxAccuracyM,
      fences: geo.fences,
    },
  };
}

// ---------------------------------------------------------------------------
//  Approvals (leave and attendance requests this viewer can decide)
// ---------------------------------------------------------------------------

const DAY = 86_400_000;

function approvalJson(r: ApprovalRow) {
  const cat = TIME_CATEGORIES.find((c) => c.key === r.cat)!;
  const columns = CATEGORY_COLUMNS[r.cat];
  const label = (key: string) => columns.find((c) => c.key === key)?.label ?? key;
  const details = Object.entries(r.cells)
    .filter(([k, v]) => v && !["type", "dates", "note"].includes(k))
    .map(([k, v]) => ({ label: label(k), value: v }));
  return {
    id: r.id,
    entity: r.entity,
    category: r.cat,
    categoryLabel: cat.label,
    employee: { id: r.employee.id, name: r.employee.name, number: r.employee.number, department: r.employee.department, photoUrl: r.employee.photoUrl, title: null },
    title: r.cells.type || cat.label,
    dates: r.cells.dates || null,
    details,
    note: r.cells.note || r.decisionNote || null,
    requestedOn: r.requestedOn.toISOString(),
    canDecide: r.canDecide,
    // "Urgent" here means it has waited more than three days, the same line
    // the HR dashboard uses to flag requests that need a nudge.
    urgent: Date.now() - r.requestedOn.getTime() > 3 * DAY,
  };
}

/** Everything pending that this viewer may decide, oldest first. */
export async function approvalsJson(viewer: Viewer) {
  const lists = await Promise.all(
    TIME_CATEGORIES.filter((c) => can(viewer, c.permission)).map((c) => listApprovals(viewer, c.key, { scope: "admin", status: "PENDING", take: 50 })),
  );
  const rows = lists.flat().sort((a, b) => a.requestedOn.getTime() - b.requestedOn.getTime());
  // Add job titles for the cards.
  const titles = new Map(
    (await prisma.employee.findMany({ where: { tenantId: viewer.tenantId, id: { in: [...new Set(rows.map((r) => r.employee.id))] } }, select: { id: true, jobTitleName: true } }))
      .map((e) => [e.id, e.jobTitleName]),
  );
  return rows.map((r) => {
    const j = approvalJson(r);
    return { ...j, employee: { ...j.employee, title: titles.get(r.employee.id) ?? null } };
  });
}

// ---------------------------------------------------------------------------
//  Pay
// ---------------------------------------------------------------------------

export async function releasedPayslips(viewer: Viewer & { employee: NonNullable<Viewer["employee"]> }, take = 24) {
  const slips = await prisma.payslip.findMany({
    where: { employeeId: viewer.employee.id, isSegregated: false, status: "RELEASED", run: { tenantId: viewer.tenantId, status: "FINALIZED" } },
    orderBy: [{ year: "desc" }, { month: "desc" }],
    take,
    select: { id: true, year: true, month: true, netPay: true, releasedAt: true, runId: true },
  });
  const totals = new Map(
    (await prisma.payrollRunEmployee.findMany({
      where: { employeeId: viewer.employee.id, runId: { in: slips.map((s) => s.runId) } },
      select: { runId: true, grossEarnings: true, totalDeductions: true },
    })).map((t) => [t.runId, t]),
  );
  return slips.map((s) => ({
    id: s.id, year: s.year, month: s.month, label: monthLabel(s.year, s.month), netPay: num(s.netPay),
    gross: totals.has(s.runId) ? num(totals.get(s.runId)!.grossEarnings) : null,
    deductions: totals.has(s.runId) ? num(totals.get(s.runId)!.totalDeductions) : null,
    releasedAt: s.releasedAt?.toISOString() ?? null,
    runId: s.runId,
  }));
}
