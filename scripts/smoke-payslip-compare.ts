/**
 * Payslip comparison on real payslips: an employee compares two released
 * months of their own, every line is accounted for, the totals match the
 * payslips' net pay, and someone with fewer than two payslips is told so.
 */
import { signInAs, check, section, report } from "./_test-bootstrap";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  (globalThis as { React?: unknown }).React = await import("react");
  const page = await import("../apps/web/src/app/(app)/finances/pay/compare/page");
  const { comparePayslips } = await import("@keka/services");
  const arjunU = await prisma.user.findFirstOrThrow({ where: { email: "arjun.nair@acme.test" } });
  const arjun = await prisma.employee.findFirstOrThrow({ where: { userId: arjunU.id } });
  const slips = await prisma.payslip.findMany({ where: { employeeId: arjun.id, status: "RELEASED", isSegregated: false, run: { status: "FINALIZED" } }, orderBy: [{ year: "asc" }, { month: "asc" }] });
  console.log("\nPayslip comparison\n" + "=".repeat(72));
  section("On real payslips");
  check("The employee has at least two released payslips to compare", slips.length >= 2, String(slips.length));
  if (slips.length >= 2) {
    const [a, b] = [slips[0], slips[slips.length - 1]];
    const lines = async (runId: string) => (await prisma.payrollRunEmployee.findUniqueOrThrow({ where: { runId_employeeId: { runId, employeeId: arjun.id } }, select: { lines: { where: { showOnPayslip: true }, select: { code: true, name: true, type: true, amount: true } } } })).lines.map((l) => ({ ...l, amount: Number(l.amount) }));
    const [la, lb] = await Promise.all([lines(a.runId), lines(b.runId)]);
    const c = comparePayslips(la, lb);
    check("Every line of both payslips is in the comparison", new Set([...la, ...lb].map((l) => l.code)).size === c.rows.length);
    check("Take-home matches each payslip's net pay", Math.abs(c.totals.net[0] - Number(a.netPay)) < 1 && Math.abs(c.totals.net[1] - Number(b.netPay)) < 1, `${c.totals.net} vs ${a.netPay}, ${b.netPay}`);
    check("The change is explained in words", c.notes.length >= 1 && /take-home/.test(c.notes[0]), c.notes.join(" | "));
    await signInAs("arjun.nair@acme.test");
    let ok = true; try { await page.default({ searchParams: Promise.resolve({ a: `${a.year}-${String(a.month).padStart(2, "0")}`, b: `${b.year}-${String(b.month).padStart(2, "0")}` }) }); } catch (e) { ok = false; console.log(e); }
    check("The comparison page opens", ok);
  }
  section("Without enough payslips");
  await signInAs("harish.prasad@acme.test"); // one released payslip
  const tree = await page.default({ searchParams: Promise.resolve({}) });
  const seen = new Set<unknown>();
  const mentions = (n: unknown, text: string): boolean => {
    if (n === null || n === undefined || seen.has(n)) return false;
    if (typeof n === "string") return n.includes(text);
    if (typeof n !== "object") return false;
    seen.add(n);
    if (Array.isArray(n)) return n.some((x) => mentions(x, text));
    const p = (n as { props?: Record<string, unknown> }).props;
    return p ? Object.values(p).some((x) => mentions(x, text)) : false;
  };
  check("Someone with fewer than two payslips is told what is needed", mentions(tree, "Two released payslips are needed"));
  await prisma.$disconnect();
  report("payslip comparison");
}
main().catch((e) => { console.error(e); process.exit(1); });
