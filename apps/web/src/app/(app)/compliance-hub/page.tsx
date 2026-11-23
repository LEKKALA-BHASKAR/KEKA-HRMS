import { forbidden } from "next/navigation";
import { PERMISSIONS } from "@keka/rbac";
import { complianceHub } from "@keka/services";
import { requireViewer, can } from "@/lib/context";
import { PageHead, Card, Badge, Stat, Empty } from "@/components/ui";
import { ConfirmDone, Reopen } from "./forms";

export const metadata = { title: "Compliance Hub — BOSS-HR" };

const TONE = { danger: "danger", warning: "warning", info: "info", ok: "success" } as const;
const ymd = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Org › Compliance Hub (Gusto's Compliance Hub, ADP's Compliance on Demand)
 * for Indian employers: labour laws that apply as each company and workplace
 * grows, the statutory calendar with what is already filed, and final
 * settlements against the Code on Wages' two-working-day deadline.
 */
export default async function ComplianceHubPage() {
  const viewer = await requireViewer();
  if (!can(viewer, PERMISSIONS.COMPLIANCE_VIEW)) forbidden();
  const manage = can(viewer, PERMISSIONS.COMPLIANCE_MANAGE);
  const hub = await complianceHub(viewer.tenantId);
  const open = hub.calendar.filter((c) => !c.done);
  return (
    <div className="stack gap-4">
      <PageHead title="Compliance Hub" subtitle="Labour laws that apply to you, statutory deadlines and final settlements — worked out from your own data" />
      <div className="grid grid-4">
        <Stat label="Overdue or missing" value={hub.counts.danger} tone={hub.counts.danger ? "neg" : undefined} />
        <Stat label="Due soon / to confirm" value={hub.counts.warning} />
        <Stat label="Coming up" value={hub.counts.info} />
        <Stat label="Done" value={hub.counts.ok} />
      </div>

      <Card title="Laws that apply" description="By headcount per company, per workplace and in contract labour; approaching means within two people">
        {hub.laws.length ? (
          <div className="table-wrap"><table className="data">
            <thead><tr><th>Law</th><th>Where</th><th className="num">People</th><th>What it needs</th><th>Status</th><th /></tr></thead>
            <tbody>{hub.laws.map((l) => (
              <tr key={l.key}>
                <td className="strong">{l.rule.key.replace(/_/g, " ")}<div className="text-xs muted">{l.rule.law}</div></td>
                <td>{l.unit}</td>
                <td className="num">{l.headcount} <span className="muted">/ {l.rule.threshold}</span></td>
                <td className="text-sm">{l.rule.requirement}{l.how ? <div className="text-xs" style={{ color: "var(--success)" }}>{l.how}</div> : null}</td>
                <td><Badge tone={TONE[l.severity]}>{l.status === "APPROACHING" ? "Approaching" : l.done ? "In place" : l.rule.check ? "Missing" : "Confirm"}</Badge></td>
                <td>{manage && l.status === "APPLIES" && !l.rule.check ? (l.done ? <Reopen k={l.key} /> : <ConfirmDone k={l.key} placeholder="e.g. IC constituted on 1 Oct" />) : null}</td>
              </tr>
            ))}</tbody>
          </table></div>
        ) : <Empty title="No thresholds reached yet" />}
      </Card>

      <Card title="Statutory calendar" description={`${open.length} open in the last 30 and next 60 days; filed returns and challans in BOSS HR are ticked automatically`}>
        {hub.calendar.length ? (
          <div className="table-wrap"><table className="data">
            <thead><tr><th>Due</th><th>What</th><th>For</th><th>Status</th><th /></tr></thead>
            <tbody>{hub.calendar.map((c) => (
              <tr key={c.key}>
                <td className="strong">{ymd(c.due)}</td>
                <td>{c.title}</td>
                <td className="muted">{c.period}</td>
                <td><Badge tone={TONE[c.severity]}>{c.done ? "Done" : c.severity === "danger" ? "Overdue" : c.severity === "warning" ? "Due soon" : "Upcoming"}</Badge>{c.how ? <div className="text-xs muted">{c.how}</div> : null}</td>
                <td>{manage ? (c.done ? (c.how?.startsWith("Confirmed") ? <Reopen k={`DUE:${c.key}`} /> : null) : <ConfirmDone k={`DUE:${c.key}`} placeholder="Challan / ack no." />) : null}</td>
              </tr>
            ))}</tbody>
          </table></div>
        ) : <Empty title="Nothing due" />}
      </Card>

      <Card title="Final settlements" description="Code on Wages, 2019 s.17(2): wages of someone who leaves are due within two working days">
        {hub.settlements.length ? (
          <table className="data">
            <thead><tr><th>Employee</th><th>Last day</th><th>Pay by</th><th>Settlement</th><th /></tr></thead>
            <tbody>{hub.settlements.map((x) => (
              <tr key={x.exitId}><td className="strong">{x.employee}</td><td>{ymd(x.lastWorkingDay)}</td><td>{ymd(x.due)}</td><td>{x.status.replace(/_/g, " ").toLowerCase()}</td><td><Badge tone={TONE[x.severity]}>{x.severity === "danger" ? "Overdue" : x.severity === "warning" ? "Due soon" : "Upcoming"}</Badge></td></tr>
            ))}</tbody>
          </table>
        ) : <Empty title="No settlements pending">Everyone who left recently has been paid.</Empty>}
      </Card>
    </div>
  );
}
