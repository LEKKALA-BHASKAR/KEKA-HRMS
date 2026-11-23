import Link from "next/link";
import { forbidden, notFound } from "next/navigation";
import { prisma } from "@keka/db";
import { placementView, staffingSettings, staffWeekStart, commission } from "@keka/services";
import { requireViewer } from "@/lib/context";
import { PageHead, Card, Empty, Badge, KeyValue, Callout, Stat } from "@/components/ui";
import { staffingAccess, inr, ymd, label, tempTimeUrl } from "@/lib/staffing";
import {
  ApprovePlacementForm, RejectPlacementForm, EndPlacementForm, ChangeRequestForm, DecideChangeForm, CredentialForm, CredentialButtons,
  TimesheetForm, SubmitTimesheetButton, ApproveOnBehalf,
} from "../../_forms";

export const metadata = { title: "Placement — BOSS-HR" };

const CRED_TONE: Record<string, "success" | "warning" | "danger" | "neutral"> = { OK: "success", EXPIRING: "warning", EXPIRED: "danger", MISSING: "danger", UNVERIFIED: "warning" };
const TS_TONE: Record<string, "success" | "warning" | "danger" | "neutral" | "info"> = { DRAFT: "neutral", SUBMITTED: "warning", APPROVED: "success", REJECTED: "danger", INVOICED: "info" };
const DAY = 86_400_000;

/**
 * Staffing › Placement: the economics (mark-up, margin, commission), the
 * approval with its credential and margin checks, the dated rate history
 * and change requests, the temp's credentials, and the weekly time with the
 * client's approvals.
 */
