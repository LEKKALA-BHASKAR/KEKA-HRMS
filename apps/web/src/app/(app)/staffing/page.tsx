import Link from "next/link";
import { forbidden } from "next/navigation";
import { prisma } from "@keka/db";
import { staffingMetrics, endingSoonList, staffDaysUntil, npsSummary } from "@keka/services";
import { requireViewer } from "@/lib/context";
import { PageHead, Card, Stat, Empty, Badge } from "@/components/ui";
import { staffingAccess, inr, ymd, plural } from "@/lib/staffing";

export const metadata = { title: "Staffing — BOSS-HR" };

/**
 * Staffing › Dashboard: this month's desk at a glance — open roles, temps
 * on assignment, what is waiting on an approver or a client, the money
 * (billed, margin, permanent fees), assignments ending soon, and how
 * temps and clients rate the agency (NPS, last 90 days).
 */
export default async function StaffingDashboard() {
  const viewer = await requireViewer();
  const access = staffingAccess(viewer);
  if (!access.view) forbidden();
  const now = new Date();
  const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  // The last instant of the month, so today's work counts.
  const to = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1) - 1);
  const [m, ending, pending, score] = await Promise.all([
    staffingMetrics(viewer.tenantId, from, to),
    endingSoonList(viewer.tenantId, now),
    prisma.staffingPlacement.findMany({ where: { tenantId: viewer.tenantId, status: "PENDING" }, include: { candidate: { select: { firstName: true, lastName: true } }, client: { select: { name: true } } }, orderBy: { createdAt: "asc" }, take: 8 }),
    npsSummary(viewer.tenantId, new Date(now.getTime() - 90 * 86_400_000)),
  ]);
  const people = m.commissions.length
    ? await prisma.user.findMany({ where: { tenantId: viewer.tenantId, id: { in: m.commissions.map((c) => c.userId) } }, select: { id: true, email: true, employee: { select: { displayName: true, firstName: true, lastName: true } } } })
    : [];
  const nameOf = (id: string) => { const u = people.find((p) => p.id === id); return u?.employee ? u.employee.displayName ?? `${u.employee.firstName} ${u.employee.lastName}` : u?.email ?? "—"; };
  const monthLabel = from.toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });

  return (
    <div className="stack gap-4">
      <PageHead
        title="Staffing"
        subtitle={`Your desk for ${monthLabel}`}
        actions={access.manage ? <><Link className="btn" href="/staffing/clients">Clients &amp; contacts</Link><Link className="btn primary" href="/staffing/job-orders/new">New job order</Link></> : null}
      />
      <div className="grid grid-4">
        <Stat label="Open job orders" value={m.openJobOrders} meta={`${plural(m.openOpenings, "opening")} to fill`} />
        <Stat label="Temps on assignment" value={m.activePlacements} />
        <Stat label="Waiting on approval" value={m.pendingApprovals + m.pendingChanges} meta={`${plural(m.pendingApprovals, "placement")} · ${plural(m.pendingChanges, "rate change")}`} />
        <Stat label="Timesheets with clients" value={m.timesheetsAwaitingClient} meta="Sent, not yet approved" />
      </div>
      {access.finance ? (
        <div className="grid grid-4">
          <Stat label="Billed (approved time)" value={inr(m.billed)} meta={`Pay ${inr(m.pay)}`} />
          <Stat label="Gross margin" value={inr(m.spread)} meta={m.marginPct === null ? "—" : `${m.marginPct}% of billing`} tone={m.spread < 0 ? "neg" : undefined} />
          <Stat label="Permanent fees" value={inr(m.permFees)} />
          <Stat label="Fill rate" value={m.fillRate === null ? "—" : `${m.fillRate}%`} meta={`Submit→place ${m.submissionsToPlacement ?? "—"}% · redeployed ${m.redeploymentRate ?? "—"}%`} />
        </div>
      ) : null}

      <div className="grid grid-4">
        <Stat label="Temp NPS (90 days)" value={score.temps.nps === null ? "—" : score.temps.nps} meta={`${plural(score.temps.answers, "answer")} · ${score.temps.promoters} promoters, ${score.temps.detractors} detractors`} tone={score.temps.nps !== null && score.temps.nps < 0 ? "neg" : undefined} />
        <Stat label="Client NPS (90 days)" value={score.clients.nps === null ? "—" : score.clients.nps} meta={`${plural(score.clients.answers, "answer")} · ${score.clients.promoters} promoters, ${score.clients.detractors} detractors`} tone={score.clients.nps !== null && score.clients.nps < 0 ? "neg" : undefined} />
      </div>
      <div className="grid grid-2">
        <Card title="Placements to approve" action={<Link href="/staffing/placements?status=PENDING" className="text-sm">All</Link>}>
          {pending.length ? (
            <table className="data"><tbody>
              {pending.map((p) => (
                <tr key={p.id}>
                  <td><Link href={`/staffing/placements/${p.id}`} className="strong">{p.number}</Link></td>
                  <td>{p.candidate.firstName} {p.candidate.lastName}</td>
                  <td className="muted">{p.client.name}</td>
                  <td className="muted">{ymd(p.startDate)}</td>
                </tr>
              ))}
            </tbody></table>
          ) : <Empty title="Nothing waiting">New placements appear here for approval.</Empty>}
        </Card>
        <Card title="Assignments ending soon" action={<Link href="/staffing/redeployment" className="text-sm">Redeployment</Link>}>
          {ending.length ? (
            <table className="data"><tbody>
              {ending.slice(0, 8).map((p) => {
                const d = staffDaysUntil(p.endDate!, now);
                return (
                  <tr key={p.id}>
                    <td><Link href={`/staffing/placements/${p.id}`} className="strong">{p.candidate.firstName} {p.candidate.lastName}</Link></td>
                    <td className="muted">{p.client.name}</td>
                    <td><Badge tone={d <= 7 ? "danger" : d <= 21 ? "warning" : "neutral"}>{d === 0 ? "today" : `${d} days`}</Badge></td>
                  </tr>
                );
              })}
            </tbody></table>
          ) : <Empty title="None in the window">Temps whose assignments end soon are listed here.</Empty>}
        </Card>
      </div>

      {access.finance && m.commissions.length ? (
        <Card title="Commission this month" description="Share of gross margin on approved time and permanent fees">
          <table className="data">
            <thead><tr><th>Person</th><th className="num">As recruiter</th><th className="num">As account manager</th><th className="num">Total</th></tr></thead>
            <tbody>
              {m.commissions.map((c) => (
                <tr key={c.userId}><td>{nameOf(c.userId)}</td><td className="num">{inr(c.recruiter)}</td><td className="num">{inr(c.sales)}</td><td className="num strong">{inr(c.recruiter + c.sales)}</td></tr>
              ))}
            </tbody>
          </table>
        </Card>
      ) : null}
    </div>
  );
}
