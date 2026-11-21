import { clockAction } from "@/app/actions/time";
import { actionJson, json, mobileEmployee } from "../../_lib";

/**
 * POST /api/mobile/v1/attendance/punch — clock in or out (multipart form:
 * direction, latitude, longitude, accuracy, mocked, comment, exception,
 * exceptionReason, selfie). Runs the web's clock action with the source
 * recorded as MOBILE, so the attendance policy, geo-fence, selfie rule and
 * approvals apply unchanged.
 */
export const dynamic = "force-dynamic";

const FIELDS = ["direction", "latitude", "longitude", "accuracy", "mocked", "comment", "exception", "exceptionReason"] as const;

export async function POST(req: Request) {
  const { error } = await mobileEmployee(req);
  if (error) return error;
  let incoming: FormData;
  try {
    incoming = await req.formData();
  } catch {
    return json({ error: "Send the punch as a form." }, 400);
  }
  const fd = new FormData();
  for (const k of FIELDS) {
    const v = incoming.get(k);
    if (typeof v === "string" && v) fd.set(k, v.slice(0, 1024));
  }
  fd.set("mode", "mobile");
  const selfie = incoming.get("selfie");
  if (selfie && typeof selfie === "object") fd.set("selfie", selfie);
  return actionJson(await clockAction({}, fd));
}
