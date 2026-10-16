import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@keka/db";
import { safeCsv, GEO_OUTCOME_LABEL } from "@keka/services";
import { getViewer } from "@/lib/context";
import { geofenceAccess } from "../../_data";
import { attemptWhere, attemptRange, istStamp, type AttemptFilters } from "../filters";

/** Up to this many rows per download; narrow the dates for more. */
const MAX_ROWS = 50_000;

/** CSV of the geo-fence attempts log with the page's filters — every page, not just the one on screen. */
export async function GET(req: NextRequest) {
  const viewer = await getViewer();
  if (!viewer) return new NextResponse("Sign in first.", { status: 401 });
  const access = await geofenceAccess(viewer);
  if (!access) return new NextResponse("Forbidden.", { status: 403 });
  const f = Object.fromEntries(req.nextUrl.searchParams.entries()) as AttemptFilters;
  const { scope } = access;
  const rows = await prisma.geoPunchAttempt.findMany({
    where: attemptWhere(viewer.tenantId, scope, f), orderBy: { at: "desc" }, take: MAX_ROWS,
    include: { employee: { select: { displayName: true, firstName: true, lastName: true, employeeNumber: true } } },
  });
  const csv = safeCsv(
    ["When (IST)", "Employee number", "Employee", "Punch", "Source", "Outcome", "Reason", "Workplace", "Distance from centre (m)",
      "Latitude", "Longitude", "Accuracy (m)", "Suspected spoofing", "IP address", "Attendance log id", "Request id"],
    rows.map((a) => [
      istStamp(a.at), a.employee.employeeNumber, a.employee.displayName ?? `${a.employee.firstName} ${a.employee.lastName}`,
      a.direction === 0 ? "In" : "Out", a.source, GEO_OUTCOME_LABEL[a.outcome] ?? a.outcome, a.reason, a.geofenceName ?? "",
      a.distanceM ?? "", a.latitude != null ? String(a.latitude) : "", a.longitude != null ? String(a.longitude) : "",
      a.accuracyM ?? "", a.mockSuspected ? "yes" : "", a.ipAddress ?? "", a.attendanceLogId ?? "", a.attendanceRequestId ?? "",
    ]),
  );
  // Exporting location data is itself audited.
  const { from, to } = attemptRange(f);
  await prisma.auditLog.create({
    data: {
      tenantId: viewer.tenantId, module: "ATTENDANCE", action: "EXPORT", entityType: "GeoPunchAttempt",
      summary: `Exported ${rows.length} geo-fence attempt${rows.length === 1 ? "" : "s"} (${from} to ${to})`,
      actorId: viewer.user.id, actorLabel: viewer.user.email,
    },
  });
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="geofence-attempts-${from}-to-${to}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
