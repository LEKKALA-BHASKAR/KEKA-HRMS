import { prisma } from "@keka/db";
import { monthlyWages } from "./time-requests";
import {
  forecastDemand, requiredHeadcount, shiftTarget, autoSchedule, proratedBudget,
  type ForecastPoint, type Need, type PlanPerson, type PlanShift, type Unfilled,
} from "./labour-plan-math";

/**
 * Labour planning on the database: demand drivers and their daily volumes,
 * monthly labour budgets, the forecast of each shift's headcount, and the
 * auto-scheduler's draft roster, which a manager applies (never overwriting
 * a rostered day or someone on approved leave) or discards. Fenced by
 * tenantId; audited under ATTENDANCE.
 */

type R<T = object> = ({ ok: true } & T) | { ok: false; message: string };
const fail = (message: string): { ok: false; message: string } => ({ ok: false, message });
const DAY = 86_400_000;
const isoD = (d: Date) => d.toISOString().slice(0, 10);
const at = (iso: string) => new Date(`${iso}T00:00:00Z`);
const audit = (tenantId: string, actorId: string, action: "CREATE" | "UPDATE" | "DELETE", entityType: string, entityId: string | null, summary: string) =>
  prisma.auditLog.create({ data: { tenantId, module: "ATTENDANCE", action, entityType, entityId, summary, actorId } });

// ---- Drivers, volumes, budgets ----------------------------------------------------------

export async function saveDemandDriver(tenantId: string, input: { id?: string | null; name: string; unit: string; shiftId: string; departmentId: string | null; unitsPerStaffHour: number; isActive?: boolean }, actorId: string): Promise<R<{ id: string }>> {
  const name = input.name.trim();
  if (!name || !input.unit.trim()) return fail("Give the driver a name and a unit.");
  if (!(input.unitsPerStaffHour > 0)) return fail("Units per person-hour must be more than zero.");
  if (!(await prisma.shift.findFirst({ where: { id: input.shiftId, tenantId }, select: { id: true } }))) return fail("Choose a shift.");
  if (input.departmentId && !(await prisma.department.findFirst({ where: { id: input.departmentId, tenantId }, select: { id: true } }))) return fail("Choose a department.");
  const clash = await prisma.demandDriver.findFirst({ where: { tenantId, name, NOT: input.id ? { id: input.id } : undefined }, select: { id: true } });
  if (clash) return fail("A driver with that name exists.");
  const data = { name, unit: input.unit.trim(), shiftId: input.shiftId, departmentId: input.departmentId, unitsPerStaffHour: input.unitsPerStaffHour, isActive: input.isActive ?? true };
  if (input.id) {
    const d = await prisma.demandDriver.findFirst({ where: { id: input.id, tenantId } });
    if (!d) return fail("That driver was not found.");
    await prisma.demandDriver.update({ where: { id: d.id }, data });
    await audit(tenantId, actorId, "UPDATE", "DemandDriver", d.id, `Updated demand driver ${name}`);
    return { ok: true, id: d.id };
  }
  const d = await prisma.demandDriver.create({ data: { tenantId, ...data } });
  await audit(tenantId, actorId, "CREATE", "DemandDriver", d.id, `Added demand driver ${name} (${input.unitsPerStaffHour} ${data.unit}/person-hour)`);
  return { ok: true, id: d.id };
}

