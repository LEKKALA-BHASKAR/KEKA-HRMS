import { forbidden } from "next/navigation";
import { prisma } from "@keka/db";
import { PERMISSIONS } from "@keka/rbac";
import { givingSettings, givingStatement } from "@keka/services";
import { requireViewer, can } from "@/lib/context";
import { PageHead, Card, Badge, Empty, Callout, Stat } from "@/components/ui";
import { PledgeForm, PledgeStop } from "@/components/pay-plus-forms";
import { inr } from "@/lib/staffing";

export const metadata = { title: "Giving — BOSS-HR" };

/**
 * My Finances › Giving (Gusto Giving): give to a listed charity every month
 * straight from salary; the company may match it. This year's gifts are
 * totalled for the 80G claim in your tax declaration.
 */
export default async function GivingPage() {
  const viewer = await requireViewer();
  if (!viewer.employee || !can(viewer, PERMISSIONS.PAY_GIVING_SELF) || viewer.tenant.disabledModules.includes("payroll")) forbidden();
  const now = new Date();
  const fy = now.getUTCMonth() + 1 >= 4 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
  const [gs, charities, pledges, stmt] = await Promise.all([
    givingSettings(viewer.tenantId),
    prisma.charity.findMany({ where: { tenantId: viewer.tenantId, isActive: true }, orderBy: { name: "asc" } }),
    prisma.givingPledge.findMany({ where: { tenantId: viewer.tenantId, employeeId: viewer.employee.id }, include: { charity: true }, orderBy: [{ status: "asc" }, { createdAt: "desc" }] }),
    givingStatement(viewer.tenantId, viewer.employee.id, fy),
  ]);
  return (
    <div className="stack gap-4">
      <PageHead title="Giving" subtitle={gs.matchPct ? `Your company matches ${gs.matchPct}% of what you give${Number(gs.matchCapMonthly) ? `, up to ${inr(Number(gs.matchCapMonthly))} a month` : ""}` : "Give to causes you care about, straight from your salary"} />
      {!gs.enabled ? <Callout tone="info" title="Not switched on">Your company has not turned on payroll giving yet.</Callout> : null}
      <div className="grid grid-3">
        <Stat label={`Given in FY ${fy}–${String(fy + 1).slice(-2)}`} value={inr(stmt.total)} meta="Deducted from salary; claim under 80G" />
        <Stat label="Matched by the company" value={inr(stmt.matched)} />
        <Stat label="Monthly gifts" value={pledges.filter((p) => p.status === "ACTIVE").length} />
      </div>
      {gs.enabled ? <Card title="Start a monthly gift"><PledgeForm charities={charities.map((c) => ({ value: c.id, label: `${c.name}${c.has80G ? " (80G)" : ""}` }))} /></Card> : null}
      <Card title="Your gifts">
        {pledges.length ? (
          <table className="data"><tbody>{pledges.map((p) => (
            <tr key={p.id}><td className="strong">{p.charity.name}</td><td className="num">{inr(Number(p.monthlyAmount))} a month</td><td className="muted">from {p.startMonth}/{p.startYear}</td><td><Badge tone={p.status === "ACTIVE" ? "success" : "neutral"}>{p.status === "ACTIVE" ? "Active" : "Stopped"}</Badge></td><td>{p.status === "ACTIVE" ? <PledgeStop id={p.id} /> : null}</td></tr>
          ))}</tbody></table>
        ) : <Empty title="No gifts yet" />}
      </Card>
      {stmt.rows.length ? (
        <Card title="80G statement" description="Use these for the donations section of your tax declaration">
          <table className="data">
            <thead><tr><th>Month</th><th>Charity</th><th>80G</th><th className="num">You gave</th><th className="num">Company match</th></tr></thead>
            <tbody>{stmt.rows.map((r) => <tr key={r.id}><td>{r.month}/{r.year}</td><td>{r.charity.name}</td><td>{r.charity.has80G ? "Yes" : "No"}</td><td className="num">{inr(Number(r.amount))}</td><td className="num">{inr(Number(r.matchAmount))}</td></tr>)}</tbody>
          </table>
        </Card>
      ) : null}
    </div>
  );
}
