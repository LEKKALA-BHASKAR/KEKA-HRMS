import Link from "next/link";
import { forbidden } from "next/navigation";
import { prisma } from "@keka/db";
import { requireViewer } from "@/lib/context";
import { PageHead, Card, Empty, Badge } from "@/components/ui";
import { staffingAccess, inr, ymd, label } from "@/lib/staffing";
import { InvoiceForm } from "../_forms";

export const metadata = { title: "Client invoices — BOSS-HR" };

/** Staffing › Invoices: bill clients for approved time and permanent fees, by period and PO. */
export default async function StaffInvoicesPage() {
  const viewer = await requireViewer();
  if (!staffingAccess(viewer).finance) forbidden();
  const now = new Date();
  const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  const to = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0));
  const [invoices, clients, ready] = await Promise.all([
    prisma.staffingInvoice.findMany({ where: { tenantId: viewer.tenantId }, orderBy: { issuedAt: "desc" }, take: 200, include: { client: { select: { name: true } }, _count: { select: { lines: true } } } }),
    prisma.client.findMany({ where: { tenantId: viewer.tenantId, staffingPlacements: { some: {} } }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.staffingTimesheet.groupBy({ by: ["placementId"], where: { tenantId: viewer.tenantId, status: "APPROVED", invoiceId: null }, _sum: { billAmount: true } }),
  ]);
  const readyTotal = ready.reduce((a, r) => a + Number(r._sum.billAmount ?? 0), 0);
  return (
    <div className="stack gap-4">
      <PageHead title="Client invoices" subtitle={`${inr(readyTotal)} of approved time is waiting to be invoiced`} />
      <Card title="New invoice" description="Takes every approved, un-invoiced week (and new permanent fees) for the client in the period">
        <InvoiceForm clients={clients.map((c) => ({ value: c.id, label: c.name }))} from={ymd(from)} to={ymd(to)} />
      </Card>
      <Card tight>
        {invoices.length ? (
          <div className="table-wrap"><table className="data">
            <thead><tr><th>Invoice</th><th>Client</th><th>Period</th><th className="num">Lines</th><th className="num">Total</th><th>Status</th></tr></thead>
            <tbody>
              {invoices.map((i) => (
                <tr key={i.id}>
                  <td><Link className="strong" href={`/staffing/invoices/${i.id}`}>{i.number}</Link><div className="text-xs muted">{ymd(i.issuedAt)}{i.poNumber ? ` · PO ${i.poNumber}` : ""}</div></td>
                  <td>{i.client.name}</td>
                  <td className="muted">{ymd(i.periodFrom)} → {ymd(i.periodTo)}</td>
                  <td className="num">{i._count.lines}</td>
                  <td className="num">{inr(Number(i.total))}</td>
                  <td><Badge tone={i.status === "PAID" ? "success" : i.status === "VOID" ? "neutral" : "warning"}>{label(i.status)}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table></div>
        ) : <Empty title="No invoices yet" />}
      </Card>
    </div>
  );
}
