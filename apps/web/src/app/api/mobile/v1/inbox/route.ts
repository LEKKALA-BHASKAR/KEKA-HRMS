import { approvalsJson, json, mobileViewer } from "../_lib";

/** GET /api/mobile/v1/inbox — leave and attendance requests waiting for this person's decision. */
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const { viewer, error } = await mobileViewer(req);
  if (error) return error;
  return json({ items: await approvalsJson(viewer) });
}
