import { forbidden } from "next/navigation";
import { prisma } from "@keka/db";
import { PERMISSIONS } from "@keka/rbac";
import { givingSettings } from "@keka/services";
import { requireViewer, can } from "@/lib/context";
import { PageHead, Card, Badge, Empty, Stat } from "@/components/ui";
import { GivingSettingsForm, CharityForm, ApplyDeductions } from "@/components/pay-plus-forms";
import { inr } from "@/lib/staffing";

export const metadata = { title: "Payroll giving — BOSS-HR" };

/** Payroll › Giving: listed charities, the company match, and each month's gifts to remit. */
export default async function GivingAdminPage() {
  const viewer = await requireViewer();
  if (!can(viewer, PERMISSIONS.PAY_GIVING_MANAGE) || viewer.tenant.disabledModules.includes("payroll")) forbidden();
  const now = new Date(Date.now() + 330 * 60_000);
  const month = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
  const [gs, charities, byMonth] = await Promise.all([
    givingSettings(viewer.tenantId),
    prisma.charity.findMany({ where: { tenantId: viewer.tenantId }, include: { _count: { select: { pledges: { where: { status: "ACTIVE" } } } } }, orderBy: { name: "asc" } }),
    prisma.givingContribution.groupBy({ by: ["year", "month", "charityId"], where: { tenantId: viewer.tenantId }, _sum: { amount: true, matchAmount: true }, _count: true, orderBy: [{ year: "desc" }, { month: "desc" }], take: 60 }),
  ]);
  const name = (id: string) => charities.find((c) => c.id === id)?.name ?? "—";
  const active = charities.reduce((a, c) => a + c._count.pledges, 0);
  return (
    <div className="stack gap-4">
      <PageHead title="Payroll giving" subtitle="Monthly gifts from salary to listed charities, matched by the company" actions={<ApplyDeductions month={month} />} />
      <div className="grid grid-3">
        <Stat label="Active monthly gifts" value={active} />
        <Stat label="Company match" value={`${gs.matchPct}%`} meta={Number(gs.matchCapMonthly) ? `up to ${inr(Number(gs.matchCapMonthly))} a person a month` : "no cap"} />
        <Stat label="Status" value={gs.enabled ? "On" : "Off"} />
      </div>
      <Card title="Settings"><GivingSettingsForm s={{ enabled: gs.enabled, matchPct: gs.matchPct, matchCapMonthly: Number(gs.matchCapMonthly) }} /></Card>
      <Card title="Charities">
        {charities.length ? <table className="data"><tbody>{charities.map((c) => <tr key={c.id}><td className="strong">{c.name}</td><td className="muted">{[c.registrationNo, c.pan].filter(Boolean).join(" · ")}</td><td>{c.has80G ? <Badge tone="success">80G</Badge> : null}</td><td className="num">{c._count.pledges} giving</td><td>{c.isActive ? null : <Badge tone="neutral">Inactive</Badge>}</td></tr>)}</tbody></table> : <Empty title="No charities listed" />}
        <div style={{ marginTop: 16 }}><CharityForm /></div>
      </Card>
      <Card title="Register" description="Gifts and match by month and charity — what to remit">
        {byMonth.length ? (
          <table className="data">
            <thead><tr><th>Month</th><th>Charity</th><th className="num">Gifts</th><th className="num">From salaries</th><th className="num">Company match</th><th className="num">Total</th></tr></thead>
            <tbody>{byMonth.map((r) => <tr key={`${r.year}-${r.month}-${r.charityId}`}><td>{r.month}/{r.year}</td><td>{name(r.charityId)}</td><td className="num">{r._count}</td><td className="num">{inr(Number(r._sum.amount ?? 0))}</td><td className="num">{inr(Number(r._sum.matchAmount ?? 0))}</td><td className="num strong">{inr(Number(r._sum.amount ?? 0) + Number(r._sum.matchAmount ?? 0))}</td></tr>)}</tbody>
          </table>
        ) : <Empty title="No gifts yet" />}
      </Card>
    </div>
  );
}
