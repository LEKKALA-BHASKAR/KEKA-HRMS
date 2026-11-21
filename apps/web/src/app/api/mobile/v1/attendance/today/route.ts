import { json, mobileEmployee, todayJson } from "../../_lib";

/** GET /api/mobile/v1/attendance/today — today's punches, shift and clock-in policy. */
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const { viewer, error } = await mobileEmployee(req);
  if (error) return error;
  return json(await todayJson(viewer));
}
