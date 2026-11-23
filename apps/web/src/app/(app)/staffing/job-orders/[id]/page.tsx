import Link from "next/link";
import { forbidden, notFound } from "next/navigation";
import { prisma } from "@keka/db";
import { recommendCandidates, staffingSettings } from "@keka/services";
import { requireViewer } from "@/lib/context";
import { PageHead, Card, Empty, Badge, KeyValue, Callout } from "@/components/ui";
import { staffingAccess, inr, ymd, label } from "@/lib/staffing";
import { JobStatusForm, SubmitCandidateButton, SubmitAnyCandidate, MoveSubmission, PlacementForm } from "../../_forms";

export const metadata = { title: "Job order — BOSS-HR" };

const SUB_TONE: Record<string, "success" | "warning" | "neutral" | "info" | "danger" | "brand"> = {
  SUBMITTED: "neutral", CLIENT_REVIEW: "info", INTERVIEW: "info", OFFERED: "warning", PLACED: "success", REJECTED: "danger", WITHDRAWN: "neutral",
};

/**
 * Staffing › Job order: the request, the best-matching candidates (scored
 * on skills, location, experience and availability), the submission
 * pipeline, and turning an accepted candidate into a placement.
 */
export default async function JobOrderPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string; place?: string }> }) {
  const viewer = await requireViewer();
  const access = staffingAccess(viewer);
  if (!access.view) forbidden();
  const { id } = await params;
  const sp = await searchParams;
  const jo = await prisma.staffingJobOrder.findFirst({
    where: { id, tenantId: viewer.tenantId },
    include: {
      client: { select: { id: true, name: true } }, contact: { select: { name: true } }, opportunity: { select: { number: true, name: true } },
      submissions: { include: { candidate: { select: { id: true, firstName: true, lastName: true, currentTitle: true, city: true } }, placement: { select: { id: true, number: true, status: true } } }, orderBy: { submittedAt: "desc" } },
    },
  });
  if (!jo) notFound();
  const [recs, approvers, settings, pool] = await Promise.all([
    access.manage && jo.status === "OPEN" ? recommendCandidates(viewer.tenantId, jo.id, 8) : Promise.resolve([]),
    prisma.clientContact.findMany({ where: { tenantId: viewer.tenantId, clientId: jo.clientId, isActive: true, isTimesheetApprover: true }, select: { id: true, name: true } }),
    staffingSettings(viewer.tenantId),
    access.manage && jo.status === "OPEN" ? prisma.candidate.findMany({ where: { tenantId: viewer.tenantId, staffingSubmissions: { none: { jobOrderId: jo.id } } }, select: { id: true, firstName: true, lastName: true }, orderBy: { firstName: "asc" }, take: 500 }) : Promise.resolve([]),
  ]);
  const placing = jo.submissions.find((s) => s.id === sp.place && !s.placement);
  const perm = jo.type === "PERMANENT";

  return (
    <div className="stack gap-4">
      <PageHead
        title={<>{jo.number} · {jo.title}</>}
        subtitle={<>{jo.client.name} · {label(jo.type)} · <Badge tone={jo.status === "OPEN" ? "success" : "neutral"}>{label(jo.status)}</Badge></>}
        actions={access.manage ? <><Link className="btn" href={`/staffing/messages?job=${jo.id}`}>Text candidates</Link><JobStatusForm id={jo.id} status={jo.status} /></> : null}
      />
      {sp.created ? <Callout tone="success" title="Job order created">Recommended candidates are below; submit the best to the client.</Callout> : null}

      <div className="grid grid-2">
        <Card title="Request">
          <KeyValue items={[
            ["Hiring manager", jo.contact?.name ?? "—"],
            ["Openings", jo.openings],
            ["Where", jo.isRemote ? "Remote" : jo.city ?? "—"],
            ["Dates", `${ymd(jo.startDate)} → ${ymd(jo.endDate)}`],
            ["Experience", jo.minExperience !== null || jo.maxExperience !== null ? `${jo.minExperience ?? 0}–${jo.maxExperience ?? "any"} yrs` : "—"],
            [perm ? "Salary / fee" : `Pay / bill per ${jo.rateUnit.toLowerCase()}`, perm ? `${inr(Number(jo.salary ?? 0))} · ${Number(jo.feePct ?? 0)}%` : access.finance ? `${inr(Number(jo.payRate ?? 0))} / ${inr(Number(jo.billRate ?? 0))}` : "—"],
            ["Skills", jo.skills.length ? jo.skills.join(", ") : "—"],
            ["Credentials required", jo.requiredCredentials.length ? jo.requiredCredentials.join(", ") : "None"],
            ["From opportunity", jo.opportunity ? `${jo.opportunity.number} ${jo.opportunity.name}` : "—"],
          ]} />
          {jo.description ? <p className="text-sm" style={{ whiteSpace: "pre-wrap", marginTop: 12 }}>{jo.description}</p> : null}
        </Card>
        {access.manage && jo.status === "OPEN" ? (
          <Card title="Recommended candidates" description="Scored on skills (60), location (15), experience (15) and availability (10)">
            {recs.length ? (
              <table className="data"><tbody>
                {recs.map((r) => (
                  <tr key={r.candidateId}>
                    <td><span className="strong">{r.name}</span><div className="text-xs muted">{[r.title, r.city, r.reasons.join(" · ")].filter(Boolean).join(" · ")}</div>{r.missingSkills.length ? <div className="text-xs" style={{ color: "var(--warning)" }}>Missing: {r.missingSkills.join(", ")}</div> : null}</td>
                    <td><Badge tone={r.score >= 75 ? "success" : r.score >= 50 ? "warning" : "neutral"}>{r.score}</Badge></td>
                    <td><SubmitCandidateButton jobOrderId={jo.id} candidateId={r.candidateId} /></td>
                  </tr>
                ))}
              </tbody></table>
            ) : <Empty title="No candidates to recommend">Add candidates under Hire, or widen the skills.</Empty>}
            {pool.length ? <div style={{ marginTop: 12 }}><SubmitAnyCandidate jobOrderId={jo.id} candidates={pool.map((c) => ({ value: c.id, label: `${c.firstName} ${c.lastName}` }))} /></div> : null}
          </Card>
        ) : null}
      </div>

      <Card title="Submissions" description={`${jo.submissions.length} candidate${jo.submissions.length === 1 ? "" : "s"} put forward`}>
        {jo.submissions.length ? (
          <div className="table-wrap"><table className="data">
            <thead><tr><th>Candidate</th><th className="num">Match</th><th>Stage</th><th>Since</th><th /></tr></thead>
            <tbody>
              {jo.submissions.map((s) => (
                <tr key={s.id}>
                  <td><span className="strong">{s.candidate.firstName} {s.candidate.lastName}</span><div className="text-xs muted">{[s.candidate.currentTitle, s.candidate.city].filter(Boolean).join(" · ")}</div>{s.rejectReason ? <div className="text-xs" style={{ color: "var(--danger)" }}>{s.rejectReason}</div> : null}</td>
                  <td className="num">{s.matchScore ?? "—"}</td>
                  <td><Badge tone={SUB_TONE[s.status]}>{label(s.status)}</Badge></td>
                  <td className="muted">{ymd(s.statusAt)}</td>
                  <td>
                    {s.placement ? <Link href={`/staffing/placements/${s.placement.id}`}>{s.placement.number} ({label(s.placement.status)})</Link>
                      : access.manage ? (
                        <div className="row gap-2 wrap">
                          <MoveSubmission id={s.id} status={s.status} />
                          {!["REJECTED", "WITHDRAWN"].includes(s.status) ? <Link className="btn sm primary" href={`/staffing/job-orders/${jo.id}?place=${s.id}#place`}>Place</Link> : null}
                        </div>
                      ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table></div>
        ) : <Empty title="No submissions yet" />}
      </Card>

      {placing && access.manage ? (
        <div id="place">
          <Card title={`Place ${placing.candidate.firstName} ${placing.candidate.lastName}`} description={perm ? "A permanent placement earns a fee on the salary" : "Rates default from the job order; the approver signs off each week's time"}>
            <PlacementForm submissionId={placing.id} perm={perm} approvers={approvers.map((a) => ({ value: a.id, label: a.name }))} defaults={{
              startDate: jo.startDate ? ymd(jo.startDate) : null, endDate: jo.endDate ? ymd(jo.endDate) : null,
              payRate: jo.payRate === null ? null : Number(jo.payRate), billRate: jo.billRate === null ? null : Number(jo.billRate),
              burdenPct: Number(settings.defaultBurdenPct), salary: jo.salary === null ? null : Number(jo.salary), feePct: jo.feePct === null ? null : Number(jo.feePct),
              commissionPct: Number(settings.commissionPct), recruiterSplitPct: Number(settings.recruiterSplitPct),
            }} />
          </Card>
        </div>
      ) : null}
    </div>
  );
}