export default async function PlacementPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string }> }) {
  const viewer = await requireViewer();
  const access = staffingAccess(viewer);
  if (!access.view) forbidden();
  const { id } = await params;
  const sp = await searchParams;
  const p = await prisma.staffingPlacement.findFirst({
    where: { id, tenantId: viewer.tenantId },
    include: {
      candidate: { select: { id: true, firstName: true, lastName: true, email: true, phone: true } },
      client: { select: { name: true } }, jobOrder: { select: { id: true, number: true, title: true, requiredCredentials: true } },
      approverContact: { select: { name: true, email: true } },
      rates: { orderBy: { effectiveFrom: "desc" } },
      changes: { orderBy: { requestedAt: "desc" } },
      timesheets: { orderBy: { weekStart: "desc" }, take: 26 },
    },
  });
  if (!p) notFound();
  const [view, settings, creds] = await Promise.all([
    placementView(viewer.tenantId, p.id),
    staffingSettings(viewer.tenantId),
    prisma.candidateCredential.findMany({ where: { tenantId: viewer.tenantId, candidateId: p.candidateId }, orderBy: { name: "asc" } }),
  ]);
  const v = view!;
  const perm = p.type === "PERMANENT";
  const unit = p.rateUnit === "DAY" ? "day" : "hour";
  const lowMargin = !!v.economics && v.economics.marginPct !== null && v.economics.marginPct < Number(settings.minMarginPct);
  const running = ["APPROVED", "ACTIVE", "ENDED"].includes(p.status);

  // Weeks the desk can enter: from the start (or 8 weeks back) to this week, inside the dates.
  const thisWeek = staffWeekStart(new Date());
  const first = staffWeekStart(p.startDate);
  const weeks: Array<{ value: string; label: string; days?: number[] }> = [];
  for (let w = thisWeek.getTime(); w >= first.getTime() && weeks.length < 12; w -= 7 * DAY) {
    const ws = new Date(w);
    if (p.endDate && ws > p.endDate) continue;
    const sheet = p.timesheets.find((t) => t.weekStart.getTime() === w);
    if (sheet && !["DRAFT", "REJECTED"].includes(sheet.status)) continue;
    weeks.push({ value: ymd(ws), label: `Week of ${ymd(ws)}${sheet ? ` (${label(sheet.status)})` : ""}`, days: sheet?.days.map(Number) });
  }
  const spreadTotal = p.timesheets.filter((t) => ["APPROVED", "INVOICED"].includes(t.status)).reduce((a, t) => a + Number(t.spread), 0);
  const comm = commission(perm ? (v.permFee ?? 0) : spreadTotal, Number(p.commissionPct), Number(p.recruiterSplitPct));

  return (
    <div className="stack gap-4">
      <PageHead
        title={<>{p.number} · {p.candidate.firstName} {p.candidate.lastName}</>}
        subtitle={<>{p.client.name} · <Link href={`/staffing/job-orders/${p.jobOrder.id}`}>{p.jobOrder.number} {p.jobOrder.title}</Link> · {label(p.type)} · <Badge tone={p.status === "ACTIVE" ? "success" : p.status === "PENDING" ? "warning" : "neutral"}>{label(p.status)}</Badge></>}
      />
      {sp.created ? <Callout tone="success" title="Placement created">It now waits for an approver. Credentials and margin are checked at approval.</Callout> : null}

      {p.status === "PENDING" && access.approve ? (
        <Card title="Approve this placement" description={v.credentialsClear || perm ? "Credentials are in order." : "Credentials must be complete before approval."}>
          <div className="row gap-4 wrap">
            <ApprovePlacementForm id={p.id} lowMargin={lowMargin} />
            <RejectPlacementForm id={p.id} />
          </div>
          {lowMargin ? <p className="text-sm" style={{ color: "var(--warning)", marginTop: 8 }}>Margin {v.economics!.marginPct}% is under the {Number(settings.minMarginPct)}% floor.</p> : null}
        </Card>
      ) : null}

      {access.finance ? (
        <div className="grid grid-4">
          {perm ? (
            <>
              <Stat label="Placement fee" value={inr(v.permFee)} meta={`${Number(p.feePct)}% of ${inr(Number(p.salary))}`} />
              <Stat label="Commission" value={inr(comm.total)} meta={`Recruiter ${inr(comm.recruiter)} · AM ${inr(comm.sales)}`} />
            </>
          ) : (
            <>
              <Stat label={`Pay / bill per ${unit}`} value={`${inr(Number(p.payRate))} / ${inr(Number(p.billRate))}`} meta={`Mark-up ${inr(v.economics!.markup)} (${v.economics!.markupPct ?? "—"}%)`} />
              <Stat label={`Cost per ${unit}`} value={inr(v.economics!.costPerUnit)} meta={`Burden ${Number(p.burdenPct)}%${Number(p.otherCost) ? ` + ${inr(Number(p.otherCost))}` : ""}`} />
              <Stat label={`Gross margin per ${unit}`} value={inr(v.economics!.marginPerUnit)} meta={`${v.economics!.marginPct ?? "—"}% of bill`} tone={v.economics!.marginPerUnit < 0 ? "neg" : undefined} />
              <Stat label="Spread to date" value={inr(spreadTotal)} meta={`Commission ${inr(comm.total)} (recruiter ${inr(comm.recruiter)})`} />
            </>
          )}
        </div>
      ) : null}

      <div className="grid grid-2">
        <Card title="Assignment">
          <KeyValue items={[
            ["Dates", `${ymd(p.startDate)} → ${ymd(p.endDate)}`],
            ["Timesheet approver", p.approverContact ? `${p.approverContact.name} (${p.approverContact.email ?? "no email"})` : "—"],
            ["PO number", p.poNumber ?? "—"],
            ["Overtime", perm || p.rateUnit === "DAY" ? "—" : `After ${Number(p.otAfterHours)} h a week · pay ×${Number(p.otPayMultiplier)} · bill ×${Number(p.otBillMultiplier)}`],
            ["Candidate", [p.candidate.email, p.candidate.phone].filter(Boolean).join(" · ")],
            ["Approved", p.approvedAt ? `${ymd(p.approvedAt)}${p.lowMarginAccepted ? " (low margin accepted)" : ""}` : "—"],
            ["Ended", p.endReason ? `${ymd(p.endDate)}: ${p.endReason}` : "—"],
          ]} />
          {!perm && p.tempToken && running && access.manage ? (
            <p className="text-sm" style={{ marginTop: 12 }}>Temp's own timesheet link (no login): <code className="mono" style={{ wordBreak: "break-all" }}>{tempTimeUrl(viewer, p.tempToken)}</code></p>
          ) : null}
          {access.manage && ["APPROVED", "ACTIVE"].includes(p.status) ? <div style={{ marginTop: 12 }}><EndPlacementForm id={p.id} endDate={p.endDate ? ymd(p.endDate) : null} /></div> : null}
        </Card>

        <Card title="Credentials" description={p.jobOrder.requiredCredentials.length ? `Required: ${p.jobOrder.requiredCredentials.join(", ")}` : "This job order requires none"}>
          {v.credentials.length ? (
            <table className="data"><tbody>
              {v.credentials.map((c) => (
                <tr key={c.name}><td>{c.name}</td><td><Badge tone={CRED_TONE[c.state]}>{label(c.state)}</Badge></td><td className="muted">{c.expiresOn ? `expires ${ymd(c.expiresOn)}` : ""}</td></tr>
              ))}
            </tbody></table>
          ) : null}
          {creds.length ? (
            <>
              <div className="text-xs muted" style={{ margin: "12px 0 4px" }}>On file</div>
              <table className="data"><tbody>
                {creds.map((c) => (
                  <tr key={c.id}>
                    <td>{c.name}{c.number ? <span className="muted"> · {c.number}</span> : null}</td>
                    <td className="muted">{c.expiresOn ? `to ${ymd(c.expiresOn)}` : "no expiry"}</td>
                    <td>{c.verifiedAt ? <Badge tone="success">Verified</Badge> : <Badge tone="warning">Unverified</Badge>}</td>
                    <td>{access.manage ? <CredentialButtons id={c.id} verified={!!c.verifiedAt} /> : null}</td>
                  </tr>
                ))}
              </tbody></table>
            </>
          ) : null}
          {access.manage ? <div style={{ marginTop: 12 }}><CredentialForm candidateId={p.candidate.id} suggestions={p.jobOrder.requiredCredentials} /></div> : null}
        </Card>
      </div>

      {!perm ? (
        <div className="grid grid-2">
          <Card title="Rates" description="Each week is priced at the rate in force on its Monday">
            <table className="data">
              <thead><tr><th>From</th><th className="num">Pay</th><th className="num">Bill</th></tr></thead>
              <tbody>{p.rates.map((r) => <tr key={r.id}><td>{ymd(r.effectiveFrom)}</td><td className="num">{inr(Number(r.payRate))}</td><td className="num">{inr(Number(r.billRate))}</td></tr>)}</tbody>
            </table>
          </Card>
          <Card title="Change requests" description="Rate or end-date changes from a date, approved by someone else">
            {p.changes.length ? (
              <table className="data"><tbody>
                {p.changes.map((c) => (
                  <tr key={c.id}>
                    <td>
                      From {ymd(c.effectiveFrom)}: {[c.newPayRate !== null ? `pay ${inr(Number(c.newPayRate))}` : null, c.newBillRate !== null ? `bill ${inr(Number(c.newBillRate))}` : null, c.newEndDate ? `end ${ymd(c.newEndDate)}` : null].filter(Boolean).join(", ")}
                      <div className="text-xs muted">{c.reason}{c.decisionNote ? ` · ${c.decisionNote}` : ""}</div>
                    </td>
                    <td><Badge tone={c.status === "APPROVED" ? "success" : c.status === "REJECTED" ? "danger" : "warning"}>{label(c.status)}</Badge></td>
                    <td>{c.status === "PENDING" && access.approve ? <DecideChangeForm id={c.id} /> : null}</td>
                  </tr>
                ))}
              </tbody></table>
            ) : <p className="muted text-sm">None yet.</p>}
            {access.manage && ["APPROVED", "ACTIVE"].includes(p.status) ? <div style={{ marginTop: 12 }}><ChangeRequestForm placementId={p.id} /></div> : null}
          </Card>
        </div>
      ) : null}

      {!perm ? (
        <Card title="Timesheets" description={`In ${p.rateUnit === "DAY" ? "days" : "hours"}, Monday to Sunday. Submitting emails the client a one-time approval link.`}>
          {p.timesheets.length ? (
            <div className="table-wrap"><table className="data">
              <thead><tr><th>Week</th><th className="num">Total</th><th className="num">OT</th>{access.finance ? <><th className="num">Pay</th><th className="num">Bill</th><th className="num">Spread</th></> : null}<th>Status</th><th /></tr></thead>
              <tbody>
                {p.timesheets.map((t) => (
                  <tr key={t.id}>
                    <td>{ymd(t.weekStart)}<div className="text-xs muted">{t.days.map(Number).join(" · ")}</div></td>
                    <td className="num">{Number(t.units)}</td>
                    <td className="num">{Number(t.overtimeUnits) || "—"}</td>
                    {access.finance ? <><td className="num">{inr(Number(t.payAmount))}</td><td className="num">{inr(Number(t.billAmount))}</td><td className="num">{inr(Number(t.spread))}</td></> : null}
                    <td><Badge tone={TS_TONE[t.status]}>{label(t.status)}</Badge>{t.approvedByName ? <div className="text-xs muted">{t.approvedByName}</div> : null}{t.rejectReason ? <div className="text-xs" style={{ color: "var(--danger)" }}>{t.rejectReason}</div> : null}</td>
                    <td>
                      {access.manage && ["DRAFT", "REJECTED"].includes(t.status) ? <SubmitTimesheetButton id={t.id} /> : null}
                      {access.approve && t.status === "SUBMITTED" ? <ApproveOnBehalf id={t.id} /> : null}
                      {t.invoiceId ? <Link href={`/staffing/invoices/${t.invoiceId}`}>Invoice</Link> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          ) : <p className="muted text-sm">No time yet.</p>}
          {access.manage && running && weeks.length ? <div style={{ marginTop: 16 }}><TimesheetForm placementId={p.id} weeks={weeks} unit={p.rateUnit} /></div> : null}
        </Card>
      ) : null}
      {!running && !perm && p.status !== "PENDING" ? <Empty title="Time entry is closed">This placement was {label(p.status)}.</Empty> : null}
    </div>
  );
}
