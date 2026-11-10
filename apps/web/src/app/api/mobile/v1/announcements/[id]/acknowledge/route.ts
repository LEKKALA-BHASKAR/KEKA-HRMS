import { acknowledgeAnnouncement } from "@/app/actions/workplace";
import { formOf, json, mobileEmployee } from "../../../_lib";

/** POST /api/mobile/v1/announcements/:id/acknowledge — "I have read this". */
export const dynamic = "force-dynamic";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { error } = await mobileEmployee(req);
  if (error) return error;
  const { id } = await ctx.params;
  try {
    await acknowledgeAnnouncement(formOf({ announcementId: id }));
  } catch {
    return json({ ok: false, message: "That announcement was not found." });
  }
  return json({ ok: true, message: "Acknowledged. Thank you." });
}