/** Pasted or CSV lines "2026-10-01, 420" (DD-MM-YYYY and DD/MM/YYYY too); later lines win. */
export function parseVolumeLines(text: string): { rows: Array<{ date: string; volume: number }>; errors: string[] } {
  const rows = new Map<string, number>(); const errors: string[] = [];
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (!line || /^date\b/i.test(line)) return;
    const m = line.match(/^(\d{4})-(\d{2})-(\d{2})[\s,;\t]+([\d,]+(?:\.\d+)?)$/) ?? null;
    const d = line.match(/^(\d{2})[-/](\d{2})[-/](\d{4})[\s,;\t]+([\d,]+(?:\.\d+)?)$/);
    const [y, mo, da, v] = m ? [m[1], m[2], m[3], m[4]] : d ? [d[3], d[2], d[1], d[4]] : [];
    const date = y ? `${y}-${mo}-${da}` : "";
    const volume = v ? Number(v.replace(/,/g, "")) : NaN;
    if (!date || Number.isNaN(Date.parse(`${date}T00:00:00Z`)) || isoD(at(date)) !== date || !Number.isFinite(volume)) { errors.push(`Line ${i + 1}: "${line.slice(0, 40)}"`); return; }
    rows.set(date, volume);
  });
  return { rows: [...rows.entries()].sort().map(([date, volume]) => ({ date, volume })), errors };
}

export async function importVolumes(tenantId: string, driverId: string, text: string, actorId: string): Promise<R<{ saved: number; errors: string[] }>> {
  const d = await prisma.demandDriver.findFirst({ where: { id: driverId, tenantId } });
  if (!d) return fail("That driver was not found.");
  const { rows, errors } = parseVolumeLines(text);
  if (!rows.length) return fail(errors.length ? `Nothing could be read. ${errors.slice(0, 3).join("; ")}` : "Paste one line per day: date, volume.");
  if (rows.length > 1000) return fail("Import at most 1,000 days at a time.");
  await prisma.$transaction(rows.map((r) => prisma.demandVolume.upsert({ where: { driverId_date: { driverId: d.id, date: at(r.date) } }, create: { driverId: d.id, date: at(r.date), volume: r.volume }, update: { volume: r.volume } })));
  await audit(tenantId, actorId, "UPDATE", "DemandDriver", d.id, `Imported ${rows.length} days of ${d.name} volumes`);
  return { ok: true, saved: rows.length, errors };
}

export async function saveLabourBudget(tenantId: string, input: { departmentId: string | null; year: number; month: number; amount: number }, actorId: string): Promise<R> {
  if (!(input.month >= 1 && input.month <= 12) || !(input.year >= 2000 && input.year <= 2100)) return fail("Choose a month.");
  if (!(input.amount >= 0)) return fail("The budget cannot be negative.");
  if (input.departmentId && !(await prisma.department.findFirst({ where: { id: input.departmentId, tenantId }, select: { id: true } }))) return fail("Choose a department.");
  const existing = await prisma.labourBudget.findFirst({ where: { tenantId, departmentId: input.departmentId, year: input.year, month: input.month } });
  if (existing) await prisma.labourBudget.update({ where: { id: existing.id }, data: { amount: input.amount, updatedById: actorId } });
  else await prisma.labourBudget.create({ data: { tenantId, departmentId: input.departmentId, year: input.year, month: input.month, amount: input.amount, updatedById: actorId } });
  await audit(tenantId, actorId, existing ? "UPDATE" : "CREATE", "LabourBudget", existing?.id ?? null, `Labour budget ${input.year}-${String(input.month).padStart(2, "0")}: ₹${input.amount.toLocaleString("en-IN")}`);
  return { ok: true };
}

// ---- Forecast -----------------------------------------------------------------------------

const shiftHours = (s: { startTime: string; endTime: string; breakMinutes: number; isFlexible: boolean; requiredHours: unknown; crossesMidnight: boolean }) => {
  if (s.isFlexible && s.requiredHours !== null) return Number(s.requiredHours);
  const m = (x: string) => { const [h, mm] = x.split(":").map(Number); return (h || 0) * 60 + (mm || 0); };
  let span = m(s.endTime) - m(s.startTime);
  if (s.crossesMidnight || span <= 0) span += 1440;
  return Math.max(0, (span - s.breakMinutes) / 60);
};

export interface ShiftNeedRow { date: string; shiftId: string; min: number; max: number | null; forecast: number; target: number; drivers: Array<{ name: string; volume: number; low: number; high: number }> }

