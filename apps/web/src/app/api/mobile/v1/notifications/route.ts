import { prisma } from "@keka/db";
import { json, mobileViewer } from "../_lib";

/** GET /api/mobile/v1/notifications — the latest 50, and how many are unread. */
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const { viewer, error } = await mobileViewer(req);
  if (error) return error;
  const where = { userId: viewer.user.id, tenantId: viewer.tenantId };
  const [rows, unread] = await Promise.all([
    prisma.notification.findMany({ where, orderBy: { createdAt: "desc" }, take: 50, select: { id: true, title: true, body: true, kind: true, createdAt: true, readAt: true } }),
    prisma.notification.count({ where: { ...where, readAt: null } }),
  ]);
  return json({ unread, items: rows.map((n) => ({ id: n.id, title: n.title, body: n.body, kind: n.kind, at: n.createdAt.toISOString(), read: !!n.readAt })) });
}
