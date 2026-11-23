"use server";

import { prisma } from "@keka/db";
import { PERMISSIONS } from "@keka/rbac";
import { saveDemandDriver, importVolumes, saveLabourBudget, proposeAutoSchedule, applyAutoSchedule, discardAutoSchedule } from "@keka/services";
import { requireViewer, can, type Viewer } from "@/lib/context";
import { scopedEmployeeWhere } from "@/lib/scope";
import { z, parseForm, actionDone as done, zName, zNumber, zId, zOptionalId, zBool, type ActionState } from "@/lib/forms";

/**
 * Labour planner actions (Time › Roster › Labour planner). All need
 * SHIFT_MANAGE; drafts and their application only ever cover the people
 * the viewer may roster.
 */

const deny: ActionState = { ok: false, message: "You do not have access to do that." };
const PATHS = ["/attendance/roster/planner", "/attendance/roster"];
const values = (fd: FormData) => Object.fromEntries([...fd.entries()].map(([k, v]) => [k, String(v)]));

async function gate(): Promise<Viewer | null> {
  const viewer = await requireViewer();
  return can(viewer, PERMISSIONS.SHIFT_MANAGE) ? viewer : null;
}
async function scopedIds(viewer: Viewer, departmentId: string | null): Promise<string[]> {
  const rows = await prisma.employee.findMany({ where: { AND: [scopedEmployeeWhere(viewer, PERMISSIONS.SHIFT_MANAGE), departmentId ? { departmentId } : {}] }, select: { id: true }, take: 2000 });
  return rows.map((r) => r.id);
}

const driverSchema = z.object({ id: zOptionalId(), name: zName(80), unit: zName(40), shiftId: zId(), departmentId: zOptionalId(), unitsPerStaffHour: zNumber({ min: 0.01, max: 100000, required: true }), isActive: zBool() });

export async function saveDriverAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const viewer = await gate();
  if (!viewer) return deny;
  if (!fd.has("isActive")) fd.set("isActive", "on");
  const parsed = parseForm(driverSchema, fd);
  if (parsed.state) return parsed.state;
  const r = await saveDemandDriver(viewer.tenantId, { ...parsed.data, unitsPerStaffHour: parsed.data.unitsPerStaffHour!, departmentId: parsed.data.departmentId ?? null }, viewer.user.id);
  return r.ok ? done(PATHS, parsed.data.id ? "Driver saved." : "Driver added — now import its daily volumes.") : { ok: false, message: r.message, values: values(fd) };
}

export async function importVolumesAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const viewer = await gate();
  if (!viewer) return deny;
  const r = await importVolumes(viewer.tenantId, String(fd.get("driverId") ?? ""), String(fd.get("lines") ?? ""), viewer.user.id);
  if (!r.ok) return { ok: false, message: r.message, values: values(fd) };
  return done(PATHS, `${r.saved} day${r.saved === 1 ? "" : "s"} saved.${r.errors.length ? ` ${r.errors.length} line${r.errors.length === 1 ? "" : "s"} skipped: ${r.errors.slice(0, 3).join("; ")}` : ""}`);
}

const budgetSchema = z.object({ departmentId: zOptionalId(), month: z.string().regex(/^\d{4}-\d{2}$/, "Choose a month"), amount: zNumber({ min: 0, max: 1e12, required: true }) });

export async function saveBudgetAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const viewer = await gate();
  if (!viewer) return deny;
  const parsed = parseForm(budgetSchema, fd);
  if (parsed.state) return parsed.state;
  const [y, m] = parsed.data.month.split("-").map(Number);
  const r = await saveLabourBudget(viewer.tenantId, { departmentId: parsed.data.departmentId ?? null, year: y!, month: m!, amount: parsed.data.amount! }, viewer.user.id);
  return r.ok ? done(PATHS, "Budget saved.") : { ok: false, message: r.message, values: values(fd) };
}

export async function proposeScheduleAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const viewer = await gate();
  if (!viewer) return deny;
  const departmentId = String(fd.get("departmentId") ?? "") || null;
  if (departmentId && !(await prisma.department.findFirst({ where: { id: departmentId, tenantId: viewer.tenantId }, select: { id: true } }))) return { ok: false, message: "Choose a department." };
  const r = await proposeAutoSchedule(viewer.tenantId, { departmentId, employeeIds: await scopedIds(viewer, departmentId), from: String(fd.get("from") ?? ""), days: Number(fd.get("days") ?? 7) }, viewer.user.id);
  if (!r.ok) return { ok: false, message: r.message };
  return { ...done(PATHS, `Draft ready: ${r.assigned} shift${r.assigned === 1 ? "" : "s"}, ${r.coveragePct}% of the need covered${r.unfilled ? `, ${r.unfilled} gap${r.unfilled === 1 ? "" : "s"}` : ""}${r.overBudget ? " — over budget to meet minimums" : ""}. Review it, then apply.`), data: { runId: r.id } };
}

async function runInScope(viewer: Viewer, runId: string): Promise<boolean> {
  const run = await prisma.autoScheduleRun.findFirst({ where: { id: runId, tenantId: viewer.tenantId }, select: { proposal: true, departmentId: true } });
  if (!run) return false;
  const allowed = new Set(await scopedIds(viewer, run.departmentId));
  return ((run.proposal as Array<{ employeeId: string }>) ?? []).every((r) => allowed.has(r.employeeId));
}

export async function applyScheduleAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const viewer = await gate();
  if (!viewer) return deny;
  const id = String(fd.get("runId") ?? "");
  if (!(await runInScope(viewer, id))) return deny;
  const r = await applyAutoSchedule(viewer.tenantId, id, viewer.user.id);
  return r.ok ? done(PATHS, `${r.applied} shift${r.applied === 1 ? "" : "s"} added to the roster${r.skipped ? `; ${r.skipped} skipped (rostered or on leave since the draft)` : ""}. Publish the roster when ready.`) : { ok: false, message: r.message };
}

export async function discardScheduleAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const viewer = await gate();
  if (!viewer) return deny;
  const r = await discardAutoSchedule(viewer.tenantId, String(fd.get("runId") ?? ""), viewer.user.id);
  return r.ok ? done(PATHS, "Draft discarded.") : { ok: false, message: r.message };
}
