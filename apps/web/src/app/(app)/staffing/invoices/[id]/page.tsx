import { forbidden, notFound } from "next/navigation";
import { prisma } from "@keka/db";
import { requireViewer } from "@/lib/context";
import { PageHead, Card, Badge, Callout } from "@/components/ui";
import { staffingAccess, inr, ymd, label } from "@/lib/staffing";
import { InvoiceButtons } from "../../_forms";

export const metadata = { title: "Invoice — BOSS-HR" };

/** Staffing › Invoice: its lines (one per approved week or permanent fee), GST and status. */
export default async function StaffInvoicePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string }> }) {
  const viewer = await requireViewer();
  if (!staffingAccess(viewer).finance) forbidden();
  const { id } = await params;
  const sp = await searchParams;
  const inv = await prisma.staffingInvoice.findFirst({ where: { id, tenantId: viewer.tenantId }, include: { client: true, lines: { orderBy: { description: "asc" } } } });
  if (!inv) notFound();
  return (
    <div className="stack gap-4">
      <PageHead title={inv.number} subtitle={<>{inv.client.name} · {ymd(inv.periodFrom)} → {ymd(inv.periodTo)} · <Badge tone={inv.status === "PAID" ? "success" : inv.status === "VOID" ? "neutral" : "warning"}>{label(inv.status)}</Badge></>} actions={<InvoiceButtons id={inv.id} status={inv.status} />} />
      {sp.created ? <Callout tone="success" title="Invoice created">The weeks on it are marked invoiced and will not be billed again.</Callout> : null}
      <Card>
        <p className="text-sm muted">Bill to: {[inv.client.name, inv.client.addressLine1, inv.client.city, inv.client.state].filter(Boolean).join(", ")}{inv.client.gstin ? ` · GSTIN ${inv.client.gstin}` : ""}{inv.poNumber ? ` · PO ${inv.poNumber}` : ""}</p>
        <table className="data">
          <thead><tr><th>Description</th><th className="num">Qty</th><th className="num">Rate</th><th className="num">Amount</th></tr></thead>
          <tbody>
            {inv.lines.map((l) => <tr key={l.id}><td>{l.description}</td><td className="num">{Number(l.quantity)}</td><td className="num">{inr(Number(l.rate))}</td><td className="num">{inr(Number(l.amount))}</td></tr>)}
            <tr className="subtotal"><td colSpan={3}>Subtotal</td><td className="num">{inr(Number(inv.subtotal))}</td></tr>
            <tr className="subtotal"><td colSpan={3}>GST {Number(inv.taxPct)}%</td><td className="num">{inr(Number(inv.taxAmount))}</td></tr>
            <tr className="total-row"><td colSpan={3}>Total</td><td className="num">{inr(Number(inv.total))}</td></tr>
          </tbody>
        </table>
      </Card>
    </div>
  );
}
