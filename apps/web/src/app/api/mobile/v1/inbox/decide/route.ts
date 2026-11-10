import { revalidatePath } from "next/cache";
import { decideTimeRequest, isTimeEntity } from "@/lib/time-decide";
import { json, mobileViewer, readJson, str } from "../../_lib";

/**
 * POST /api/mobile/v1/inbox/decide — { items: [{ entity, id }], decision:
 * "APPROVE" | "REJECT", note }. Each request goes through the same
 * decideTimeRequest as the web (permission, scope, never your own, a
 * reason to reject, the audit entry, the employee's notification).
 */
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const { viewer, error } = await mobileViewer(req);
  if (error) return error;
  const b = await readJson(req);
  const decision = b.decision === "APPROVE" ? "APPROVE" : "REJECT";
  const note = str(b.note, 1000).trim() || null;
  const items = (Array.isArray(b.items) ? b.items : []).slice(0, 100)
    .map((i) => (i && typeof i === "object" ? (i as Record<string, unknown>) : {}))
    .filter((i) => isTimeEntity(i.entity) && typeof i.id === "string");
  if (items.length === 0) return json({ ok: false, message: "Nothing to decide." });
  if (decision === "REJECT" && !note) return json({ ok: false, message: "Give a reason when rejecting.", errors: { note: "Required" } });

  let done = 0;
  const failed: string[] = [];
  for (const i of items) {
    const r = await decideTimeRequest(viewer, i.entity as Parameters<typeof decideTimeRequest>[1], i.id as string, decision, note);
    if (r.ok) done++;
    else failed.push(r.message);
  }
  if (done > 0) for (const p of ["/inbox", "/leave", "/attendance", "/"]) revalidatePath(p);
  const verb = decision === "APPROVE" ? "approved" : "rejected";
  if (done === 0) return json({ ok: false, message: failed[0] ?? "Nothing was decided." });
  return json({
    ok: true,
    message: failed.length
      ? `${done} of ${items.length} requests ${verb}. ${failed.length} could not be: ${failed[0]}`
      : items.length === 1 ? `Request ${verb}.` : `${done} requests ${verb}.`,
  });
}
