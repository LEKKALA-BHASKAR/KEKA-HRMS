import { forbidden } from "next/navigation";
import { prisma } from "@keka/db";
import { PERMISSIONS } from "@keka/rbac";
import { requireViewer, can } from "@/lib/context";
import { PageHead, Card, Badge, Empty, Callout } from "@/components/ui";
import { GarnishmentForm, GarnishmentStatus, ApplyDeductions, RemitForm } from "@/components/pay-plus-forms";
import { inr, ymd, label } from "@/lib/staffing";

export const metadata = { title: "Garnishments — BOSS-HR" };

/**
 * Payroll › Garnishments: court attachment, maintenance and tax-recovery
 * orders against salaries. Each month's instalment is worked out within the
 * Code of Civil Procedure's protected amount (the first ₹1,000 and two-thirds
 * of the rest; a third for maintenance), added to payroll, and paid over to
 * the court or authority from the remittance register.
 */
export default async function GarnishmentsPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const viewer = await requireViewer();
  if (!can(viewer, PERMISSIONS.PAY_GARNISHMENT_MANAGE) || viewer.tenant.disabledModules.includes("payroll")) forbidden();
  const sp = await searchParams;
  const now = new Date(Date.now() + 330 * 60_000);
  const month = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
  const [orders, employees, toRemit] = await Promise.all([
    prisma.garnishment.findMany({ where: { tenantId: viewer.tenantId }, include: { employee: { select: { firstName: true, lastName: true, employeeNumber: true } }, deductions: { orderBy: [{ year: "desc" }, { month: "desc" }] } }, orderBy: [{ status: "asc" }, { createdAt: "desc" }] }),
    prisma.employee.findMany({ where: { tenantId: viewer.tenantId, status: { in: ["CONFIRMED", "PROBATION", "NOTICE_PERIOD"] } }, select: { id: true, firstName: true, lastName: true, employeeNumber: true }, orderBy: { firstName: "asc" } }),
    prisma.garnishmentDeduction.findMany({ where: { tenantId: viewer.tenantId, remittedAt: null, amount: { gt: 0 } }, include: { garnishment: { select: { caseNumber: true, payeeName: true, employee: { select: { firstName: true, lastName: true } } } } }, orderBy: [{ year: "asc" }, { month: "asc" }] }),
  ]);
  const processed = new Set((await prisma.adhocTransaction.findMany({ where: { id: { in: toRemit.map((d) => d.adhocTransactionId).filter((x): x is string => !!x) }, isProcessed: true }, select: { id: true } })).map((a) => a.id));
  const remittable = toRemit.filter((d) => d.adhocTransactionId && processed.has(d.adhocTransactionId));
  return (
    <div className="stack gap-4">
      <PageHead title="Wage garnishments" subtitle="Court and authority orders against salaries, within the law's protected amount" actions={<ApplyDeductions month={month} />} />
      {sp.saved ? <Callout tone="success" title="Order recorded">Apply it to this month's payroll with the button above (it also runs every night).</Callout> : null}
      <Card title="Orders">
        {orders.length ? (
          <div className="table-wrap"><table className="data">
            <thead><tr><th>Employee</th><th>Order</th><th>Instalment</th><th className="num">Decree</th><th className="num">Deducted</th><th>Status</th><th /></tr></thead>
            <tbody>{orders.map((o) => {
              const deducted = o.deductions.reduce((a, d) => a + Number(d.amount), 0);
              const last = o.deductions[0];
              return (
                <tr key={o.id}>
                  <td className="strong">{o.employee.firstName} {o.employee.lastName}<div className="text-xs muted">{o.employee.employeeNumber}</div></td>
                  <td>{label(o.kind)} · {o.caseNumber}<div className="text-xs muted">{o.authority} → {o.payeeName}</div></td>
                  <td>{o.monthlyAmount !== null ? `${inr(Number(o.monthlyAmount))} a month` : `${Number(o.percentOfNet)}% of net`}{last ? <div className="text-xs muted">{last.month}/{last.year}: {inr(Number(last.amount))}{last.capped ? ` (capped at limit ${inr(Number(last.attachableLimit))})` : ""}</div> : null}</td>
                  <td className="num">{o.totalAmount !== null ? inr(Number(o.totalAmount)) : "Open-ended"}</td>
                  <td className="num">{inr(deducted)}</td>
                  <td><Badge tone={o.status === "ACTIVE" ? "warning" : o.status === "COMPLETED" ? "success" : "neutral"}>{label(o.status)}</Badge></td>
                  <td><GarnishmentStatus id={o.id} status={o.status} /></td>
                </tr>
              );
            })}</tbody>
          </table></div>
        ) : <Empty title="No orders" />}
      </Card>
      <Card title="Pay over to courts and authorities" description="Deducted in a finalised payroll and not yet paid over">
        <RemitForm rows={remittable.map((d) => ({ id: d.id, label: `${d.month}/${d.year} · ${d.garnishment.employee.firstName} ${d.garnishment.employee.lastName} · ${d.garnishment.caseNumber} → ${d.garnishment.payeeName} · ${inr(Number(d.amount))}` }))} />
      </Card>
      <Card title="Record an order"><GarnishmentForm employees={employees.map((e) => ({ value: e.id, label: `${e.firstName} ${e.lastName} (${e.employeeNumber})` }))} defaultStart={month} /></Card>
      {orders.some((o) => o.deductions.length) ? <p className="text-xs muted">Last updated {ymd(new Date())}.</p> : null}
    </div>
  );
}
