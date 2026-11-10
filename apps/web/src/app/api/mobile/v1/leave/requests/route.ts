import { applyLeaveAction } from "@/app/actions/time";
import { actionJson, formOf, mobileEmployee, readJson, str } from "../../_lib";

/**
 * POST /api/mobile/v1/leave/requests — { leaveTypeId, fromDate, toDate,
 * fromPortion, toPortion, reason, intent: "preview" | "apply" }. The web's
 * apply-leave action: "preview" checks the rules and balance without saving.
 */
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const { error } = await mobileEmployee(req);
  if (error) return error;
  const b = await readJson(req);
  return actionJson(await applyLeaveAction({}, formOf({
    leaveTypeId: str(b.leaveTypeId, 64), fromDate: str(b.fromDate, 10), toDate: str(b.toDate, 10),
    fromPortion: str(b.fromPortion, 16), toPortion: str(b.toPortion, 16), reason: str(b.reason, 500),
    intent: b.intent === "preview" ? "preview" : "apply",
  })));
}
