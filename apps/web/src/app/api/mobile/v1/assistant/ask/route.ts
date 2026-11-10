import { askBossAction } from "@/app/actions/assistant";
import { json, mobileViewer, readJson, str } from "../../_lib";

/**
 * POST /api/mobile/v1/assistant/ask — { question }. Ask BOSS, answering
 * only from what this person may already see, with the web's rate limit.
 */
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const { error } = await mobileViewer(req);
  if (error) return error;
  return json(await askBossAction(str((await readJson(req)).question, 500)));
}
