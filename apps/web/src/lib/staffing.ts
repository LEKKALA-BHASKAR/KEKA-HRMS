import "server-only";
import { PERMISSIONS } from "@keka/rbac";
import { can, type Viewer } from "./context";
import { companyUrl } from "./tenant-host-shared";

/**
 * Who may do what on the staffing desk. Viewing needs STAFFING_VIEW;
 * recruiting (job orders, submissions, placements, credentials, time) needs
 * STAFFING_MANAGE; approving placements and rate changes needs
 * STAFFING_APPROVE; margins, commissions and invoices need STAFFING_FINANCE.
 */

const P = PERMISSIONS;

export interface StaffingAccess { view: boolean; manage: boolean; approve: boolean; finance: boolean; settings: boolean }

export function staffingAccess(viewer: Viewer): StaffingAccess {
  const on = !viewer.tenant.disabledModules.includes("staffing");
  const manage = on && can(viewer, P.STAFFING_MANAGE);
  const approve = on && can(viewer, P.STAFFING_APPROVE);
  const finance = on && can(viewer, P.STAFFING_FINANCE);
  const settings = on && can(viewer, P.STAFFING_SETTINGS);
  return { view: on && (can(viewer, P.STAFFING_VIEW) || manage || approve || finance), manage, approve, finance, settings };
}

export function timesheetApprovalUrl(viewer: Viewer, token: string): string {
  return `${companyUrl(viewer.tenant.subdomain)}/timesheet-approval/${token}`;
}

export function tempTimeUrl(viewer: Viewer, token: string): string {
  return `${companyUrl(viewer.tenant.subdomain)}/temp-time/${token}`;
}

export const inr = (v: number | null | undefined) => {
  if (v === null || v === undefined) return "—";
  const n = Number(v);
  return `₹${n.toLocaleString("en-IN", Number.isInteger(n) ? { maximumFractionDigits: 0 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const ymd = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : "—");
export const label = (s: string) => s.charAt(0) + s.slice(1).toLowerCase().replace(/_/g, " ");
