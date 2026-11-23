import { forbidden } from "next/navigation";
import { prisma } from "@keka/db";
import { PERMISSIONS } from "@keka/rbac";
import { ewaSettings } from "@keka/services";
import { requireViewer, can } from "@/lib/context";
import { PageHead, Card, Badge, Empty, Stat } from "@/components/ui";
import { EwaDecide, EwaSettingsForm } from "@/components/pay-plus-forms";
import { inr, ymd, label } from "@/lib/staffing";

export const metadata = { title: "Earned wage access — BOSS-HR" };

/** Payroll › Early Pay: the earned-wage-access rules, requests to pay, and what each month will recover. */
export default async function EwaAdminPage() {
  const viewer = await requireViewer();
  if (!can(viewer, PERMISSIONS.PAY_EWA_MANAGE) || viewer.tenant.disabledModules.includes("payroll")) forbidden();
  const [s, open, recent] = await Promise.all([
    ewaSettings(viewer.tenantId),
    prisma.ewaRequest.findMany({ where: { tenantId: viewer.tenantId, status: "REQUESTED" }, include: { employee: { select: { firstName: true, lastName: true, employeeNumber: true } } }, orderBy: { requestedAt: "asc" } }),
    prisma.ewaRequest.findMany({ where: { tenantId: viewer.tenantId, status: { not: "REQUESTED" } }, include: { employee: { select: { firstName: true, lastName: true } } }, orderBy: { requestedAt: "desc" }, take: 40 }),
  ]);
  const paidThisMonth = recent.filter((r) => r.status === "PAID" && r.month === new Date().getUTCMonth() + 1 && r.year === new Date().getUTCFullYear());
  return (
    <div className="stack gap-4">
      <PageHead title="Earned wage access" subtitle="Employees draw part of this month's earned pay early; payroll recovers it in the same month" />
      <div className="grid grid-3">
        <Stat label="Waiting to be paid" value={open.length} meta={inr(open.reduce((a, r) => a + Number(r.amount), 0))} />
        <Stat label="Paid this month" value={paidThisMonth.length} meta={inr(paidThisMonth.reduce((a, r) => a + Number(r.amount), 0))} />
        <Stat label="Status" value={s.enabled ? "On" : "Off"} meta={`${s.maxPct}% of earned pay, ${s.maxRequestsPerMonth} draw(s) a month`} />
      </div>
      <Card title="Requests to pay">
        {open.length ? (
          <table className="data">
            <thead><tr><th>Employee</th><th>Requested</th><th className="num">Amount</th><th className="num">Earned then</th><th /></tr></thead>
            <tbody>{open.map((r) => (
              <tr key={r.id}><td className="strong">{r.employee.firstName} {r.employee.lastName}<div className="text-xs muted">{r.employee.employeeNumber}</div></td><td>{ymd(r.requestedAt)}</td><td className="num">{inr(Number(r.amount))}</td><td className="num muted">{inr(Number(r.earnedAtRequest))}</td><td><EwaDecide id={r.id} /></td></tr>
            ))}</tbody>
          </table>
        ) : <Empty title="Nothing to pay" />}
      </Card>
      <Card title="Rules"><EwaSettingsForm s={{ enabled: s.enabled, needsApproval: s.needsApproval, maxPct: s.maxPct, maxRequestsPerMonth: s.maxRequestsPerMonth, minAmount: Number(s.minAmount), fee: Number(s.fee), closeDaysBeforeMonthEnd: s.closeDaysBeforeMonthEnd }} /></Card>
      <Card title="Recent">
        {recent.length ? <table className="data"><tbody>{recent.map((r) => <tr key={r.id}><td>{r.employee.firstName} {r.employee.lastName}</td><td>{ymd(r.requestedAt)}</td><td className="num">{inr(Number(r.amount))}</td><td><Badge tone={r.status === "PAID" ? "success" : "neutral"}>{label(r.status)}</Badge></td><td className="muted text-xs">{r.paidReference ?? r.rejectReason ?? ""}</td></tr>)}</tbody></table> : <Empty title="None yet" />}
      </Card>
    </div>
  );
}
