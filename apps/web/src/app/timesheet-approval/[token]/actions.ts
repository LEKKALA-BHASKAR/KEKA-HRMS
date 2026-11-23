"use server";

import { decideTimesheetByLink } from "@keka/services";
import { throttled, clientIp } from "@/lib/throttle";
import type { ActionState } from "@/lib/forms";

/**
 * A client contact approves or rejects a week from the emailed link. There
 * is no session: the unguessable one-time token is the authority, and
 * attempts are rate-limited by address.
 */
export async function decideTimesheetLinkAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const ip = (await clientIp()) ?? "unknown";
  if (throttled(`ts-approve|${ip}`, 30, 10 * 60_000)) return { ok: false, message: "Too many attempts. Wait a few minutes and try again." };
  const approve = fd.get("decision") === "approve";
  const r = await decideTimesheetByLink(String(fd.get("token") ?? ""), approve, { name: String(fd.get("name") ?? ""), reason: String(fd.get("reason") ?? "") || null });
  return r.ok ? { ok: true, message: approve ? "Thank you — the timesheet is approved." : "Thank you — the timesheet was sent back for correction." } : { ok: false, message: r.message };
}