/** Each shift-day's headcount for a department: the forecast from its drivers, within the staffing rules. */
export async function labourNeeds(tenantId: string, input: { departmentId: string | null; from: string; days: number }): Promise<{ needs: ShiftNeedRow[]; forecasts: Array<{ driver: { id: string; name: string; unit: string; shiftId: string; rate: number }; points: ForecastPoint[]; history: number }> }> {
  const dates = Array.from({ length: input.days }, (_, i) => isoD(new Date(at(input.from).getTime() + i * DAY)));
  const [shifts, rules, drivers] = await Promise.all([
    prisma.shift.findMany({ where: { tenantId, isActive: true } }),
    prisma.staffingRule.findMany({ where: { tenantId, isActive: true, OR: [{ departmentId: null }, ...(input.departmentId ? [{ departmentId: input.departmentId }] : [])] } }),
    prisma.demandDriver.findMany({ where: { tenantId, isActive: true, OR: [{ departmentId: null }, ...(input.departmentId ? [{ departmentId: input.departmentId }] : [])] }, include: { volumes: { where: { date: { gte: new Date(at(input.from).getTime() - 120 * DAY), lt: at(input.from) } }, orderBy: { date: "asc" } } } }),
  ]);
  const forecasts = drivers.map((d) => ({
    driver: { id: d.id, name: d.name, unit: d.unit, shiftId: d.shiftId, rate: Number(d.unitsPerStaffHour) },
    points: forecastDemand(d.volumes.map((v) => ({ date: isoD(v.date), volume: Number(v.volume) })), dates),
    history: d.volumes.length,
  }));
  const needs: ShiftNeedRow[] = [];
  for (const s of shifts) {
    const hours = shiftHours(s);
    const mine = forecasts.filter((f) => f.driver.shiftId === s.id);
    for (const [i, date] of dates.entries()) {
      const wd = at(date).getUTCDay();
      const applies = rules.filter((r) => (!r.shiftId || r.shiftId === s.id) && (!r.weekdays.length || r.weekdays.includes(wd)));
      const min = applies.length ? Math.max(...applies.map((r) => r.minStaff)) : 0;
      const maxes = applies.map((r) => r.maxStaff).filter((x): x is number => x !== null);
      const max = maxes.length ? Math.min(...maxes) : null;
      const forecast = mine.reduce((a, f) => a + requiredHeadcount(f.points[i]!.volume, f.driver.rate, hours), 0);
      if (!min && !forecast) continue;
      needs.push({ date, shiftId: s.id, min, max, forecast, target: shiftTarget(forecast, min, max), drivers: mine.map((f) => ({ name: f.driver.name, volume: f.points[i]!.volume, low: f.points[i]!.low, high: f.points[i]!.high })) });
    }
  }
  return { needs, forecasts };
}

// ---- Auto-schedule --------------------------------------------------------------------------

