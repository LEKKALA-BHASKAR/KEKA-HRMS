import { raiseAttendanceRequestAction } from "@/app/actions/time";
import { actionJson, formOf, mobileEmployee, readJson, str } from "../../_lib";

/**
 * POST /api/mobile/v1/attendance/requests — { type: ADJUSTMENT |
 * REGULARISATION | WORK_FROM_HOME | ON_DUTY, fromDate, toDate, inTime,
 * outTime, reason }. The web's attendance-request action.
 */
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const { error } = await mobileEmployee(req);
  if (error) return error;
  const b = await readJson(req);
  return actionJson(await raiseAttendanceRequestAction({}, formOf({
    type: str(b.type, 32), fromDate: str(b.fromDate, 10), toDate: str(b.toDate, 10),
    inTime: str(b.inTime, 5), outTime: str(b.outTime, 5), reason: str(b.reason, 500),
  })));
}
