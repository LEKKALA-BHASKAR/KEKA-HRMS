import { authenticateApiKey, ingestVmsEvents, MAX_VMS_EVENTS } from "@keka/services";
import { json } from "../../_lib";

/**
 * POST /api/v1/vms/events — events from cameras, NVR video analytics, door
 * controllers and kiosks. Authenticated by an API key with the vms:events
 * scope; the key decides the company, and each event must come from a
 * device registered under Visitors › Devices.
 *
 *   { "events": [ { "deviceSerial": "CAM-BLR-01", "kind": "ENTRY", "passCode": "ABCD-2345",
 *                   "occurredAt": "2026-10-20T10:02:11+05:30", "externalId": "evt-88121" } ] }
 *
 * kind: FACE_MATCH, FACE_UNKNOWN, WATCHLIST_MATCH, ANPR, OCCUPANCY,
 * TAILGATING, LOITERING, DOOR_FORCED, ENTRY, EXIT, OTHER. Optional fields:
 * passCode, employeeCode, personName, plate, count, confidence (0–1),
 * snapshotUrl (https), externalId (makes resends harmless). The response
 * counts what was accepted, duplicates and rejections (by index), and what
 * BOSS did with each event. GET with the same key checks the connection.
 */
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const auth = await authenticateApiKey(req.headers.get("authorization"), "vms:events");
  if (!auth.ok) return json({ error: auth.message }, auth.status);
  return json({ ok: true, maxEventsPerRequest: MAX_VMS_EVENTS });
}

export async function POST(req: Request) {
  const auth = await authenticateApiKey(req.headers.get("authorization"), "vms:events");
  if (!auth.ok) return json({ error: auth.message }, auth.status);
  let body: unknown;
  try { body = await req.json(); } catch { return json({ error: "The body must be JSON." }, 400); }
  const events = (body as { events?: unknown })?.events;
  if (!Array.isArray(events) || events.length === 0) return json({ error: "Send { \"events\": [ ... ] } with at least one event." }, 400);
  if (events.length > MAX_VMS_EVENTS) return json({ error: `Send at most ${MAX_VMS_EVENTS} events per request.` }, 413);
  const result = await ingestVmsEvents(auth.caller.tenantId, events.map((e) => (e && typeof e === "object" ? e : {})));
  return json(result, result.accepted === 0 && result.duplicates === 0 ? 422 : 200);
}
