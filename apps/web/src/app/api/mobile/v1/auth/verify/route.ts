import { prisma } from "@keka/db";
import { verifyOtp } from "@/lib/auth-policy";
import { readPendingSignIn } from "@/lib/session";
import { TOTP_CHALLENGE, verifyTotpSignIn } from "@/lib/totp-signin";
import { json, notFromApp, readJson, str } from "../../_lib";
import { client, issueSession, logLogin } from "../_issue";

/**
 * POST /api/mobile/v1/auth/verify  { code }, with the pending token from
 * /auth/sign-in sent as the keka_2fa cookie. The same code checks as the
 * web's second step.
 */
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const refused = notFromApp(req);
  if (refused) return refused;
  const pending = await readPendingSignIn();
  if (!pending) return json({ error: "Your sign-in timed out. Start again." }, 400);
  const code = str((await readJson(req)).code, 64);
  const { ip, userAgent } = await client();
  const fail = async (outcome: string, error: string) => {
    await logLogin({ tenantId: pending.tenantId, userId: pending.userId, email: pending.email, ip, userAgent, success: false, outcome });
    return json({ error }, 400);
  };
  if (pending.challengeId === TOTP_CHALLENGE) {
    const r = await verifyTotpSignIn(pending.userId, code);
    if (!r.ok) return fail("TOTP_FAILED", r.reason);
  } else {
    const r = await verifyOtp(pending.challengeId, code);
    if (!r.ok) return fail("OTP_FAILED", r.reason ?? "That code is not right.");
  }
  const user = await prisma.user.findUnique({ where: { id: pending.userId } });
  if (!user || user.loginDisabled || user.isDeactivated) return json({ error: "This account cannot sign in." }, 403);
  await logLogin({ tenantId: pending.tenantId, userId: user.id, email: user.email, ip, userAgent, success: true, outcome: "OK" });
  return issueSession(user);
}
