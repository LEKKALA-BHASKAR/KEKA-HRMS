import Link from "next/link";
import { forbidden } from "next/navigation";
import { prisma } from "@keka/db";
import { PERMISSIONS } from "@keka/rbac";
import { cashCheck, autopilotSettings } from "@keka/services";
import { requireViewer, can } from "@/lib/context";
import { PageHead, Card, Badge, Stat, Callout, Empty } from "@/components/ui";
import { CashForm, AutopilotForm, AutopilotCancel, AutopilotRunNow } from "@/components/pay-plus-forms";
import { inr } from "@/lib/staffing";

export const metadata = { title: "Cash check & autopilot — BOSS-HR" };

const TONE = { HIGH: "success", MEDIUM: "warning", LOW: "danger" } as const;

/**
 * Payroll › Autopilot: Gusto's "safe to pay" signal (cash on hand less bills
 * against what this payroll will cost) and payroll on autopilot (the month's
 * run prepared and, after a day's notice, finalised by itself).
 */
export default async function AutopilotPage() {
  const viewer = await requireViewer();
  if (!can(viewer, PERMISSIONS.PAY_AUTOPILOT_MANAGE) || viewer.tenant.disabledModules.includes("payroll")) forbidden();
  const [cash, ap, runs] = await Promise.all([
    cashCheck(viewer.tenantId),
    autopilotSettings(viewer.tenantId),
    prisma.payrollAutopilotRun.findMany({ where: { tenantId: viewer.tenantId }, include: { run: { select: { id: true, year: true, month: true, payGroup: { select: { name: true } } } } }, orderBy: { createdAt: "desc" }, take: 12 }),
  ]);
  return (
    <div className="stack gap-4">
      <PageHead title="Cash check & autopilot" subtitle="Know payroll is covered, then let it run itself" actions={<AutopilotRunNow />} />
      <div className="grid grid-4">
        <Stat label="Safe to pay?" value={cash.status ? <Badge tone={TONE[cash.status]}>{cash.status === "HIGH" ? "High" : cash.status === "MEDIUM" ? "Medium" : "Low"}</Badge> : "—"} meta={cash.cover !== null ? `Covers ${cash.cover}× this payroll` : "Enter your cash below"} />
        <Stat label="Cash in bank" value={inr(cash.balance)} meta={cash.balanceSource === "LEDGER" ? "From the books" : cash.asOf ? `Entered ${cash.asOf.toISOString().slice(0, 10)}` : undefined} />
        <Stat label="Bills due" value={inr(cash.bills)} />
        <Stat label="This payroll costs" value={inr(cash.need)} meta={cash.needSource === "RUN" ? "From this month's calculated run" : cash.needSource === "AVERAGE" ? "Average of the last 3 months" : "No payroll yet"} />
      </div>
      {cash.status === "LOW" ? <Callout tone="danger" title={`About ${inr(cash.shortfall)} short`}>Top up the salary account, or move bills, before this payroll runs. Autopilot will not submit while this is low.</Callout> : null}
      <Card title="Update cash on hand"><CashForm /></Card>
      <Card title="Autopilot"><AutopilotForm s={{ enabled: ap.enabled, daysBefore: ap.daysBefore, noticeHours: ap.noticeHours }} /></Card>
      <Card title="Autopilot runs">
        {runs.length ? (
          <table className="data"><tbody>{runs.map((a) => (
            <tr key={a.id}>
              <td className="strong"><Link href={`/payroll/runs/${a.run.id}`}>{a.run.payGroup.name} · {a.run.month}/{a.run.year}</Link></td>
              <td><Badge tone={a.status === "SUBMITTED" ? "success" : a.status === "SCHEDULED" ? "info" : a.status === "BLOCKED" ? "danger" : "neutral"}>{a.status.charAt(0) + a.status.slice(1).toLowerCase()}</Badge></td>
              <td className="text-sm">{a.status === "SCHEDULED" && a.scheduledFor ? `Submits ${new Date(a.scheduledFor.getTime() + 330 * 60_000).toISOString().slice(0, 16).replace("T", " ")} IST` : a.reasons.join(" ")}</td>
              <td>{["SCHEDULED", "BLOCKED"].includes(a.status) ? <AutopilotCancel runId={a.run.id} /> : null}</td>
            </tr>
          ))}</tbody></table>
        ) : <Empty title="No autopilot runs yet" />}
      </Card>
    </div>
  );
}
