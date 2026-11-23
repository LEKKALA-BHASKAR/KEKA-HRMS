import Link from "next/link";
import { forbidden } from "next/navigation";
import { prisma } from "@keka/db";
import { endingSoonList, nextJobsFor, staffDaysUntil, staffingSettings } from "@keka/services";
import { requireViewer } from "@/lib/context";
import { PageHead, Card, Empty, Badge } from "@/components/ui";
import { staffingAccess, ymd } from "@/lib/staffing";
import { SubmitCandidateButton } from "../_forms";

export const metadata = { title: "Redeployment — BOSS-HR" };

/**
 * Staffing › Redeployment: temps whose assignments end inside the window,
 * soonest first, each with the open job orders they fit best — so the next
 * assignment is lined up before the current one ends — and temps who
 * recently finished and are free now.
 */
export default async function RedeploymentPage() {
  const viewer = await requireViewer();
  const access = staffingAccess(viewer);
  if (!access.view) forbidden();
  const now = new Date();
  const [ending, settings] = await Promise.all([endingSoonList(viewer.tenantId, now), staffingSettings(viewer.tenantId)]);
  const next = await Promise.all(ending.map((p) => nextJobsFor(viewer.tenantId, p.candidateId, 3)));
  const since = new Date(now.getTime() - 30 * 86_400_000);
  const free = await prisma.staffingPlacement.findMany({
    where: { tenantId: viewer.tenantId, status: "ENDED", endDate: { gte: since }, candidate: { staffingPlacements: { none: { status: { in: ["PENDING", "APPROVED", "ACTIVE"] } } } } },
    include: { candidate: { select: { firstName: true, lastName: true } }, client: { select: { name: true } } }, orderBy: { endDate: "desc" }, take: 30,
  });
  return (
    <div className="stack gap-4">
      <PageHead title="Redeployment" subtitle={`Assignments ending in the next ${settings.redeployWindowDays} days, and temps free since`} />
      <Card title="Ending soon">
        {ending.length ? (
          <div className="table-wrap"><table className="data">
            <thead><tr><th>Temp</th><th>Now at</th><th>Ends</th><th>Best open job orders</th></tr></thead>
            <tbody>
              {ending.map((p, i) => {
                const d = staffDaysUntil(p.endDate!, now);
                return (
                  <tr key={p.id}>
                    <td><Link href={`/staffing/placements/${p.id}`} className="strong">{p.candidate.firstName} {p.candidate.lastName}</Link></td>
                    <td>{p.client.name}<div className="text-xs muted">{p.jobOrder.title}</div></td>
                    <td>{ymd(p.endDate)} <Badge tone={d <= 7 ? "danger" : d <= 21 ? "warning" : "neutral"}>{d} days</Badge></td>
                    <td>
                      {next[i].length ? next[i].map((j) => (
                        <div key={j.jobOrderId} className="row gap-2 wrap" style={{ marginBottom: 4 }}>
                          <Link href={`/staffing/job-orders/${j.jobOrderId}`}>{j.number} {j.title}</Link><span className="muted text-xs">{j.client}</span><Badge tone={j.score >= 75 ? "success" : "neutral"}>{j.score}</Badge>
                          {access.manage ? <SubmitCandidateButton jobOrderId={j.jobOrderId} candidateId={p.candidateId} /> : null}
                        </div>
                      )) : <span className="muted text-sm">No open job order fits yet</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table></div>
        ) : <Empty title="No assignments ending in the window" />}
      </Card>
      <Card title="Free now" description="Finished in the last 30 days and not yet placed again">
        {free.length ? (
          <table className="data"><tbody>
            {free.map((p) => <tr key={p.id}><td className="strong">{p.candidate.firstName} {p.candidate.lastName}</td><td className="muted">last at {p.client.name}</td><td>ended {ymd(p.endDate)}</td></tr>)}
          </tbody></table>
        ) : <p className="muted text-sm">Everyone who finished recently is already placed again.</p>}
      </Card>
    </div>
  );
}
