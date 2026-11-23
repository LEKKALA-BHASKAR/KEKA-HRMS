import { forbidden } from "next/navigation";
import { prisma } from "@keka/db";
import { PERMISSIONS } from "@keka/rbac";
import { ewaStatus } from "@keka/services";
import { requireViewer, can } from "@/lib/context";
import { PageHead, Card, Stat, Badge, Callout, Empty } from "@/components/ui";
import { EwaRequestForm, EwaCancel } from "@/components/pay-plus-forms";
import { inr, ymd, label } from "@/lib/staffing";

export const metadata = { title: "Early pay — BOSS-HR" };

/**
 * My Finances › Early Pay (Gusto's Cashout, ADP's on-demand pay): draw part
 * of the pay already earned this month before payday. It comes off this
 * month's salary automatically.
 */
export default async function EarlyPayPage() {
  const viewer = await requireViewer();
  if (!viewer.employee || !can(viewer, PERMISSIONS.PAY_EWA_REQUEST) || viewer.tenant.disabledModules.includes("payroll")) forbidden();
  const [st, history] = await Promise.all([
    ewaStatus(viewer.tenantId, viewer.employee.id),
    prisma.ewaRequest.findMany({ where: { tenantId: viewer.tenantId, employeeId: viewer.employee.id }, orderBy: { requestedAt: "desc" }, take: 24 }),
  ]);
  const max = st.quote ? Math.max(0, st.quote.available - st.fee) : 0;
  return (
    <div className="stack gap-4">
      <PageHead title="Early pay" subtitle="Get part of the pay you have already earned this month, before payday" />
      {!st.enabled ? <Callout tone="info" title="Not switched on">Your company has not turned on early pay yet.</Callout> : (
        <>
          <div className="grid grid-3">
            <Stat label="Earned so far this month" value={inr(st.quote?.earned ?? 0)} meta={st.monthlyNet ? `Based on your usual take-home of ${inr(st.monthlyNet)}` : undefined} />
            <Stat label="Available now" value={inr(max)} meta={st.taken ? `${inr(st.taken)} already taken this month` : `Up to the limit your company set`} />
            <Stat label="Draws left this month" value={st.requestsLeft} />
          </div>
          <Card title="Get paid early">
            {st.open ? <EwaRequestForm max={max} min={st.minAmount} fee={st.fee} /> : <p className="text-sm muted">{st.reason}</p>}
          </Card>
        </>
      )}
      <Card title="History">
        {history.length ? (
          <table className="data">
            <thead><tr><th>Requested</th><th>For</th><th className="num">Amount</th><th>Status</th><th /></tr></thead>
            <tbody>{history.map((r) => (
              <tr key={r.id}>
                <td>{ymd(r.requestedAt)}</td><td className="muted">{r.month}/{r.year} salary</td><td className="num">{inr(Number(r.amount))}{Number(r.fee) ? <span className="muted"> + {inr(Number(r.fee))} fee</span> : null}</td>
                <td><Badge tone={r.status === "PAID" ? "success" : r.status === "REQUESTED" ? "warning" : "neutral"}>{label(r.status)}</Badge>{r.rejectReason ? <div className="text-xs muted">{r.rejectReason}</div> : null}</td>
                <td>{r.status === "REQUESTED" ? <EwaCancel id={r.id} /> : null}</td>
              </tr>
            ))}</tbody>
          </table>
        ) : <Empty title="No early pay yet" />}
      </Card>
    </div>
  );
}
