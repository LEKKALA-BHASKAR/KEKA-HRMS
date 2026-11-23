import { forbidden } from "next/navigation";
import { prisma } from "@keka/db";
import { PERMISSIONS } from "@keka/rbac";
import { splitProgress } from "@keka/services";
import { requireViewer, can } from "@/lib/context";
import { PageHead, Card, Badge, Empty, Progress } from "@/components/ui";
import { SavingsAccountForm, SplitForm, SplitRemove } from "@/components/pay-plus-forms";
import { inr } from "@/lib/staffing";

export const metadata = { title: "Pay splits — BOSS-HR" };

const mask = (n: string) => `XXXX${n.slice(-4)}`;

/**
 * My Finances › Pay Splits (Gusto's savings goals and pay split): send part
 * of each salary to other accounts — a fixed amount or a percentage — with
 * optional savings goals and their progress. The rest goes to the main
 * account. New accounts are verified by payroll before money goes there.
 */
export default async function PaySplitsPage() {
  const viewer = await requireViewer();
  if (!viewer.employee || !can(viewer, PERMISSIONS.PAY_SPLIT_SELF) || viewer.tenant.disabledModules.includes("payroll")) forbidden();
  const [accounts, splits] = await Promise.all([
    prisma.employeeBankAccount.findMany({ where: { employeeId: viewer.employee.id }, orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }] }),
    splitProgress(viewer.tenantId, viewer.employee.id),
  ]);
  const others = accounts.filter((a) => !a.isPrimary);
  const active = splits.filter((s) => s.isActive);
  return (
    <div className="stack gap-4">
      <PageHead title="Pay splits & savings goals" subtitle="Split each salary across your accounts — fixed amounts first, then percentages; the rest to your main account" />
      <Card title="Your splits">
        {active.length ? (
          <table className="data">
            <thead><tr><th>Split</th><th>To</th><th className="num">Each salary</th><th>Goal</th><th /></tr></thead>
            <tbody>{active.map((s) => (
              <tr key={s.id}>
                <td className="strong">{s.label}</td>
                <td>{s.bankAccount.bankName} {mask(s.bankAccount.accountNumber)} {s.bankAccount.isVerified ? null : <Badge tone="warning">Waiting for verification</Badge>}</td>
                <td className="num">{s.kind === "FIXED" ? inr(Number(s.value)) : `${Number(s.value)}%`}</td>
                <td style={{ minWidth: 200 }}>{s.goalAmount ? <><Progress value={Math.min(s.saved, Number(s.goalAmount))} max={Number(s.goalAmount)} tone={s.saved >= Number(s.goalAmount) ? "success" : undefined} /><div className="text-xs muted">{inr(s.saved)} of {inr(Number(s.goalAmount))}</div></> : <span className="text-xs muted">{inr(s.saved)} saved</span>}</td>
                <td><SplitRemove id={s.id} /></td>
              </tr>
            ))}</tbody>
          </table>
        ) : <Empty title="No splits">All your salary goes to your main account.</Empty>}
        <div style={{ marginTop: 16 }}><SplitForm accounts={others.map((a) => ({ value: a.id, label: `${a.bankName} ${mask(a.accountNumber)}${a.isVerified ? "" : " (unverified)"}` }))} /></div>
      </Card>
      <Card title="Your bank accounts">
        <table className="data"><tbody>{accounts.map((a) => (
          <tr key={a.id}><td className="strong">{a.bankName}</td><td className="mono">{mask(a.accountNumber)}</td><td>{a.ifsc}</td><td>{a.isPrimary ? <Badge tone="info">Main (salary)</Badge> : null} {a.isVerified ? <Badge tone="success">Verified</Badge> : <Badge tone="warning">Unverified</Badge>}</td></tr>
        ))}</tbody></table>
        <div style={{ marginTop: 16 }}><SavingsAccountForm /></div>
      </Card>
    </div>
  );
}
