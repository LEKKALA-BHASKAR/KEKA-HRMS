import { prisma } from "@keka/db";
import { json, mobileViewer } from "../../_lib";

/** POST /api/mobile/v1/notifications/read — marks all of this person's notifications read. */
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const { viewer, error } = await mobileViewer(req);
  if (error) return error;
  const r = await prisma.notification.updateMany({ where: { userId: viewer.user.id, tenantId: viewer.tenantId, readAt: null }, data: { readAt: new Date() } });
  return json({ ok: true, message: `${r.count} marked read.` });
}
