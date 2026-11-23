import Link from "next/link";
import { partnerClients } from "@keka/services";
import { requirePartner } from "@/lib/partner/session";
import { Badge, Empty } from "@/components/ui";
import { PartnerFrame } from "./frame";
import s from "./partner.module.css";

export const metadata = { title: "Your clients — BOSS-HR" };
const inr = (v: number) => `₹${v.toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;
const MONTHS = ["", "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * The accountant's home (Gusto Pro): every client company that has given
 * the firm access, with its last payroll and what needs attention — runs in
 * progress, approvals waiting, filings not yet filed.
 */
export default async function PartnerHome() {
  const partner = await requirePartner();
  const clients = await partnerClients(partner.id);
  const attention = clients.filter((c) => c.openRuns || c.pendingApprovals || c.filingsOpen);
  return (
    <PartnerFrame partner={partner}>
      <div className="page-head"><div className="page-title-group"><h1>Your clients</h1><div className="page-subtitle">{clients.length} compan{clients.length === 1 ? "y" : "ies"} · {attention.length} need attention</div></div></div>
      {clients.length ? (
        <div className={s.grid}>
          {clients.map((c) => (
            <Link key={c.tenantId} href={`/partner/clients/${c.tenantId}`} className={s.card}>
              <h2>{c.name}</h2>
              <div className={s.facts}>
                <span>{c.headcount} employees</span>
                {c.lastRun ? <span>Last payroll {MONTHS[c.lastRun.month]} {c.lastRun.year}: {c.lastRun.status.toLowerCase().replace("_", " ")} · net {inr(c.lastRun.net)}</span> : null}
                {c.expiresAt ? <span>Access until {c.expiresAt.toISOString().slice(0, 10)}</span> : null}
              </div>
              {c.openRuns || c.pendingApprovals || c.filingsOpen ? (
                <div className={s.attention}>{[c.openRuns ? `${c.openRuns} run(s) in progress` : null, c.pendingApprovals ? `${c.pendingApprovals} approval(s) waiting` : null, c.filingsOpen ? `${c.filingsOpen} filing(s) not filed` : null].filter(Boolean).join(" · ")}</div>
              ) : <div><Badge tone="success">All clear</Badge></div>}
              <div className="row gap-1 wrap">{c.scopes.map((x) => <Badge key={x} tone="neutral">{x.toLowerCase()}</Badge>)}</div>
            </Link>
          ))}
        </div>
      ) : <Empty title="No clients yet">When a company gives your firm access, it appears here.</Empty>}
    </PartnerFrame>
  );
}
