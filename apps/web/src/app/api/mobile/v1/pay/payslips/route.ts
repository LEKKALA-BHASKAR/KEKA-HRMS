import { isMyPayHidden } from "@keka/services";
import { json, mobileEmployee, releasedPayslips } from "../../_lib";

/** GET /api/mobile/v1/pay/payslips — released payslips, newest first. */
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const { viewer, error } = await mobileEmployee(req);
  if (error) return error;
  if (await isMyPayHidden(viewer.tenantId)) return json({ hidden: true, items: [] });
  const items = (await releasedPayslips(viewer)).map(({ runId: _runId, ...p }) => p);
  return json({ hidden: false, items });
}
