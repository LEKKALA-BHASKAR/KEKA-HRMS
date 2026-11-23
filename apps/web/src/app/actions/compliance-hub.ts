"use server";

import { PERMISSIONS } from "@keka/rbac";
import { confirmCompliance, undoComplianceConfirmation } from "@keka/services";
import { requireViewer, can } from "@/lib/context";
import { actionDone as done, type ActionState } from "@/lib/forms";

/** Compliance managers mark a law's requirement or a deadline done by hand (or re-open it). */
export async function confirmComplianceAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const v = await requireViewer();
  if (!can(v, PERMISSIONS.COMPLIANCE_MANAGE)) return { ok: false, message: "You do not have access to do that." };
  const r = await confirmCompliance(v.tenantId, String(fd.get("key") ?? ""), String(fd.get("note") ?? ""), v.user.id);
  return r.ok ? done(["/compliance-hub"], "Marked done.") : { ok: false, message: r.message };
}

export async function undoComplianceAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const v = await requireViewer();
  if (!can(v, PERMISSIONS.COMPLIANCE_MANAGE)) return { ok: false, message: "You do not have access to do that." };
  const r = await undoComplianceConfirmation(v.tenantId, String(fd.get("key") ?? ""), v.user.id);
  return r.ok ? done(["/compliance-hub"], "Re-opened.") : { ok: false, message: r.message };
}
