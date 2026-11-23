"use server";

import { prisma } from "@keka/db";
import { placementForTemp, saveStaffTimesheet, submitTimesheet } from "@keka/services";
import { throttled, clientIp } from "@/lib/throttle";
import { companyUrl } from "@/lib/tenant-host-shared";
import type { ActionState } from "@/lib/forms";

/**
 * A temp enters and submits their own week from their placement link (no
 * login). The link is unguessable and stops working when the placement
 * ends; attempts are rate-limited by address. Submitting sends the client
 * approver their own one-time approval link.
 */
export async function tempTimesheetAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const ip = (await clientIp()) ?? "unknown";
  if (throttled(`temp-time|${ip}`, 40, 10 * 60_000)) return { ok: false, message: "Too many attempts. Wait a few minutes and try again." };
  const tok = String(fd.get("token") ?? "");
  const p = await placementForTemp(tok);
  if (!p) return { ok: false, message: "This link is no longer active." };
  const week = new Date(`${String(fd.get("weekStart") ?? "")}T00:00:00Z`);
  if (Number.isNaN(week.getTime())) return { ok: false, message: "Choose the week." };
  const days = [0, 1, 2, 3, 4, 5, 6].map((i) => { const raw = String(fd.get(`d${i}`) ?? "").trim(); return raw === "" ? 0 : Number(raw); });
  const who = { userId: null, label: `Temp: ${p.candidate.firstName} ${p.candidate.lastName}` };
  const saved = await saveStaffTimesheet(p.tenantId, p.id, week, days, String(fd.get("note") ?? "") || null, who);
  if (!saved.ok) return { ok: false, message: saved.message };
  if (fd.get("andSubmit") !== "1") return { ok: true, message: "Saved. Submit it when the week is complete." };
  const tenant = await prisma.tenant.findUniqueOrThrow({ where: { id: p.tenantId }, select: { subdomain: true } });
  const sent = await submitTimesheet(p.tenantId, saved.id, who, (t) => `${companyUrl(tenant.subdomain)}/timesheet-approval/${t}`);
  return sent.ok ? { ok: true, message: "Submitted. Your client contact has been asked to approve it." } : { ok: false, message: `Saved, but not submitted: ${sent.message}` };
}
