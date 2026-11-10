import { signPendingToken } from "@/lib/session";
import { checkPassword } from "@/lib/sign-in-flow";
import { json, notFromApp, readJson, str } from "../../_lib";
import { client, issueSession } from "../_issue";

/**
 * POST /api/mobile/v1/auth/sign-in  { company, email, password }
 *
 * The same checks as the web sign-in (lib/sign-in-flow). Answers with the
 * session token, or with a short-lived pending token when a code is needed
 * (POST it back to /auth/verify as the keka_2fa cookie).
 */
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const refused = notFromApp(req);
  if (refused) return refused;
  const body = await readJson(req);
  const email = str(body.email, 254).trim().toLowerCase();
  const subdomain = str(body.company, 63).trim().toLowerCase();
  const { ip, userAgent } = await client();
  const step = await checkPassword({ subdomain, email, password: str(body.password, 256), ip, userAgent });
  if (!step.ok) return json({ error: step.error }, 400);
  if (step.second) {
    const pendingToken = await signPendingToken({ userId: step.user.id, tenantId: step.user.tenantId, email, challengeId: step.second.challengeId });
    return json({ status: "second_factor", method: step.second.method, pendingToken });
  }
  return issueSession(step.user);
}