/** Build a draft roster for the department (or the given people) and save it for review. */
export async function proposeAutoSchedule(tenantId: string, input: { departmentId: string | null; employeeIds?: string[]; from: string; days: number }, actorId: string): Promise<R<{ id: string; assigned: number; unfilled: number; coveragePct: number; overBudget: boolean }>> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.from)) return fail("Choose a start date.");
  if (!(input.days >= 1 && input.days <= 31)) return fail("Plan 1 to 31 days at a time.");
  const from = at(input.from), to = new Date(from.getTime() + (input.days - 1) * DAY);
  const { needs } = await labourNeeds(tenantId, input);
  if (!needs.length) return fail("Nothing to schedule: add staffing rules (minimums) or demand drivers with volumes for these days.");
  const emps = await prisma.employee.findMany({
    where: { tenantId, status: { notIn: ["EXITED", "PREBOARDING", "INACTIVE"] }, ...(input.departmentId ? { departmentId: input.departmentId } : {}), ...(input.employeeIds ? { id: { in: input.employeeIds } } : {}) },
    select: { id: true }, take: 300, orderBy: { employeeNumber: "asc" },
  });
  if (!emps.length) return fail("No one in this department to roster.");
  const ids = emps.map((e) => e.id);
  const [existing, leaves, prefs] = await Promise.all([
    prisma.shiftAssignment.findMany({ where: { employeeId: { in: ids }, date: { gte: new Date(from.getTime() - DAY), lte: new Date(to.getTime() + DAY) } } }),
    prisma.leaveRequest.findMany({ where: { employeeId: { in: ids }, status: "APPROVED", fromDate: { lte: to }, toDate: { gte: from } }, select: { employeeId: true, fromDate: true, toDate: true } }),
    prisma.shiftPreference.findMany({ where: { tenantId, employeeId: { in: ids } } }),
  ]);
  // Shifts already rostered count too (weekly hours, rest), even ones the plan does not fill.
  const shifts = await prisma.shift.findMany({ where: { tenantId, id: { in: [...new Set([...needs.map((n) => n.shiftId), ...existing.map((a) => a.shiftId)])] } } });
  const people: PlanPerson[] = [];
  for (const id of ids) {
    const w = await monthlyWages(id, from);
    const unavailable = new Set<string>();
    for (const l of leaves.filter((x) => x.employeeId === id)) for (let d = Math.max(l.fromDate.getTime(), from.getTime()); d <= Math.min(l.toDate.getTime(), to.getTime()); d += DAY) unavailable.add(isoD(new Date(d)));
    const locked = new Map<string, string>();
    for (const a of existing.filter((x) => x.employeeId === id)) {
      if (a.weeklyOffCode === "WO") unavailable.add(isoD(a.date)); else locked.set(isoD(a.date), a.shiftId);
    }
    const p = prefs.find((x) => x.employeeId === id);
    people.push({ id, hourlyCost: w ? Math.round((w.basic * 12 / 2920) * 100) / 100 : 0, unavailable, locked, preferred: p?.preferredShiftIds ?? [], avoidWeekdays: p?.avoidWeekdays ?? [], maxNightsPerWeek: p?.maxNightsPerWeek ?? null });
  }
  const planShifts: PlanShift[] = shifts.map((s) => ({ id: s.id, start: s.startTime, end: s.endTime, hours: shiftHours(s), crossesMidnight: s.crossesMidnight }));
  // Locked days just outside the window only matter for rest; their cost is not this window's.
  const inWindow = (d: string) => d >= input.from && d <= isoD(to);
  const budgets = await prisma.labourBudget.findMany({ where: { tenantId, departmentId: input.departmentId, OR: [{ year: from.getUTCFullYear(), month: from.getUTCMonth() + 1 }, { year: to.getUTCFullYear(), month: to.getUTCMonth() + 1 }] } });
  const budget = proratedBudget(budgets.map((b) => ({ year: b.year, month: b.month, amount: Number(b.amount) })), input.from, input.days);
  const outside = people.reduce((a, p) => a + [...p.locked.entries()].filter(([d]) => !inWindow(d)).reduce((x, [, sid]) => x + p.hourlyCost * (planShifts.find((s) => s.id === sid)?.hours ?? 0), 0), 0);
  const plan = autoSchedule({ shifts: planShifts, people, needs: needs.map((n): Need => ({ date: n.date, shiftId: n.shiftId, min: n.min, target: n.target })), budget: budget === null ? null : budget + outside });
  const cost = plan.cost - outside, lockedCost = plan.lockedCost - outside;
  const run = await prisma.autoScheduleRun.create({ data: {
    tenantId, departmentId: input.departmentId, fromDate: from, days: input.days, proposal: plan.assignments as never, unfilled: plan.unfilled as never,
    needs: needs.map((n) => ({ date: n.date, shiftId: n.shiftId, min: n.min, target: n.target, forecast: n.forecast })) as never,
    cost: Math.round(cost * 100) / 100, lockedCost: Math.round(lockedCost * 100) / 100, budget, overBudget: budget !== null && cost > budget + 0.005, coveragePct: plan.coveragePct, createdById: actorId,
  } });
  await audit(tenantId, actorId, "CREATE", "AutoScheduleRun", run.id, `Auto-schedule drafted for ${input.from} (+${input.days} days): ${plan.assignments.length} shifts, ${plan.coveragePct}% coverage`);
  return { ok: true, id: run.id, assigned: plan.assignments.length, unfilled: plan.unfilled.length, coveragePct: plan.coveragePct, overBudget: run.overBudget };
}

