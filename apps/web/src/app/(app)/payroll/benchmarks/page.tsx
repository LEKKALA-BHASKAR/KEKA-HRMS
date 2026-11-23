import { forbidden } from "next/navigation";
import { PERMISSIONS } from "@keka/rbac";
import { benchmarkReport } from "@keka/services";
import { requireViewer, can } from "@/lib/context";
import { PageHead, Card, Badge, Empty, Stat } from "@/components/ui";
import { SurveyForm } from "@/components/pay-plus-forms";
import { inr } from "@/lib/staffing";

export const metadata = { title: "Market pay — BOSS-HR" };

const BAND: Record<string, { label: string; tone: "danger" | "warning" | "success" | "info" | "neutral" }> = {
  BELOW_P25: { label: "Below market (< P25)", tone: "danger" }, P25_P50: { label: "P25–P50", tone: "warning" }, P50_P75: { label: "P50–P75", tone: "success" },
  P75_P90: { label: "P75–P90", tone: "info" }, ABOVE_P90: { label: "Above P90", tone: "neutral" },
};

/**
 * Payroll › Benchmarks (ADP's compensation benchmarks): everyone's CTC
 * against the market range for their role and city from an uploaded pay
 * survey — compa-ratio, band, and who is paid below market.
 */
export default async function BenchmarksPage() {
  const viewer = await requireViewer();
  if (!can(viewer, PERMISSIONS.PAY_BENCHMARK_VIEW) || viewer.tenant.disabledModules.includes("payroll")) forbidden();
  const r = await benchmarkReport(viewer.tenantId);
  const below = r.lines.filter((l) => l.band === "BELOW_P25").length;
  const avg = r.lines.length ? Math.round((r.lines.reduce((a, l) => a + (l.compa ?? 0), 0) / r.lines.length) * 100) / 100 : null;
  return (
    <div className="stack gap-4">
      <PageHead title="Market pay benchmarks" subtitle={r.survey ? `${r.survey.name}, effective ${r.survey.effectiveDate.toISOString().slice(0, 10)}` : "Upload a pay survey to compare salaries with the market"} />
      {r.survey ? (
        <div className="grid grid-4">
          <Stat label="People compared" value={r.lines.length} meta={r.unmatched ? `${r.unmatched} without a matching role or CTC` : undefined} />
          <Stat label="Average compa-ratio" value={avg ?? "—"} meta="1.00 = market median" />
          <Stat label="Below market" value={below} meta="Under the 25th percentile" tone={below ? "neg" : undefined} />
          <Stat label="Above P90" value={r.lines.filter((l) => l.band === "ABOVE_P90").length} />
        </div>
      ) : null}
      {r.lines.length ? (
        <Card tight>
          <div className="table-wrap"><table className="data">
            <thead><tr><th>Employee</th><th>Role · city</th><th className="num">CTC</th><th className="num">Market P25 / P50 / P75</th><th className="num">Compa</th><th>Band</th></tr></thead>
            <tbody>{r.lines.map((l) => (
              <tr key={l.employeeId}>
                <td className="strong">{l.name}</td><td>{l.title}<div className="text-xs muted">{l.city ?? "—"}</div></td><td className="num">{inr(l.ctc)}</td>
                <td className="num muted">{inr(l.p25)} / {inr(l.p50)} / {inr(l.p75)}</td><td className="num">{l.compa ?? "—"}</td><td><Badge tone={BAND[l.band].tone}>{BAND[l.band].label}</Badge></td>
              </tr>
            ))}</tbody>
          </table></div>
        </Card>
      ) : r.survey ? <Empty title="No one matched">Survey job titles are matched to employees' job titles (same city first, then all India).</Empty> : null}
      {can(viewer, PERMISSIONS.PAY_BENCHMARK_MANAGE) ? <Card title="Import a survey" description="Replaces the active survey"><SurveyForm today={new Date().toISOString().slice(0, 10)} /></Card> : null}
    </div>
  );
}
