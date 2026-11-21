import { prisma } from "@keka/db";
import { json, mobileViewer } from "../../_lib";

/**
 * POST /api/mobile/v1/auth/sign-out — records the sign-out. The phone
 * deletes its token; "Sign out everywhere" on the web revokes every token
 * at once.
 */
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const { viewer, error } = await mobileViewer(req);
  if (error) return error;
  await prisma.auditLog.create({
    data: { tenantId: viewer.tenantId, module: "AUTH", action: "LOGOUT", entityType: "User", entityId: viewer.user.id, actorId: viewer.user.id, actorLabel: viewer.user.email, summary: `${viewer.user.email} signed out on the mobile app` },
  });
  return json({ ok: true, message: "Signed out." });
}
