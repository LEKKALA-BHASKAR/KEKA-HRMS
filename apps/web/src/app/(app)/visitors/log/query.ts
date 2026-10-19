import type { Prisma } from "@keka/db";
import { VISIT_STATUS_LABEL, type VisitStatusKey } from "@keka/services";

export const LOG_PAGE = 50;

/** The visitor log's filters, read safely from the URL, and the matching query. */
export function visitLogWhere(tenantId: string, sp: Record<string, string | undefined>) {
  const date = (v: string | undefined) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : "");
  const filters = {
    from: date(sp.from), to: date(sp.to),
    status: sp.status && sp.status in VISIT_STATUS_LABEL ? sp.status : "",
    site: (sp.site ?? "").slice(0, 40), q: (sp.q ?? "").trim().slice(0, 80),
  };
  const where: Prisma.VisitWhereInput = {
    tenantId,
    ...(filters.status ? { status: filters.status as VisitStatusKey } : {}),
    ...(filters.site ? { locationId: filters.site } : {}),
    ...(filters.from || filters.to ? {
      expectedAt: {
        ...(filters.from ? { gte: new Date(`${filters.from}T00:00:00+05:30`) } : {}),
        ...(filters.to ? { lt: new Date(new Date(`${filters.to}T00:00:00+05:30`).getTime() + 86_400_000) } : {}),
      },
    } : {}),
    ...(filters.q ? {
      OR: [
        { visitor: { fullName: { contains: filters.q, mode: "insensitive" } } },
        { visitor: { company: { contains: filters.q, mode: "insensitive" } } },
        { host: { firstName: { contains: filters.q, mode: "insensitive" } } },
        { host: { lastName: { contains: filters.q, mode: "insensitive" } } },
      ],
    } : {}),
  };
  return { where, filters };
}
