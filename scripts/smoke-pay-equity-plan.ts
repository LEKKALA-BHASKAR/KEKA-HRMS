/**
 * Closing pay gaps within a budget, on real salaries: the plan stays within
 * the budget, raises only the lower-paid group toward the other's median,
 * narrows the cohort's gap; "create draft revisions" makes DRAFT revisions
 * (nothing applied), never twice for the same person; only salary
 * reviewers can do it. Everything created is removed at the end.
 */
import { signInAs, formData as fd, check, section, report } from "./_test-bootstrap";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const NAME = "Smoke equity — everyone";

async function main() {
  (globalThis as { React?: unknown }).React = await import("react");
  const svc = await import("@keka/services");
  const act = await import("../apps/web/src/app/actions/compensation");
  const page = await import("../apps/web/src/app/(app)/payroll/compensation/equity/page");
  const t = (await prisma.tenant.findUniqueOrThrow({ where: { subdomain: "acme" } })).id;
  const since = new Date();
  await prisma.payEquityCohort.deleteMany({ where: { tenantId: t, name: NAME } });
  const cohort = await prisma.payEquityCohort.create({ data: { tenantId: t, name: NAME, thresholdPct: 5 } });
  console.log("\nPay equity within a budget\n" + "=".repeat(72));
  try {
    section("The plan");
    const full = await svc.payEquityPlan(t, 1_000_000_000);
    const mine = full.cohorts.find((c) => c.cohortId === cohort.id)!;
    check("The whole-company cohort has a gap to close", mine.gapBefore !== null && mine.gapBefore !== 0 && full.raises.some((r) => r.cohortId === cohort.id), String(mine.gapBefore));
    check("With a big budget the cohort's gap narrows", Math.abs(mine.gapAfter ?? 0) < Math.abs(mine.gapBefore ?? 0), `${mine.gapBefore} → ${mine.gapAfter}`);
    const small = await svc.payEquityPlan(t, 150_000);
    check("A small budget is never exceeded", small.used <= 150_000 && small.raises.reduce((a, r) => a + r.raise, 0) === small.used);
    check("Nobody is raised above the target median", full.raises.every((r) => r.to <= r.target && r.raise > 0));

    section("Draft revisions");
    await signInAs("meera.krishnan@acme.test");
    let blocked = false;
    try { const r = await act.equityRevisionsAction({}, fd({ budget: 150000, effectiveFrom: "2027-04-01" })); blocked = r.ok === false; } catch { blocked = true; }
    check("An employee cannot create them", blocked);
    await signInAs("vikram.menon@acme.test");
    const r1 = await act.equityRevisionsAction({}, fd({ budget: 150000, effectiveFrom: "2027-04-01" }));
    const drafts = await prisma.salaryRevision.findMany({ where: { status: "DRAFT", reason: "Pay equity adjustment", createdAt: { gte: since } } });
    check("Draft revisions are created for the people in the plan", r1.ok === true && drafts.length === new Set(small.raises.map((r) => r.employeeId)).size, `${r1.message} (${drafts.length})`);
    check("…as drafts only: current pay is unchanged", (await svc.currentCtcs(t, drafts.map((d) => d.employeeId))).size === drafts.length && drafts.every((d) => Number(d.annualCtc) > Number(d.previousCtc)));
    const r2 = await act.equityRevisionsAction({}, fd({ budget: 150000, effectiveFrom: "2027-04-01" }));
    check("Running it again does not duplicate anyone's revision", (await prisma.salaryRevision.count({ where: { status: "DRAFT", reason: "Pay equity adjustment", createdAt: { gte: since } } })) === drafts.length, r2.message);
    let opens = true;
    try { await page.default({ searchParams: Promise.resolve({ budget: "150000" }) }); } catch { opens = false; }
    check("The pay equity page shows the plan", opens);
  } finally {
    await prisma.salaryRevision.deleteMany({ where: { status: "DRAFT", reason: "Pay equity adjustment", createdAt: { gte: since } } });
    await prisma.payEquityCohort.delete({ where: { id: cohort.id } });
    await prisma.$disconnect();
  }
  report("pay equity plan");
}
main().catch((e) => { console.error(e); process.exit(1); });
