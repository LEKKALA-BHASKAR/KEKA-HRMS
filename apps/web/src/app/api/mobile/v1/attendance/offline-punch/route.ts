import { syncOfflinePunchAction } from "@/app/actions/time";
import { json, mobileEmployee, readJson } from "../../_lib";

/**
 * POST /api/mobile/v1/attendance/offline-punch — a punch the phone saved
 * without signal: { direction, capturedAt (ms), latitude, longitude,
 * accuracy, comment, userId }. The same rules as the web's offline sync:
 * late ones wait for the manager, another account's punch is refused, and
 * `synced` says the phone can forget it.
 */
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const { error } = await mobileEmployee(req);
  if (error) return error;
  const b = await readJson(req);
  const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const r = await syncOfflinePunchAction({
    direction: b.direction === "out" ? "out" : "in",
    capturedAt: Number(b.capturedAt),
    latitude: n(b.latitude), longitude: n(b.longitude), accuracy: n(b.accuracy),
    comment: typeof b.comment === "string" ? b.comment : null,
    userId: typeof b.userId === "string" ? b.userId : null,
  });
  return json({ ok: !!r.ok, synced: !!r.synced, message: r.message ?? "" });
}
