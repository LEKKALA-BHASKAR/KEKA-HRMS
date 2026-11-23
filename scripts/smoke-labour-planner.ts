/**
 * Labour planner (ADP Workforce Manager): volumes forecast a shift's
 * headcount within the staffing rules; the auto-schedule drafts a roster
 * (nothing rostered until applied) that respects weekly offs, the labour
 * budget and labour law; applying never overwrites a rostered day and works
 * once. Runs on its own shift, driver, rule and budget in March 2027 and
 * removes everything it adds.
 */
import { signInAs, formData as fd, check, section, report } from "./_test-bootstrap";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const TAG = "Smoke LP";
const DAY = 86_400_000;
const FROM = "2027-03-01"; // a Monday
const at = (iso: string) => new Date(`${iso}T00:00:00Z`);
const iso = (d: Date) => d.toISOString().slice(0, 10);

async function denied(fn: () => Promise<unknown>) {
  try { await fn(); return false; } catch (e) { return /HTTP_ERROR_FALLBACK;40[34]/.test((e as { digest?: string }).digest ?? ""); }
}
function mentions(tree: unknown, text: string): boolean {
  const seen = new Set<unknown>();
  const walk = (n: unknown): boolean => {
    if (n === null || n === undefined || seen.has(n)) return false;
    if (typeof n === "string" || typeof n === "number") return String(n).includes(text);
    if (typeof n !== "object") return false;
    seen.add(n);
    if (Array.isArray(n)) return n.some(walk);
    const o = n as { props?: unknown };
    return o.props !== undefined ? walk(o.props) : Object.values(n as Record<string, unknown>).some(walk);
  };
  return walk(tree);
}

