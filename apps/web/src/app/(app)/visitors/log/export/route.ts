import { prisma } from "@keka/db";
import { istClock, istDate, VISIT_STATUS_LABEL, VISIT_PURPOSE_LABEL } from "@keka/services";
import { requireViewer } from "@/lib/context";
import { writeAudit } from "@/lib/forms";
import { visitorAccess, hostName } from "@/lib/visitors";
import { visitLogWhere } from "../query";

export const dynamic = "force-dynamic";

const cell = (v: unknown) => {
  const s = v === null || v === undefined ? "" : String(v);
  // Quote everything; neutralise formulas so a spreadsheet never runs a cell.
  return `"${(/^[=+\-@]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
};

/** GET /visitors/log/export — the filtered visitor log as CSV (up to 10,000 rows), audited. */
export async function GET(req: Request) {
  const viewer = await requireViewer();
  if (!visitorAccess(viewer).view) return new Response("Forbidden", { status: 403 });
  const sp = Object.fromEntries(new URL(req.url).searchParams);
  const { where } = visitLogWhere(viewer.tenantId, sp);
  const rows = await prisma.visit.findMany({
    where, orderBy: { expectedAt: "desc" }, take: 10_000,
    include: { visitor: true, host: { select: { firstName: true, lastName: true, displayName: true, employeeNumber: true } }, location: { select: { name: true } } },
  });
  const head = ["Visitor", "Company", "Mobile", "Email", "Host", "Host number", "Site", "Purpose", "Expected date", "Expected time", "Checked in", "Checked out", "Badge", "Status", "Guests", "Vehicle", "Watchlist"];
  const lines = rows.map((v) => [
    v.visitor.fullName, v.visitor.company, v.visitor.phone, v.visitor.email, hostName(v.host), v.host.employeeNumber, v.location?.name,
    VISIT_PURPOSE_LABEL[v.purpose], istDate(v.expectedAt), istClock(v.expectedAt),
    v.checkedInAt ? `${istDate(v.checkedInAt)} ${istClock(v.checkedInAt)}` : "", v.checkedOutAt ? `${istDate(v.checkedOutAt)} ${istClock(v.checkedOutAt)}` : "",
    v.badgeNumber, VISIT_STATUS_LABEL[v.status], v.guests, v.vehicleNumber, v.watchlistHit ? "Yes" : "",
  ].map(cell).join(","));
  await writeAudit(viewer, { module: "VISITOR", action: "EXPORT", entityType: "Visit", summary: `Exported the visitor log (${rows.length} visits)` });
  return new Response([head.map(cell).join(","), ...lines].join("\r\n"), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="visitor-log-${new Date().toISOString().slice(0, 10)}.csv"`, "cache-control": "no-store" },
  });
}
