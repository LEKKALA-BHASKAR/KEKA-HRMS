"use server";

import { prisma } from "@keka/db";
import { PERMISSIONS } from "@keka/rbac";
import { grantPartnerAccess, revokePartnerAccess } from "@keka/services";
import { requireViewer, can } from "@/lib/context";
import { actionDone as done, type ActionState } from "@/lib/forms";

/**
 * A company gives an accounting firm read-only access, or takes it away.
 * Only holders of PARTNER_ACCESS_MANAGE (Global Admins) can. A new
 * accountant is emailed a one-time link to set their password.
 */
const deny: ActionState = { ok: false, message: "You do not have access to do that." };
const appUrl = () => (process.env.APP_URL ?? "http://localhost:3100").replace(/\/$/, "");

export async function grantPartnerAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const v = await requireViewer();
  if (!can(v, PERMISSIONS.PARTNER_ACCESS_MANAGE)) return deny;
  const days = String(fd.get("days") ?? "").trim();
  const r = await grantPartnerAccess(v.tenantId, {
    firmName: String(fd.get("firmName") ?? ""), email: String(fd.get("email") ?? ""), name: String(fd.get("name") ?? ""),
    scopes: fd.getAll("scopes").map(String), days: days ? Number(days) : null,
  }, { userId: v.user.id });
  if (!r.ok) return { ok: false, message: r.message, values: Object.fromEntries([...fd.entries()].map(([k, x]) => [k, String(x)])) };
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  await prisma.emailOutbox.create({
    data: {
      tenantId: v.tenantId, toAddress: email, relatedType: "PartnerClientAccess", relatedId: r.accessId,
      subject: `${v.tenant.name} has given ${r.firmName} access on BOSS HR`,
      textBody: r.inviteToken
        ? `${v.tenant.name} has given your firm read-only access on BOSS HR.\n\nSet your password (link valid 7 days):\n${appUrl()}/partner/invite/${r.inviteToken}`
        : `${v.tenant.name} has given your firm read-only access on BOSS HR. Sign in at ${appUrl()}/partner to see it alongside your other clients.`,
    },
  });
  return done(["/admin/accountants"], r.inviteToken ? "Access given. The accountant was emailed a link to set their password." : "Access given. It appears in their accountant portal.");
}

export async function revokePartnerAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const v = await requireViewer();
  if (!can(v, PERMISSIONS.PARTNER_ACCESS_MANAGE)) return deny;
  const r = await revokePartnerAccess(v.tenantId, String(fd.get("id") ?? ""), { userId: v.user.id });
  return r.ok ? done(["/admin/accountants"], "Access revoked.") : { ok: false, message: r.message };
}
