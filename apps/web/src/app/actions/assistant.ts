"use server";

import { requireViewer } from "@/lib/context";
import { throttled } from "@/lib/throttle";
import { ask, type AssistantAnswer } from "@/lib/assistant";
import { carryOut } from "@/lib/assistant-actions";

/** Ask BOSS a question. Answers only from what this viewer may already see; a few dozen questions per user per ten minutes. */
export async function askBossAction(question: string): Promise<AssistantAnswer | { error: string }> {
  const viewer = await requireViewer();
  const q = String(question ?? "").trim();
  if (!q) return { error: "Type a question." };
  if (throttled(`ask-boss|${viewer.user.id}`, 40, 10 * 60_000)) return { error: "That's a lot of questions in a short time. Try again in a few minutes." };
  return ask(viewer, q);
}

/** Carry out something Ask BOSS proposed and the person confirmed. */
export async function confirmBossAction(token: string): Promise<{ ok: boolean; message: string }> {
  const viewer = await requireViewer();
  if (throttled(`ask-boss-do|${viewer.user.id}`, 30, 10 * 60_000)) return { ok: false, message: "Too many actions in a short time. Try again in a few minutes." };
  return carryOut(viewer, String(token ?? ""));
}
