import Link from "next/link";
import { forbidden } from "next/navigation";
import { prisma } from "@keka/db";
import { MONTH_NAMES } from "@keka/shared";
import { comparePayslips, isMyPayHidden } from "@keka/services";
import { requireViewer } from "@/lib/context";
import { PageHead, Card, Badge, Empty } from "@/components/ui";

export const metadata = { title: "Compare payslips — BOSS-HR" };

const inr = (v: number) => `₹${v.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const TYPE: Record<string, string> = { EARNING: "Earnings", PERK: "Perquisites", REIMBURSEMENT: "Reimbursements", DEDUCTION: "Deductions", EMPLOYER_CONTRIBUTION: "Employer contributions" };

/**
 * My Finances › My Pay › Compare (ADP's pay-statement comparison): any two
 * of your released payslips side by side — every line, the change, what is
 * new or gone, and in plain words why your take-home moved.
 */
export default async function ComparePayslipsPage({ searchParams }: { searchParams: Promise<{ a?: string; b?: string }> }) {
  const viewer = await requireViewer();
  if (!viewer.employee || viewer.tenant.disabledModules.includes("payroll") || (await isMyPayHidden(viewer.tenantId))) forbidden();
  const employeeId = viewer.employee.id;
  const slips = await prisma.payslip.findMany({
    where: { employeeId, isSegregated: false, status: "RELEASED", run: { tenantId: viewer.tenantId, status: "FINALIZED" } },
    orderBy: [{ year: "desc" }, { month: "desc" }], select: { id: true, year: true, month: true, runId: true },
  });
  const key = (s: { year: number; month: number }) => `${s.year}-${String(s.month).padStart(2, "0")}`;
  const label = (s: { year: number; month: number }) => `${MONTH_NAMES[s.month - 1]} ${s.year}`;
  const sp = await searchParams;
  const b = slips.find((s) => key(s) === sp.b) ?? slips[0];
  const a = slips.find((s) => key(s) === sp.a) ?? slips.find((s) => b && key(s) < key(b)) ?? null;
  if (!a || !b) return <div className="stack gap-4"><PageHead title="Compare payslips" /><Empty title="Two released payslips are needed">Once you have two months of payslips, compare them here.</Empty></div>;
  const lines = async (runId: string) => (await prisma.payrollRunEmployee.findUnique({ where: { runId_employeeId: { runId, employeeId } }, select: { lines: { where: { showOnPayslip: true }, select: { code: true, name: true, type: true, amount: true } } } }))?.lines.map((l) => ({ ...l, amount: Number(l.amount) })) ?? [];
  const c = comparePayslips(await lines(a.runId), await lines(b.runId));
  const groups = [...new Set(c.rows.map((r) => r.type))];
  return (
    <div className="stack gap-4">
      <PageHead title="Compare payslips" subtitle="Two months side by side, and why your take-home changed" actions={<Link className="btn" href="/finances/pay/payslips">Pay slips</Link>} />
      <form className="row gap-2 wrap">
        <select name="a" className="select" defaultValue={key(a)} aria-label="Earlier month" style={{ width: "auto" }}>{slips.map((s) => <option key={s.id} value={key(s)}>{label(s)}</option>)}</select>
        <span className="muted">vs</span>
        <select name="b" className="select" defaultValue={key(b)} aria-label="Later month" style={{ width: "auto" }}>{slips.map((s) => <option key={s.id} value={key(s)}>{label(s)}</option>)}</select>
        <button className="btn" type="submit">Compare</button>
      </form>
      <Card title="What changed">
        <ul style={{ margin: 0, paddingLeft: 18 }}>{c.notes.map((n) => <li key={n} className="text-sm" style={{ marginBottom: 4 }}>{n}</li>)}</ul>
      </Card>
      <Card tight>
        <table className="data">
          <thead><tr><th>Component</th><th className="num">{label(a)}</th><th className="num">{label(b)}</th><th className="num">Change</th><th /></tr></thead>
          <tbody>
            {groups.map((g) => [
              <tr key={`h-${g}`} className="subtotal"><td colSpan={5}>{TYPE[g] ?? g}</td></tr>,
              ...c.rows.filter((r) => r.type === g).map((r) => (
                <tr key={r.code}>
                  <td>{r.name}</td><td className="num">{inr(r.a)}</td><td className="num">{inr(r.b)}</td>
                  <td className="num" style={{ color: r.diff === 0 ? undefined : (r.diff > 0) === (r.type !== "DEDUCTION") ? "var(--success)" : "var(--danger)" }}>{r.diff === 0 ? "—" : `${r.diff > 0 ? "+" : "−"}${inr(Math.abs(r.diff))}${r.pct !== null ? ` (${r.pct > 0 ? "+" : ""}${r.pct}%)` : ""}`}</td>
                  <td>{r.change === "NEW" ? <Badge tone="info">New</Badge> : r.change === "GONE" ? <Badge tone="neutral">Not this month</Badge> : null}</td>
                </tr>
              )),
            ])}
            <tr className="total-row"><td>Gross earnings</td><td className="num">{inr(c.totals.earnings[0])}</td><td className="num">{inr(c.totals.earnings[1])}</td><td className="num">{inr(c.totals.earnings[1] - c.totals.earnings[0])}</td><td /></tr>
            <tr className="total-row"><td>Deductions</td><td className="num">{inr(c.totals.deductions[0])}</td><td className="num">{inr(c.totals.deductions[1])}</td><td className="num">{inr(c.totals.deductions[1] - c.totals.deductions[0])}</td><td /></tr>
            <tr className="total-row"><td>Take-home</td><td className="num">{inr(c.totals.net[0])}</td><td className="num">{inr(c.totals.net[1])}</td><td className="num strong">{inr(c.totals.net[1] - c.totals.net[0])}</td><td /></tr>
          </tbody>
        </table>
      </Card>
    </div>
  );
}
