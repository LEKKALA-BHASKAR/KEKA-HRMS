import Link from "next/link";
import { forbidden } from "next/navigation";
import { istClock, istDate, minutesOnSite, formatMinutes, VISIT_STATUS_LABEL, VISIT_PURPOSE_LABEL, type VisitStatusKey } from "@keka/services";
import { requireViewer } from "@/lib/context";
import { PageHead, Badge } from "@/components/ui";
import { visitorAccess, hostName } from "@/lib/visitors";
import { visitLogWhere, LOG_PAGE } from "./query";
import { prisma } from "@keka/db";

export const metadata = { title: "Visitor log — BOSS-HR" };

type SP = { from?: string; to?: string; status?: string; q?: string; site?: string; page?: string };

/** Every visit, filterable by date, status, site and name or company, with a CSV export of what is shown. */
export default async function VisitorLogPage({ searchParams }: { searchParams: Promise<SP> }) {
  const viewer = await requireViewer();
  if (!visitorAccess(viewer).view) forbidden();
  const sp = await searchParams;
  const { where, filters } = visitLogWhere(viewer.tenantId, sp);
  const page = Math.max(1, Number(sp.page) || 1);
  const [total, rows, sites] = await Promise.all([
    prisma.visit.count({ where }),
    prisma.visit.findMany({
      where, orderBy: { expectedAt: "desc" }, skip: (page - 1) * LOG_PAGE, take: LOG_PAGE,
      include: { visitor: { select: { fullName: true, company: true } }, host: { select: { firstName: true, lastName: true, displayName: true } }, location: { select: { name: true } } },
    }),
    prisma.location.findMany({ where: { tenantId: viewer.tenantId }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const qs = new URLSearchParams(Object.entries(filters).filter(([, v]) => v) as Array<[string, string]>);
  const pageHref = (p: number) => { const q = new URLSearchParams(qs); q.set("page", String(p)); return `/visitors/log?${q}`; };
  const now = new Date();

  return (
    <div className="stack gap-4">
      <PageHead title="Visitor log" subtitle={`${total} ${total === 1 ? "visit" : "visits"} match`}
        actions={<a className="btn" href={`/visitors/log/export?${qs}`}>Export CSV</a>} />
      <form className="row gap-2 wrap card" style={{ padding: 14 }}>
        <label className="text-sm">From <input type="date" name="from" className="input" defaultValue={filters.from} /></label>
        <label className="text-sm">To <input type="date" name="to" className="input" defaultValue={filters.to} /></label>
        <select name="status" className="select" defaultValue={filters.status} aria-label="Status">
          <option value="">Any status</option>
          {(Object.keys(VISIT_STATUS_LABEL) as VisitStatusKey[]).map((k) => <option key={k} value={k}>{VISIT_STATUS_LABEL[k]}</option>)}
        </select>
        {sites.length > 1 ? (
          <select name="site" className="select" defaultValue={filters.site} aria-label="Site">
            <option value="">All sites</option>
            {sites.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        ) : null}
        <input name="q" className="input" placeholder="Visitor, company or host" defaultValue={filters.q} aria-label="Search" />
        <button className="btn primary" type="submit">Filter</button>
        {qs.toString() ? <Link className="btn ghost" href="/visitors/log">Clear</Link> : null}
      </form>
      <div className="card table-wrap">
        <table className="data">
          <thead><tr><th>Visitor</th><th>Host</th><th>Purpose</th><th>Expected</th><th>In – out</th><th>Badge</th><th>Status</th></tr></thead>
          <tbody>
            {rows.length === 0 ? <tr><td colSpan={7} className="muted" style={{ padding: 24, textAlign: "center" }}>No visits match.</td></tr> : rows.map((v) => (
              <tr key={v.id}>
                <td><Link href={`/visitors/${v.id}`} className="strong">{v.visitor.fullName}</Link>{v.visitor.company ? <div className="text-xs muted">{v.visitor.company}</div> : null}</td>
                <td>{hostName(v.host)}{v.location ? <div className="text-xs muted">{v.location.name}</div> : null}</td>
                <td>{VISIT_PURPOSE_LABEL[v.purpose]}</td>
                <td>{istDate(v.expectedAt)}<div className="text-xs muted">{istClock(v.expectedAt)}</div></td>
                <td>{v.checkedInAt ? `${istClock(v.checkedInAt)} – ${v.checkedOutAt ? istClock(v.checkedOutAt) : "on site"}` : "—"}{v.checkedInAt ? <div className="text-xs muted">{formatMinutes(minutesOnSite(v.checkedInAt, v.checkedOutAt, now))}</div> : null}</td>
                <td>{v.badgeNumber ?? "—"}</td>
                <td><Badge tone={v.status === "CHECKED_IN" ? "success" : v.status === "DENIED" ? "danger" : v.status === "PENDING_APPROVAL" ? "warning" : "neutral"}>{VISIT_STATUS_LABEL[v.status]}</Badge>{v.watchlistHit ? <div className="text-xs" style={{ color: "var(--warning)" }}>Watchlist</div> : null}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {total > LOG_PAGE ? (
        <div className="row gap-2">
          {page > 1 ? <Link className="btn" href={pageHref(page - 1)}>‹ Newer</Link> : null}
          <span className="text-sm muted">Page {page} of {Math.ceil(total / LOG_PAGE)}</span>
          {page * LOG_PAGE < total ? <Link className="btn" href={pageHref(page + 1)}>Older ›</Link> : null}
        </div>
      ) : null}
    </div>
  );
}
