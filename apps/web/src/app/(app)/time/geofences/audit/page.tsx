import Link from "next/link";
import { forbidden } from "next/navigation";
import { prisma } from "@keka/db";
import { GEO_OUTCOME_LABEL, formatDistance } from "@keka/services";
import { requireViewer } from "@/lib/context";
import { PageHead, Card, Badge, Empty } from "@/components/ui";
import { geofenceAccess } from "../_data";
import { attemptWhere, attemptRange, istStamp, OUTCOME_FILTERS, type AttemptFilters } from "./filters";

export const metadata = { title: "Geo-fence attempts — BOSS-HR" };

const PAGE_SIZE = 50;

export default async function GeofenceAuditPage({ searchParams }: { searchParams: Promise<AttemptFilters> }) {
  const viewer = await requireViewer();
  const access = await geofenceAccess(viewer);
  if (!access) forbidden();
  const f = await searchParams;
  const where = attemptWhere(viewer.tenantId, access.scope, f);
  const { from, to } = attemptRange(f);
  const page = Math.max(1, Number(f.page) || 1);
  const [rows, total, fences, counts] = await Promise.all([
    prisma.geoPunchAttempt.findMany({
      where, orderBy: { at: "desc" }, skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE,
      include: { employee: { select: { displayName: true, firstName: true, lastName: true, employeeNumber: true } } },
    }),
    prisma.geoPunchAttempt.count({ where }),
    prisma.geofence.findMany({ where: { tenantId: viewer.tenantId }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.geoPunchAttempt.groupBy({ by: ["outcome"], where, _count: { _all: true } }),
  ]);
  const refused = counts.filter((c) => c.outcome.startsWith("REJECTED_")).reduce((n, c) => n + c._count._all, 0);
  const accepted = counts.find((c) => c.outcome === "ACCEPTED")?._count._all ?? 0;
  /** The current filters as a query string, without the page unless one is given. */
  const query = (over: Record<string, string | number | undefined>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...f, page: undefined, ...over })) if (v !== undefined && v !== "") p.set(k, String(v));
    return p.toString();
  };
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="stack gap-4">
      <PageHead
        title="Geo-fence attempts"
        subtitle="Every web and mobile punch checked against a geo-fence, with where it came from and what was decided."
        actions={
          <div className="row gap-2">
            <Link className="btn" href="/time/geofences">‹ Geo-fencing</Link>
            <a className="btn primary" href={`/time/geofences/audit/export?${query({ page: undefined })}`}>Export CSV</a>
          </div>
        }
      />
      <Card>
        <form className="row gap-3" style={{ flexWrap: "wrap", alignItems: "flex-end" }} method="get">
          <label className="stack text-xs" style={{ gap: 4 }}>From<input className="input" type="date" name="from" defaultValue={from} /></label>
          <label className="stack text-xs" style={{ gap: 4 }}>To<input className="input" type="date" name="to" defaultValue={to} /></label>
          <label className="stack text-xs" style={{ gap: 4 }}>Outcome
            <select className="select" name="outcome" defaultValue={f.outcome ?? ""}>
              {OUTCOME_FILTERS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </label>
          <label className="stack text-xs" style={{ gap: 4 }}>Workplace
            <select className="select" name="fence" defaultValue={f.fence ?? ""}>
              <option value="">All workplaces</option>
              {fences.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </label>
          <label className="stack text-xs" style={{ gap: 4 }}>Employee<input className="input" name="q" defaultValue={f.q ?? ""} placeholder="Name or number" /></label>
          <label className="row gap-1 text-xs" style={{ paddingBottom: 8 }}><input type="checkbox" name="flag" value="suspected" defaultChecked={f.flag === "suspected"} /> Suspected spoofing only</label>
          <button className="btn" type="submit">Apply</button>
          <Link className="btn ghost" href="/time/geofences/audit">Reset</Link>
        </form>
        <div className="text-sm subtle" style={{ marginTop: 10 }}>{total} attempt{total === 1 ? "" : "s"} · {accepted} accepted · {refused} refused</div>
      </Card>
      <Card tight>
        {rows.length === 0 ? <Empty title="No attempts match">Attempts appear once employees on a geo-fenced policy clock in from the web or mobile app.</Empty> : (
          <div className="table-wrap">
            <table className="data">
              <thead><tr><th>When</th><th>Employee</th><th>Punch</th><th>Outcome</th><th>Workplace</th><th className="right">Accuracy</th><th>Location</th></tr></thead>
              <tbody>
                {rows.map((a) => {
                  const lat = a.latitude != null ? Number(a.latitude) : null, lng = a.longitude != null ? Number(a.longitude) : null;
                  return (
                    <tr key={a.id}>
                      <td className="text-sm" style={{ whiteSpace: "nowrap" }}>{istStamp(a.at)}</td>
                      <td>
                        <span className="strong">{a.employee.displayName ?? `${a.employee.firstName} ${a.employee.lastName}`}</span>
                        <div className="text-xs subtle">{a.employee.employeeNumber}</div>
                      </td>
                      <td className="text-sm">{a.direction === 0 ? "In" : "Out"} <span className="subtle">· {a.source.toLowerCase()}</span></td>
                      <td>
                        <Badge tone={a.outcome === "ACCEPTED" ? "success" : a.outcome === "EXCEPTION_REQUESTED" ? "warning" : "danger"}>{GEO_OUTCOME_LABEL[a.outcome]}</Badge>
                        {a.mockSuspected ? <div><Badge tone="warning">suspected spoofing</Badge></div> : null}
                        <div className="text-xs subtle" style={{ maxWidth: 320 }}>{a.reason}</div>
                      </td>
                      <td className="text-sm">{a.geofenceName ?? <span className="subtle">—</span>}{a.distanceM != null ? <div className="text-xs subtle">{formatDistance(a.distanceM)} from centre</div> : null}</td>
                      <td className="right num text-sm">{a.accuracyM != null ? `±${a.accuracyM} m` : "—"}</td>
                      <td className="text-xs">
                        {lat != null && lng != null
                          ? <a className="mono" href={`https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=17/${lat}/${lng}`} target="_blank" rel="noreferrer">{lat.toFixed(5)}, {lng.toFixed(5)}</a>
                          : <span className="subtle">not shared</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {pages > 1 ? (
        <div className="row gap-2" style={{ justifyContent: "center" }}>
          {page > 1 ? <Link className="btn sm" href={`/time/geofences/audit?${query({ page: page - 1 })}`}>‹ Newer</Link> : null}
          <span className="text-sm subtle">Page {page} of {pages}</span>
          {page < pages ? <Link className="btn sm" href={`/time/geofences/audit?${query({ page: page + 1 })}`}>Older ›</Link> : null}
        </div>
      ) : null}
    </div>
  );
}
