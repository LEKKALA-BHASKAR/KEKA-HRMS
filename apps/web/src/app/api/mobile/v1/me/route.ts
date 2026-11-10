import { json, meJson, mobileViewer } from "../_lib";

/** GET /api/mobile/v1/me — who is signed in and what they may do. */
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const { viewer, error } = await mobileViewer(req);
  if (error) return error;
  return json(await meJson(viewer));
}
