import "server-only";
import { prisma } from "@keka/db";
import { PERMISSIONS } from "@keka/rbac";
import { can, type Viewer } from "./context";
import { companyUrl } from "./tenant-host-shared";

/**
 * Who may do what with visits. The front desk (VISITOR_MANAGE) and anyone
 * with VISITOR_VIEW see every visit; a host sees the visits they host and
 * decides their own walk-ins. Every lookup is fenced by the viewer's tenant.
 */

const P = PERMISSIONS;

export interface VisitorAccess { view: boolean; manage: boolean; settings: boolean; invite: boolean }

export function visitorAccess(viewer: Viewer): VisitorAccess {
  const on = !viewer.tenant.disabledModules.includes("visitors");
  return {
    view: on && (can(viewer, P.VISITOR_VIEW) || can(viewer, P.VISITOR_MANAGE)),
    manage: on && can(viewer, P.VISITOR_MANAGE),
    settings: on && can(viewer, P.VISITOR_SETTINGS),
    invite: on && !!viewer.employee && can(viewer, P.VISITOR_INVITE),
  };
}

export const VISIT_DETAIL_INCLUDE = {
  visitor: true,
  host: { select: { id: true, userId: true, firstName: true, lastName: true, displayName: true, photoUrl: true, jobTitleName: true, mobile: true } },
  location: { select: { id: true, name: true, city: true } },
  events: { orderBy: { occurredAt: "desc" as const }, take: 20, include: { device: { select: { name: true, zone: true } } } },
};

/** A visit the viewer may open: anyone at the desk, or its host. */
export async function visitForViewer(viewer: Viewer, id: string) {
  const access = visitorAccess(viewer);
  const visit = await prisma.visit.findFirst({ where: { id, tenantId: viewer.tenantId }, include: VISIT_DETAIL_INCLUDE });
  if (!visit) return null;
  const isHost = !!viewer.employee && visit.hostEmployeeId === viewer.employee.id;
  if (!access.view && !isHost) return null;
  return { visit, isHost, access };
}

export const hostName = (e: { displayName: string | null; firstName: string; lastName: string }) => e.displayName ?? `${e.firstName} ${e.lastName}`.trim();

/** The visitor's own pass page, on the company's address. */
export function passUrl(viewer: Viewer, passToken: string): string {
  return `${companyUrl(viewer.tenant.subdomain)}/visit/${passToken}`;
}

export function kioskUrl(viewer: Viewer, token: string): string {
  return `${companyUrl(viewer.tenant.subdomain)}/visitor-kiosk/${token}`;
}

export async function siteOptions(tenantId: string) {
  const rows = await prisma.location.findMany({ where: { tenantId }, select: { id: true, name: true }, orderBy: { name: "asc" } });
  return rows.map((r) => ({ value: r.id, label: r.name }));
}

export async function hostOptions(tenantId: string) {
  const rows = await prisma.employee.findMany({
    where: { tenantId, status: { notIn: ["EXITED"] } },
    select: { id: true, firstName: true, lastName: true, displayName: true, employeeNumber: true },
    orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
  });
  return rows.map((e) => ({ value: e.id, label: `${hostName(e)} (${e.employeeNumber})` }));
}

/** Midnight to midnight in India for the day containing `now`, as UTC instants. */
export function istDayBounds(now = new Date()): { start: Date; end: Date } {
  const ist = new Date(now.getTime() + 330 * 60_000);
  const start = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate()) - 330 * 60_000);
  return { start, end: new Date(start.getTime() + 86_400_000) };
}
