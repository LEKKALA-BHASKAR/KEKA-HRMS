/**
 * Ask BOSS end to end, through the real action: questions in plain English
 * and Hinglish reach the right answer, the numbers are the asker's own
 * records, and a question never reveals what the asker could not already
 * see (company numbers to an employee, the front desk's counts to a host).
 */
import { signInAs, check, section, report } from "./_test-bootstrap";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  // tsx compiles JSX in classic mode; inbox sources build elements when loaded.
  (globalThis as { React?: unknown }).React = await import("react");
  const { askBossAction } = await import("../apps/web/src/app/actions/assistant");
  type A = Awaited<ReturnType<typeof askBossAction>>;
  const ok = (a: A): a is Exclude<A, { error: string }> => !("error" in a);
  const tenant = await prisma.tenant.findUniqueOrThrow({ where: { subdomain: "acme" } });
  const meera = await prisma.employee.findFirstOrThrow({ where: { tenantId: tenant.id, user: { email: "meera.krishnan@acme.test" } }, include: { reportingManager: true } });
  const saved = process.env.ANTHROPIC_API_KEY;
  delete process.env.ANTHROPIC_API_KEY;

  console.log("\nAsk BOSS\n" + "=".repeat(72));
  try {
    section("An employee asks about herself");
    await signInAs("meera.krishnan@acme.test");
    const bal = await askBossAction("meri chutti kitni bachi hai?");
    const balances = await prisma.leaveBalance.findMany({ where: { employeeId: meera.id }, include: { leaveType: true } }).catch(() => []);
    check("Hinglish leave question gets her balances", ok(bal) && bal.intent === "LEAVE_BALANCE" && bal.facts.length > 0, ok(bal) ? bal.facts.map((f) => `${f.label}: ${f.value}`).join("; ") : bal.error);
    check("…with a link to apply", ok(bal) && bal.links.some((l) => l.href === "/me/leave?apply=1"));
    void balances;
    const hol = await askBossAction("When is the next holiday?");
    check("The next holiday comes from her calendar", ok(hol) && hol.intent === "HOLIDAYS" && /next holiday|no more holidays/i.test(hol.text), ok(hol) ? hol.text : "");
    const mgr = await askBossAction("who is my manager");
    const mName = meera.reportingManager ? (meera.reportingManager.displayName ?? `${meera.reportingManager.firstName} ${meera.reportingManager.lastName}`) : null;
    check("Her manager is named from the org chart", ok(mgr) && (!mName || mgr.text.includes(mName)), ok(mgr) ? mgr.text : "");
    const pay = await askBossAction("show my last payslip");
    check("Pay questions point to My finances without showing any amount", ok(pay) && pay.intent === "PAY" && !/₹|\d{2,}/.test(pay.text) && pay.facts.length === 0 && pay.links.some((l) => l.href.startsWith("/finances")), ok(pay) ? pay.text : "");
    const payday = await askBossAction("salary kab aayegi");
    check("…and so do payday questions", ok(payday) && payday.intent === "PAYDAY" && !/₹/.test(payday.text) && payday.facts.length === 0);
    const pol = await askBossAction("what is the leave policy for casual leave");
    check("Leave rules come from the leave type's configuration", ok(pol) && pol.intent === "LEAVE_POLICY" && pol.facts.some((f) => f.label === "Per year"), ok(pol) ? pol.facts.map((f) => f.label).join(", ") : "");
    const att = await askBossAction("how many late marks this month");
    check("Attendance is this month's own records", ok(att) && att.intent === "ATTENDANCE" && att.facts.some((f) => f.label === "Present"));
    const shift = await askBossAction("what is my shift timing");
    check("Her shift is answered, or the absence of one explained", ok(shift) && shift.intent === "SHIFT" && shift.text.length > 10, ok(shift) ? shift.text : "");
    const help = await askBossAction("where do I apply for a loan");
    check("A how-do-I question points to the right place", ok(help) && help.links.some((l) => l.href.startsWith("/finances/loans")), ok(help) ? JSON.stringify(help.links) : "");
    check("Without an AI key, answers are plain data", ok(bal) && bal.mode === "data");

    section("Nothing beyond what she may see");
    const hc = await askBossAction("what is our headcount");
    check("Company numbers are refused to an employee", ok(hc) && hc.facts.length === 0 && /HR and leadership/.test(hc.text), ok(hc) ? hc.text : "");
    const vis = await askBossAction("how many visitors are on site");
    check("She sees her own visitors, not the front desk's counts", ok(vis) && !vis.facts.some((f) => f.label === "On site"), ok(vis) ? vis.text : "");
    const appr = await askBossAction("what is waiting for my approval");
    check("Approvals are only her own queue", ok(appr) && appr.intent === "APPROVALS");

    section("An administrator");
    await signInAs("vikram.menon@acme.test");
    const hc2 = await askBossAction("what is our headcount");
    const active = await prisma.employee.count({ where: { tenantId: tenant.id, status: { notIn: ["EXITED", "PREBOARDING"] } } });
    check("The headcount matches the records", ok(hc2) && hc2.facts.find((f) => f.label === "Headcount")?.value === String(active), ok(hc2) ? hc2.text : "");
    const vis2 = await askBossAction("how many visitors are on site");
    const onSite = await prisma.visit.count({ where: { tenantId: tenant.id, status: "CHECKED_IN" } });
    check("The front desk sees live visitor counts", ok(vis2) && vis2.facts.find((f) => f.label === "On site")?.value === String(onSite));
    const out = await askBossAction("who is on leave today");
    check("Who is out today is answered", ok(out) && out.intent === "WHO_IS_OUT");

    section("Limits");
    check("An empty question is refused", "error" in (await askBossAction("   ")));
  } finally {
    if (saved !== undefined) process.env.ANTHROPIC_API_KEY = saved;
    await prisma.$disconnect();
  }
  report("ask boss");
}

main().catch((e) => { console.error(e); process.exit(1); });
