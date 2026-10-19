"use server";

import { requireViewer } from "@/lib/context";
import { throttled } from "@/lib/throttle";
import { ask, type AssistantAnswer } from "@/lib/assistant";

/** Ask BOSS a question. Answers only from what this viewer may already see; a few dozen questions per user per ten minutes. */
export async function askBossAction(question: string): Promise<AssistantAnswer | { error: string }> {
  const viewer = await requireViewer();
  const q = String(question ?? "").trim();
  if (!q) return { error: "Type a question." };
  if (throttled(`ask-boss|${viewer.user.id}`, 40, 10 * 60_000)) return { error: "That's a lot of questions in a short time. Try again in a few minutes." };
  return ask(viewer, q);
}
