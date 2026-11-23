import { prisma } from "@keka/db";
import { turnoverProjection, currentCtcs } from "@keka/services";
import { Card, Stat } from "@/components/ui";

const inr = (v: number) => `₹${Math.round(v).toLocaleString("en-IN")}`;
const num = (v: unknown, lo: number, hi: number, dflt: number) => { const n = Number(Array.isArray(v) ? v[0] : v); return Number.isFinite(n) && n >= lo && n <= hi ? n : dflt; };

/**
 * The cost of turnover and what retention raises would save (ADP's turnover
 * storyboard), from the latest attrition risk scores and current CTCs.
 * Assumptions are on the page and can be changed.
 */
export async function TurnoverCost({ tenantId, sp }: { tenantId: string; sp: Record<string, string | string[] | undefined> }) {
  const latest = await prisma.attritionRiskScore.findFirst({ where: { tenantId }, orderBy: { asOf: "desc" }, select: { asOf: true } });
  if (!latest) return null;
  const scores = await prisma.attritionRiskScore.findMany({ where: { tenantId, asOf: latest.asOf, employee: { status: { in: ["CONFIRMED", "PROBATION", "NOTICE_PERIOD"] } } }, select: { employeeId: true, score: true, band: true } });
  const ctcs = await currentCtcs(tenantId, scores.map((s) => s.employeeId));
  const rows = scores.filter((s) => ctcs.get(s.employeeId)).map((s) => ({ employeeId: s.employeeId, score: s.score, band: s.band, ctc: ctcs.get(s.employeeId)! }));
  const o = { replacementPct: num(sp.repl, 10, 300, 50), raisePct: num(sp.raise, 1, 50, 10), riskCutPct: num(sp.cut, 5, 90, 30) };
  const t = turnoverProjection(rows, o);
  const keep = Object.entries(sp).filter(([k, v]) => !["repl", "raise", "cut"].includes(k) && typeof v === "string") as Array<[string, string]>;
  return (
    <Card title="Cost of turnover" description={`From the risk scores of ${t.people} people (as of ${latest.asOf.toISOString().slice(0, 10)}). A score is read as the chance of leaving within a year.`}>
      <div className="grid grid-4">
        <Stat label="Expected leavers (12 months)" value={t.expectedLeavers} />
        <Stat label="Expected cost of replacing them" value={inr(t.expectedCost)} meta={`At ${o.replacementPct}% of annual CTC each`} />
        <Stat label="High-risk people" value={t.byBand.HIGH.people} meta={`${inr(t.byBand.HIGH.expectedCost)} of the cost`} />
        <Stat label={`A ${o.raisePct}% retention raise for them`} value={t.whatIf.net >= 0 ? `Saves ${inr(t.whatIf.net)}` : `Costs ${inr(-t.whatIf.net)} more`} meta={`Raises ${inr(t.whatIf.raiseCost)} vs turnover avoided ${inr(t.whatIf.avoidedCost)}${t.whatIf.roi !== null ? ` (${t.whatIf.roi}×)` : ""}`} tone={t.whatIf.net < 0 ? "neg" : undefined} />
      </div>
      <form className="row gap-2 wrap" style={{ marginTop: 12 }}>
        {keep.map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
        <label className="text-sm row gap-1">Replacement cost <input name="repl" type="number" className="input" defaultValue={o.replacementPct} min={10} max={300} style={{ width: 80 }} />% of CTC</label>
        <label className="text-sm row gap-1">Retention raise <input name="raise" type="number" className="input" defaultValue={o.raisePct} min={1} max={50} style={{ width: 70 }} />%</label>
        <label className="text-sm row gap-1">Cuts their risk by <input name="cut" type="number" className="input" defaultValue={o.riskCutPct} min={5} max={90} style={{ width: 70 }} />%</label>
        <button className="btn sm" type="submit">Recalculate</button>
      </form>
    </Card>
  );
}
