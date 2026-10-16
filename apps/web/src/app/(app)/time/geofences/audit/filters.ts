import "server-only";
import type { Prisma } from "@keka/db";

/** The attempts log's filters, as search params — shared by the page and its CSV export. */
export interface AttemptFilters { from?: string; to?: string; outcome?: string; fence?: string; q?: string; flag?: string; page?: string }

export const OUTCOME_FILTERS = [
  { value: "", label: "All outcomes" },
  { value: "REFUSED", label: "All refused" },
  { value: "ACCEPTED", label: "Accepted" },
  { value: "EXCEPTION_REQUESTED", label: "Sent for approval" },
  { value: "REJECTED_OUTSIDE", label: "Outside the geo-fence" },
  { value: "REJECTED_NO_LOCATION", label: "No location" },
  { value: "REJECTED_INACCURATE", label: "Location too inaccurate" },
  { value: "REJECTED_NO_GEOFENCE", label: "No geo-fence assigned" },
  { value: "REJECTED_MOCK_LOCATION", label: "Simulated location" },
  { value: "REJECTED_DUPLICATE", label: "Duplicate punch" },
];

const IST = 330 * 60_000;
const DAY = 86_400_000;
const dayKey = (d: Date) => new Date(d.getTime() + IST).toISOString().slice(0, 10);
const isDay = (v?: string) => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);

/** The date range in IST days, defaulting to the last seven. */
export function attemptRange(f: AttemptFilters, now = new Date()): { from: string; to: string; start: Date; end: Date } {
  const to = isDay(f.to) ? f.to! : dayKey(now);
  const from = isDay(f.from) ? f.from! : dayKey(new Date(now.getTime() - 6 * DAY));
  // Local midnight is UTC midnight minus the offset; the end is the next local midnight.
  const start = new Date(new Date(`${from}T00:00:00Z`).getTime() - IST);
  const end = new Date(new Date(`${to}T00:00:00Z`).getTime() - IST + DAY);
  return { from, to, start, end };
}

/**
 * Attempts the viewer may see: pinned to their tenant, limited to the
 * employees their permission reaches (`scope` null = all), and filtered.
 */
export function attemptWhere(tenantId: string, scope: string[] | null, f: AttemptFilters): Prisma.GeoPunchAttemptWhereInput {
  const { start, end } = attemptRange(f);
  const q = (f.q ?? "").trim();
  const outcome = f.outcome === "REFUSED"
    ? { outcome: { in: OUTCOME_FILTERS.filter((o) => o.value.startsWith("REJECTED_")).map((o) => o.value) as never } }
    : f.outcome && OUTCOME_FILTERS.some((o) => o.value === f.outcome) ? { outcome: f.outcome as never } : {};
  return {
    tenantId,
    at: { gte: start, lt: end },
    ...(scope === null ? {} : { employeeId: { in: scope } }),
    ...outcome,
    ...(f.fence ? { geofenceId: f.fence } : {}),
    ...(f.flag === "suspected" ? { mockSuspected: true } : {}),
    ...(q ? {
      employee: {
        OR: [
          { displayName: { contains: q, mode: "insensitive" } }, { firstName: { contains: q, mode: "insensitive" } },
          { lastName: { contains: q, mode: "insensitive" } }, { employeeNumber: { contains: q, mode: "insensitive" } },
        ],
      },
    } : {}),
  };
}

/** "16 Oct 2026, 09:42" in IST. */
export const istStamp = (d: Date) =>
  d.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
