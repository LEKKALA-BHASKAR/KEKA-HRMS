"use server";

import { answerNps } from "@keka/services";
import { throttled, clientIp } from "@/lib/throttle";
import type { ActionState } from "@/lib/forms";

/** A temp or client answers the one-question survey from the emailed link (no login; the token is the authority). */
export async function answerNpsAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const ip = (await clientIp()) ?? "unknown";
  if (throttled(`nps|${ip}`, 30, 10 * 60_000)) return { ok: false, message: "Too many attempts. Wait a few minutes and try again." };
  const r = await answerNps(String(fd.get("token") ?? ""), Number(fd.get("score")), String(fd.get("comment") ?? "") || null);
  return r.ok ? { ok: true, message: "Thank you — your answer is recorded." } : { ok: false, message: r.message };
}
