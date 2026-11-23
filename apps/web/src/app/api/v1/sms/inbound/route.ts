import { authenticateApiKey, receiveSms } from "@keka/services";
import { json } from "../../_lib";

/**
 * POST /api/v1/sms/inbound — replies to staffing texts, forwarded by your
 * SMS provider's webhook. Authenticated by an API key with the sms:inbound
 * scope; the key decides the company.
 *
 *   { "from": "+919845012345", "body": "STOP" }
 *
 * Every reply is logged on the candidate. A reply of just STOP (END, QUIT,
 * UNSUBSCRIBE, CANCEL) opts the number out and blocks anything queued;
 * START (YES, UNSTOP) opts it back in. Form-encoded bodies (From / Body,
 * as most providers send) are accepted too.
 */
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const auth = await authenticateApiKey(req.headers.get("authorization"), "sms:inbound");
  if (!auth.ok) return json({ error: auth.message }, auth.status);
  let from = "", body = "";
  const type = req.headers.get("content-type") ?? "";
  try {
    if (type.includes("application/x-www-form-urlencoded") || type.includes("multipart/form-data")) {
      const fd = await req.formData();
      from = String(fd.get("From") ?? fd.get("from") ?? ""); body = String(fd.get("Body") ?? fd.get("body") ?? "");
    } else {
      const j = (await req.json()) as { from?: unknown; body?: unknown };
      from = typeof j?.from === "string" ? j.from : ""; body = typeof j?.body === "string" ? j.body : "";
    }
  } catch { return json({ error: "Send JSON { \"from\": \"+91…\", \"body\": \"…\" }." }, 400); }
  if (!from || !body.trim()) return json({ error: "Both from and body are required." }, 400);
  const r = await receiveSms(auth.caller.tenantId, from, body);
  return r.ok ? json({ ok: true, keyword: r.keyword }) : json({ error: r.message }, 422);
}
