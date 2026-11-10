import { cancelLeaveAction } from "@/app/actions/time";
import { actionJson, formOf, mobileEmployee } from "../../../../_lib";

/** POST /api/mobile/v1/leave/requests/:id/cancel — withdraw or cancel your leave. */
export const dynamic = "force-dynamic";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { error } = await mobileEmployee(req);
  if (error) return error;
  const { id } = await ctx.params;
  return actionJson(await cancelLeaveAction({}, formOf({ requestId: id })));
}
