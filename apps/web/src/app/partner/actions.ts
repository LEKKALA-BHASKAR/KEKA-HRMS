"use server";

import { redirect } from "next/navigation";
import { throttled, clientIp } from "@/lib/throttle";
import { verifyPartnerLogin, acceptPartnerInvite } from "@/lib/partner/auth";
import { createPartnerSession, destroyPartnerSession } from "@/lib/partner/session";
import type { ActionState } from "@/lib/forms";

export async function partnerSignInAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const ip = (await clientIp()) ?? "unknown";
  if (throttled(`partner-signin|${ip}`, 20, 10 * 60_000)) return { ok: false, message: "Too many attempts. Wait a few minutes." };
  const r = await verifyPartnerLogin(String(fd.get("email") ?? ""), String(fd.get("password") ?? ""));
  if (!r.ok) return { ok: false, message: r.message };
  await createPartnerSession(r.user);
  redirect("/partner");
}

export async function partnerAcceptAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const ip = (await clientIp()) ?? "unknown";
  if (throttled(`partner-invite|${ip}`, 20, 10 * 60_000)) return { ok: false, message: "Too many attempts. Wait a few minutes." };
  if (String(fd.get("password")) !== String(fd.get("confirm"))) return { ok: false, message: "The two passwords differ." };
  const r = await acceptPartnerInvite(String(fd.get("token") ?? ""), String(fd.get("password") ?? ""));
  if (!r.ok) return { ok: false, message: r.message };
  await createPartnerSession(r.user);
  redirect("/partner");
}

export async function partnerSignOutAction(): Promise<void> {
  await destroyPartnerSession();
  redirect("/partner/signin");
}
