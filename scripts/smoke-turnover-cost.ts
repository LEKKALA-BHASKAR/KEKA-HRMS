/** Cost of turnover on live risk scores: figures add up, assumptions change the answer, the page opens for those who may see risk. */
import { signInAs, check, section, report } from "./_test-bootstrap";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
async function main() {
  (globalThis as { React?: unknown }).React = await import("react");
  const svc = await import("@keka/services");
  const page = await import("../apps/web/src/app/(app)/analytics/attrition/page");
  const t = (await prisma.tenant.findUniqueOrThrow({ where: { subdomain: "acme" } })).id;
  const latest = await prisma.attritionRiskScore.findFirst({ where: { tenantId: t }, orderBy: { asOf: "desc" } });
  console.log("\nCost of turnover\n" + "=".repeat(72));
  section("On live risk scores");
  check("Risk scores exist to project from", !!latest);
  const scores = await prisma.attritionRiskScore.findMany({ where: { tenantId: t, asOf: latest!.asOf } });
  const ctcs = await svc.currentCtcs(t, scores.map((s) => s.employeeId));
  const rows = scores.filter((s) => ctcs.get(s.employeeId)).map((s) => ({ employeeId: s.employeeId, score: s.score, band: s.band, ctc: ctcs.get(s.employeeId)! }));
  const p50 = svc.turnoverProjection(rows, { replacementPct: 50, raisePct: 10, riskCutPct: 30 });
  const p150 = svc.turnoverProjection(rows, { replacementPct: 150, raisePct: 10, riskCutPct: 30 });
  check("Band costs add up to the total", Math.abs(p50.byBand.LOW.expectedCost + p50.byBand.MEDIUM.expectedCost + p50.byBand.HIGH.expectedCost - p50.expectedCost) <= 2, `${p50.expectedCost}`);
  check("A higher replacement cost triples the expected cost", Math.abs(p150.expectedCost - 3 * p50.expectedCost) <= 3);
  check("The what-if covers exactly the high-risk people", p50.whatIf.people === rows.filter((r) => r.band === "HIGH").length);
  await signInAs("vikram.menon@acme.test");
  let ok = true; try { await page.default({ searchParams: Promise.resolve({ repl: "80", raise: "8", cut: "40" }) }); } catch (e) { ok = false; console.log(e); }
  check("The attrition page opens with the cost section", ok);
  await prisma.$disconnect();
  report("turnover cost");
}
main().catch((e) => { console.error(e); process.exit(1); });
