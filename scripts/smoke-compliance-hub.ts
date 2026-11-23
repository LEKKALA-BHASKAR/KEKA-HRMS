/**
 * The Compliance Hub on live data: laws that apply by headcount (with PF
 * and ESI registrations read from pay group filing details), HR confirming a
 * requirement by hand (and re-opening it), the statutory calendar ticking
 * items off from filings and TDS challans, a late final settlement against
 * the two-working-day deadline, alerts sent once per finding, and who may
 * see and change it. Everything created is removed at the end.
 */
import { signInAs, formData as fd, check, section, report } from "./_test-bootstrap";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function denied(fn: () => Promise<unknown>) {
  try { await fn(); return false; } catch (e) { return /HTTP_ERROR_FALLBACK;40[34]/.test((e as { digest?: string }).digest ?? ""); }
}

async function main() {
  (globalThis as { React?: unknown }).React = await import("react");
  const svc = await import("@keka/services");
  const act = await import("../apps/web/src/app/actions/compliance-hub");
  const page = await import("../apps/web/src/app/(app)/compliance-hub/page");
  const tenant = await prisma.tenant.findUniqueOrThrow({ where: { subdomain: "acme" } });
  const t = tenant.id;
  const since = new Date();
  const now = new Date("2026-11-12T06:00:00Z");

  // A recent leaver without a paid settlement, to test the deadline.
  const leaver = await prisma.employee.create({ data: { tenantId: t, employeeNumber: "SMOKE-HUB-1", firstName: "Hub", lastName: "Leaver", dateOfJoining: new Date("2024-01-01"), status: "EXITED" } });
  const exit = await prisma.exitRecord.create({ data: { employeeId: leaver.id, noticeDate: new Date("2026-10-01"), lastWorkingDay: new Date("2026-11-05"), status: "APPROVED" } as never });
  const challan = await prisma.tdsChallan.create({ data: { tenantId: t, year: 2026, month: 10, deductionDate: new Date("2026-10-31"), paymentDate: new Date("2026-11-06"), tdsAmount: 1, bsrCode: "0000000", challanNumber: "SMOKE1" } }).catch((e) => { console.log("  (TDS challan not created:", (e as Error).message.split("\n").slice(-2).join(" "), ")"); return null; });

  console.log("\nCompliance Hub\n" + "=".repeat(72));
  try {
    section("Laws that apply");
    const hub = await svc.complianceHub(t, now);
    const entities = await prisma.legalEntity.findMany({ where: { tenantId: t } });
    const big = entities.find((e) => hub.laws.some((l) => l.unitId === e.id && l.rule.key === "EPF" && l.status === "APPLIES"));
    check("EPF applies to a company with 20 or more people", !!big, hub.laws.filter((l) => l.rule.key === "EPF").map((l) => `${l.unit}:${l.headcount}`).join(", "));
    const epf = hub.laws.find((l) => l.rule.key === "EPF" && l.status === "APPLIES");
    check("…and PF registration on the pay group counts as in place", !!epf && epf.done && epf.how === "Registration on file", JSON.stringify(epf && { done: epf.done, how: epf.how }));
    const posh = hub.laws.find((l) => l.rule.key === "POSH_IC" && l.status === "APPLIES");
    check("A workplace with 10+ people needs an Internal Committee (HR confirms it)", !!posh && posh.rule.check === null);
    check("Every finding names its law", hub.laws.every((l) => l.rule.law.length > 10));

    section("Confirming by hand");
    await signInAs("meera.krishnan@acme.test");
    check("An employee cannot open the hub", await denied(() => page.default()));
    check("…or mark anything done", (await act.confirmComplianceAction({}, fd({ key: posh?.key ?? "x", note: "x" }))).ok === false);
    await signInAs("vikram.menon@acme.test");
    check("A note is required", (await act.confirmComplianceAction({}, fd({ key: posh!.key, note: "" }))).ok === false);
    check("HR marks the Internal Committee constituted", (await act.confirmComplianceAction({}, fd({ key: posh!.key, note: "IC constituted 1 Oct 2026, order IC/01" }))).ok === true);
    const after = await svc.complianceHub(t, now);
    const posh2 = after.laws.find((l) => l.key === posh!.key)!;
    check("…it shows as in place, with the note", posh2.done && posh2.severity === "ok" && /IC\/01/.test(posh2.how ?? ""));
    check("Re-opening puts it back", (await act.undoComplianceAction({}, fd({ key: posh!.key }))).ok === true && !(await svc.complianceHub(t, now)).laws.find((l) => l.key === posh!.key)!.done);

    section("Statutory calendar");
    const cal = after.calendar;
    const tds = cal.find((c) => c.key === "TDS-2026-10");
    check("October TDS (due 7 Nov) is ticked off by the challan on file", !!tds && (challan ? tds.done && tds.how === "TDS challan recorded" : true), JSON.stringify(tds && { done: tds.done, how: tds.how, sev: tds.severity }));
    const pf = cal.find((c) => c.key === "PF-2026-10");
    check("October PF is due on 15 Nov and shows as due soon on 12 Nov", !!pf && pf.due.toISOString().startsWith("2026-11-15") && (pf.done || pf.severity === "warning"), JSON.stringify(pf && { due: pf.due, sev: pf.severity }));
    const pt = cal.find((c) => c.key === "PT-KA-2026-10");
    check("Karnataka Professional Tax is on the calendar (people work there)", !!pt && pt.due.toISOString().startsWith("2026-11-20"));
    check("A deadline marked done by hand stays done", (await act.confirmComplianceAction({}, fd({ key: "DUE:PT-KA-2026-10", note: "Paid, challan KA/123" }))).ok === true && !!(await svc.complianceHub(t, now)).calendar.find((c) => c.key === "PT-KA-2026-10")?.done);

    section("Final settlement deadline");
    const s = after.settlements.find((x) => x.exitId === exit.id);
    check("A leaver on 5 Nov must be paid by 7 Nov; on 12 Nov it is overdue", !!s && s.due.toISOString().startsWith("2026-11-07") && s.severity === "danger", JSON.stringify(s));

    section("Alerts");
    const r1 = await svc.runComplianceAlerts(t, now);
    const r2 = await svc.runComplianceAlerts(t, now);
    check("Compliance managers are alerted once per finding", r1.sent > 0 && r2.sent === 0, JSON.stringify({ r1, r2 }));
    check("…including the overdue settlement", (await prisma.notification.count({ where: { tenantId: t, kind: "COMPLIANCE", title: { contains: "Hub Leaver" }, createdAt: { gte: since } } })) > 0);
    let opens = true;
    try { await page.default(); } catch { opens = false; }
    check("The hub page opens for HR", opens);
  } finally {
    await prisma.complianceHubConfirmation.deleteMany({ where: { tenantId: t, confirmedAt: { gte: since } } });
    await prisma.complianceHubNotice.deleteMany({ where: { tenantId: t, notifiedAt: { gte: since } } });
    await prisma.notification.deleteMany({ where: { tenantId: t, kind: "COMPLIANCE", createdAt: { gte: since } } });
    await prisma.emailOutbox.deleteMany({ where: { tenantId: t, createdAt: { gte: since }, OR: [{ subject: { startsWith: "Overdue" } }, { subject: { contains: "applies to" } }, { subject: { startsWith: "Due soon" } }] } });
    if (challan) await prisma.tdsChallan.delete({ where: { id: challan.id } });
    await prisma.exitRecord.delete({ where: { id: exit.id } }).catch(() => {});
    await prisma.employee.delete({ where: { id: leaver.id } });
    await prisma.$disconnect();
  }
  report("compliance hub");
}

main().catch((e) => { console.error(e); process.exit(1); });