/** Write the draft's shifts to the roster, skipping any day rostered or on leave since it was drafted. */
export async function applyAutoSchedule(tenantId: string, runId: string, actorId: string): Promise<R<{ applied: number; skipped: number }>> {
  const run = await prisma.autoScheduleRun.findFirst({ where: { id: runId, tenantId } });
  if (!run) return fail("That draft was not found.");
  if (run.status !== "DRAFT") return fail(`This draft was already ${run.status.toLowerCase()}.`);
  const rows = (run.proposal as Array<{ employeeId: string; date: string; shiftId: string }>) ?? [];
  const ids = [...new Set(rows.map((r) => r.employeeId))];
  const end = new Date(run.fromDate.getTime() + (run.days - 1) * DAY);
  const [taken, leaves, valid] = await Promise.all([
    prisma.shiftAssignment.findMany({ where: { employeeId: { in: ids }, date: { gte: run.fromDate, lte: end } }, select: { employeeId: true, date: true } }),
    prisma.leaveRequest.findMany({ where: { employeeId: { in: ids }, status: "APPROVED", fromDate: { lte: end }, toDate: { gte: run.fromDate } }, select: { employeeId: true, fromDate: true, toDate: true } }),
    prisma.employee.findMany({ where: { tenantId, id: { in: ids }, status: { notIn: ["EXITED", "INACTIVE"] } }, select: { id: true } }),
  ]);
  const busy = new Set(taken.map((t) => `${t.employeeId}|${isoD(t.date)}`));
  const ok = new Set(valid.map((v) => v.id));
  const fresh = rows.filter((r) => ok.has(r.employeeId) && !busy.has(`${r.employeeId}|${r.date}`) && !leaves.some((l) => l.employeeId === r.employeeId && l.fromDate <= at(r.date) && l.toDate >= at(r.date)));
  const claimed = await prisma.autoScheduleRun.updateMany({ where: { id: run.id, status: "DRAFT" }, data: { status: "APPLIED", appliedAt: new Date(), appliedById: actorId, appliedCount: fresh.length, skippedCount: rows.length - fresh.length } });
  if (!claimed.count) return fail("This draft was already applied.");
  await prisma.shiftAssignment.createMany({ data: fresh.map((r) => ({ employeeId: r.employeeId, shiftId: r.shiftId, date: at(r.date) })), skipDuplicates: true });
  await audit(tenantId, actorId, "UPDATE", "AutoScheduleRun", run.id, `Applied auto-schedule: ${fresh.length} shifts rostered, ${rows.length - fresh.length} skipped`);
  return { ok: true, applied: fresh.length, skipped: rows.length - fresh.length };
}

export async function discardAutoSchedule(tenantId: string, runId: string, actorId: string): Promise<R> {
  const r = await prisma.autoScheduleRun.updateMany({ where: { id: runId, tenantId, status: "DRAFT" }, data: { status: "DISCARDED" } });
  if (!r.count) return fail("Only a draft can be discarded.");
  await audit(tenantId, actorId, "UPDATE", "AutoScheduleRun", runId, "Discarded an auto-schedule draft");
  return { ok: true };
}

export type { Unfilled as AutoScheduleGap };
