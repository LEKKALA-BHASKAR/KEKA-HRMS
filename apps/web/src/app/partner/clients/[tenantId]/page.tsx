import { notFound } from "next/navigation";
import { partnerClientDetail } from "@keka/services";
import { requirePartner } from "@/lib/partner/session";
import { Card, Badge, Empty } from "@/components/ui";
import { PartnerFrame } from "../../frame";

export const metadata = { title: "Client — BOSS-HR" };
const inr = (v: unknown) => `₹${Number(v ?? 0).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;

/** One client, read-only: payroll by month, statutory filings and headcount — within the scopes granted. Viewing is logged at the client. */
export default async function PartnerClientPage({ params }: { params: Promise<{ tenantId: string }> }) {
  const partner = await requirePartner();
  const { tenantId } = await params;
  const d = await partnerClientDetail(partner.id, tenantId);
  if (!d) notFound();
  return (
    <PartnerFrame partner={partner}>
      <div className="page-head"><div className="page-title-group"><h1>{d.client}</h1><div className="page-subtitle">Read-only · {d.scopes.join(", ").toLowerCase()}{d.expiresAt ? ` · access until ${d.expiresAt.toISOString().slice(0, 10)}` : ""}</div></div></div>
      <div className="stack gap-4">
        {d.scopes.includes("PAYROLL") ? (
          <Card title="Payroll by month" tight>
            {d.runs.length ? (
              <table className="data">
                <thead><tr><th>Month</th><th>Pay group</th><th>Status</th><th className="num">People</th><th className="num">Gross</th><th className="num">Deductions</th><th className="num">Net pay</th><th className="num">Employer contributions</th></tr></thead>
                <tbody>{d.runs.map((r) => <tr key={r.id}><td>{r.month}/{r.year}</td><td>{r.payGroup.name}</td><td><Badge tone={r.status === "FINALIZED" ? "success" : "warning"}>{r.status.toLowerCase().replace("_", " ")}</Badge></td><td className="num">{r.employeeCount}</td><td className="num">{inr(r.totalGross)}</td><td className="num">{inr(r.totalDeductions)}</td><td className="num">{inr(r.totalNetPay)}</td><td className="num">{inr(r.totalEmployerCost)}</td></tr>)}</tbody>
              </table>
            ) : <Empty title="No payroll yet" />}
          </Card>
        ) : null}
        {d.scopes.includes("FILINGS") ? (
          <Card title="Statutory filings" tight>
            {d.filings.length ? <table className="data"><tbody>{d.filings.map((f) => <tr key={f.id}><td>{f.type}</td><td>FY {f.fyStartYear}{f.quarter ? ` Q${f.quarter}` : ""}{f.month ? ` · month ${f.month}` : ""}</td><td><Badge tone={f.status === "FILED" || f.status === "ACKNOWLEDGED" ? "success" : "warning"}>{f.status.toLowerCase()}</Badge></td></tr>)}</tbody></table> : <Empty title="No filings yet" />}
          </Card>
        ) : null}
        {d.scopes.includes("REPORTS") ? (
          <Card title="Headcount">{d.byStatus.length ? <div className="row gap-2 wrap">{d.byStatus.map((b) => <Badge key={b.status} tone="neutral">{b.status.toLowerCase().replace("_", " ")}: {b._count}</Badge>)}</div> : <Empty title="No people" />}</Card>
        ) : null}
      </div>
    </PartnerFrame>
  );
}