async function main() {
  (globalThis as { React?: unknown }).React = await import("react");
  const svc = await import("@keka/services");
  const act = await import("../apps/web/src/app/actions/labour-plan");
  const page = (await import("../apps/web/src/app/(app)/attendance/roster/planner/page")).default;
  const t = (await prisma.tenant.findUniqueOrThrow({ where: { subdomain: "acme" } })).id;
  const dept = await prisma.department.findFirstOrThrow({ where: { tenantId: t, name: "Platform Engineering" } });
  const team = await prisma.employee.findMany({ where: { tenantId: t, departmentId: dept.id, status: { notIn: ["EXITED", "PREBOARDING", "INACTIVE"] } }, select: { id: true }, orderBy: { employeeNumber: "asc" } });
  const since = new Date();
  const runIds: string[] = [];
  // Leftovers from an interrupted run.
  await prisma.shift.deleteMany({ where: { tenantId: t, code: "SMKLP" } });
  await prisma.demandDriver.deleteMany({ where: { tenantId: t, name: { startsWith: TAG } } });
  await prisma.staffingRule.deleteMany({ where: { tenantId: t, name: { startsWith: TAG } } });
  const budgetsBefore = await prisma.labourBudget.findMany({ where: { tenantId: t, departmentId: dept.id, year: 2027, month: { in: [2, 3] } } });
  const shift = await prisma.shift.create({ data: { tenantId: t, name: `${TAG} Day`, code: "SMKLP", startTime: "08:00", endTime: "17:00", breakMinutes: 60 } });

  console.log("\nLabour planner\n" + "=".repeat(72));
  try {
    section("Drivers, volumes and budgets");
    await signInAs("meera.krishnan@acme.test");
    check("An employee cannot add drivers", (await act.saveDriverAction({}, fd({ name: `${TAG} Orders`, unit: "orders", shiftId: shift.id, unitsPerStaffHour: 10 }))).ok === false);
    check("An employee cannot open the planner", await denied(() => page({ searchParams: Promise.resolve({}) })));
    await signInAs("vikram.menon@acme.test");
    check("A zero productivity standard is refused", (await act.saveDriverAction({}, fd({ name: `${TAG} Orders`, unit: "orders", shiftId: shift.id, departmentId: dept.id, unitsPerStaffHour: 0 }))).ok === false);
    const added = await act.saveDriverAction({}, fd({ name: `${TAG} Orders`, unit: "orders", shiftId: shift.id, departmentId: dept.id, unitsPerStaffHour: 10 }));
    const driver = await prisma.demandDriver.findFirst({ where: { tenantId: t, name: `${TAG} Orders` } });
    check("A manager adds a demand driver", added.ok === true && !!driver);
    check("Driver names are unique", (await act.saveDriverAction({}, fd({ name: `${TAG} Orders`, unit: "orders", shiftId: shift.id, unitsPerStaffHour: 5 }))).ok === false);
    // Eight weeks before March 2027: weekdays need 3 people (240 ÷ 10 ÷ 8h), weekends 1.
    const lines = Array.from({ length: 56 }, (_, i) => { const d = new Date(at(FROM).getTime() - (56 - i) * DAY); return `${iso(d)}, ${[0, 6].includes(d.getUTCDay()) ? 60 : 240}`; });
    const imp = await act.importVolumesAction({}, fd({ driverId: driver!.id, lines: ["date,volume", ...lines, "garbage line", "31-02-2027, 5"].join("\n") }));
    check("Volumes import, with bad lines reported (not guessed)", imp.ok === true && /56 days saved/.test(imp.message ?? "") && /2 lines skipped/.test(imp.message ?? ""), imp.message);
    check("Re-importing a day replaces it", (await act.importVolumesAction({}, fd({ driverId: driver!.id, lines: lines[55]! }))).ok === true && (await prisma.demandVolume.count({ where: { driverId: driver!.id } })) === 56);
    await prisma.staffingRule.create({ data: { tenantId: t, name: `${TAG} minimum`, shiftId: shift.id, departmentId: dept.id, weekdays: [], minStaff: 2, maxStaff: 4 } });
    check("A budget for a month is saved (and updated, not duplicated)", (await act.saveBudgetAction({}, fd({ departmentId: dept.id, month: "2027-03", amount: 1 }))).ok === true && (await act.saveBudgetAction({}, fd({ departmentId: dept.id, month: "2027-03", amount: 9_999_999 }))).ok === true && (await prisma.labourBudget.count({ where: { tenantId: t, departmentId: dept.id, year: 2027, month: 3 } })) === 1);

    section("Forecast and headcount");
    const { needs } = await svc.labourNeeds(t, { departmentId: dept.id, from: FROM, days: 7 });
    const mine = needs.filter((n) => n.shiftId === shift.id);
    const mon = mine.find((n) => n.date === FROM)!, sun = mine.find((n) => n.date === "2027-03-07")!;
    check("The forecast follows the weekly shape (weekday 3, weekend 1)", mon.forecast === 3 && sun.forecast === 1, `${mon.forecast}/${sun.forecast}`);
    check("The rule's minimum lifts a quiet day; its maximum caps a busy one", sun.target === 2 && mon.target === 3);

    section("Auto-schedule (draft, then apply)");
    const off = team[0]!.id;
    await prisma.shiftAssignment.create({ data: { employeeId: off, shiftId: shift.id, date: at(FROM), weeklyOffCode: "WO" } });
    const prop = await act.proposeScheduleAction({}, fd({ departmentId: dept.id, from: FROM, days: 7 }));
    const runId = String(prop.data?.runId ?? "");
    if (runId) runIds.push(runId);
    const run = await prisma.autoScheduleRun.findUnique({ where: { id: runId } });
    const rows = (run?.proposal as Array<{ employeeId: string; date: string; shiftId: string }>) ?? [];
    check("A draft is made, with coverage and cost", prop.ok === true && run?.status === "DRAFT" && rows.length > 0 && run.coveragePct > 0, prop.message);
    check("Nothing is rostered until it is applied", (await prisma.shiftAssignment.count({ where: { shiftId: shift.id, weeklyOffCode: null } })) === 0);
    const onShift = (d: string) => rows.filter((r) => r.shiftId === shift.id && r.date === d).length;
    check("Each day is staffed to its need", onShift(FROM) === 3 && onShift("2027-03-07") === 2, `${onShift(FROM)}/${onShift("2027-03-07")}`);
    check("Someone with a weekly off that day is not scheduled", !rows.some((r) => r.employeeId === off && r.date === FROM));
    const perPerson = new Map<string, number>(); for (const r of rows) perPerson.set(r.employeeId, (perPerson.get(r.employeeId) ?? 0) + 1);
    check("Nobody works seven days in a row", [...perPerson.values()].every((n) => n <= 6));
    check("Only people in the department are scheduled", rows.every((r) => team.some((e) => e.id === r.employeeId)));
    check("A large budget is not exceeded", run!.overBudget === false);

    const view = await page({ searchParams: Promise.resolve({ dept: dept.id, from: FROM, days: "7" }) });
    check("The planner shows demand, the draft and its cost", mentions(view, "Demand and headcount") && mentions(view, `${TAG} Day`) && mentions(view, " new shift") && mentions(view, "Within budget"));

    // Someone is rostered by hand after the draft: applying leaves that day alone.
    const clash = rows.find((r) => r.shiftId === shift.id && r.employeeId !== off)!;
    await prisma.shiftAssignment.create({ data: { employeeId: clash.employeeId, shiftId: shift.id, date: at(clash.date) } });
    await signInAs("meera.krishnan@acme.test");
    check("An employee cannot apply a draft", (await act.applyScheduleAction({}, fd({ runId }))).ok === false);
    await signInAs("vikram.menon@acme.test");
    const applied = await act.applyScheduleAction({}, fd({ runId }));
    const written = await prisma.shiftAssignment.count({ where: { employeeId: { in: team.map((e) => e.id) }, date: { gte: at(FROM), lte: at("2027-03-07") }, weeklyOffCode: null } });
    check("Applying rosters the draft, skipping the day rostered since", applied.ok === true && /1 skipped/.test(applied.message ?? "") && written === rows.length, `${applied.message} | ${written}/${rows.length}`);
    check("A draft applies only once", (await act.applyScheduleAction({}, fd({ runId }))).ok === false);
    check("An applied draft cannot be discarded", (await act.discardScheduleAction({}, fd({ runId }))).ok === false);

    section("Budget");
    await act.saveBudgetAction({}, fd({ departmentId: dept.id, month: "2027-03", amount: 3100 }));
    const tight = await act.proposeScheduleAction({}, fd({ departmentId: dept.id, from: "2027-03-08", days: 7 }));
    const tr = await prisma.autoScheduleRun.findUnique({ where: { id: String(tight.data?.runId ?? "") } });
    if (tr) runIds.push(tr.id);
    const gaps = (tr?.unfilled as Array<{ reason: string; belowMinimum: boolean }>) ?? [];
    const trRows = (tr?.proposal as Array<{ shiftId: string; date: string }>) ?? [];
    const minsMet = ["2027-03-08", "2027-03-09", "2027-03-10", "2027-03-11", "2027-03-12", "2027-03-13", "2027-03-14"].every((d) => trRows.filter((r) => r.shiftId === shift.id && r.date === d).length >= 2);
    check("A tight budget still covers every minimum, flagged over budget", !!tr && minsMet && tr.overBudget === true, tight.message);
    check("…and the forecast top-up stops, with 'budget' as the reason", gaps.some((g) => g.reason === "BUDGET" && !g.belowMinimum));
    check("A draft can be discarded", (await act.discardScheduleAction({}, fd({ runId: tr!.id }))).ok === true && (await prisma.autoScheduleRun.findUniqueOrThrow({ where: { id: tr!.id } })).status === "DISCARDED");
    check("Planning more than 31 days is refused", (await act.proposeScheduleAction({}, fd({ departmentId: dept.id, from: FROM, days: 60 }))).ok === false);
  } finally {
    // Shifts the drafts added on other shifts (e.g. the demo night cover).
    for (const id of runIds) {
      const r = await prisma.autoScheduleRun.findUnique({ where: { id } });
      for (const row of ((r?.proposal as Array<{ employeeId: string; date: string; shiftId: string }>) ?? [])) await prisma.shiftAssignment.deleteMany({ where: { employeeId: row.employeeId, date: at(row.date), shiftId: row.shiftId } });
    }
    await prisma.autoScheduleRun.deleteMany({ where: { tenantId: t, createdAt: { gte: since } } });
    await prisma.shift.deleteMany({ where: { tenantId: t, code: "SMKLP" } });
    await prisma.demandDriver.deleteMany({ where: { tenantId: t, name: { startsWith: TAG } } });
    await prisma.staffingRule.deleteMany({ where: { tenantId: t, name: { startsWith: TAG } } });
    await prisma.labourBudget.deleteMany({ where: { tenantId: t, departmentId: dept.id, year: 2027, month: { in: [2, 3] }, id: { notIn: budgetsBefore.map((b) => b.id) } } });
    for (const b of budgetsBefore) await prisma.labourBudget.update({ where: { id: b.id }, data: { amount: b.amount } });
    await prisma.$disconnect();
  }
  report("labour planner");
}

main().catch((e) => { console.error(e); process.exit(1); });
