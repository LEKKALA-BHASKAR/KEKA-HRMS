import { prisma } from "@keka/db";
import { resolveTimePolicy, localDateKey } from "@keka/services";
import { loadDays, figures, fromKey, addDays } from "@/app/(app)/me/attendance/_lib";
import { dayKey, json, mobileEmployee } from "../../_lib";

/**
 * GET /api/mobile/v1/attendance/month?year=2026&month=11 — every day of a
 * month as the attendance page assembles it, plus the month's counts.
 */
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const { viewer, error } = await mobileEmployee(req);
  if (error) return error;
  const q = new URL(req.url).searchParams;
  const year = Number(q.get("year")), month = Number(q.get("month"));
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12 || year < 2000 || year > 2100) {
    return json({ error: "Give a year and a month (1-12)." }, 400);
  }
  const employeeId = viewer.employee.id, tenantId = viewer.tenantId;
  const now = new Date();
  const policy = await resolveTimePolicy(employeeId, now);
  const today = fromKey(localDateKey(now, policy.tzOffset));
  const from = new Date(Date.UTC(year, month - 1, 1));
  const to = new Date(Date.UTC(year, month, 0));
  if (from.getTime() > addDays(today, 62).getTime()) return json({ error: "That month is too far ahead." }, 400);

  const shiftRow = policy.defaultShiftId ? await prisma.shift.findFirst({ where: { id: policy.defaultShiftId, tenantId }, select: { name: true } }) : null;
  const yesterday = addDays(today, -1);
  const [days, records] = await Promise.all([
    loadDays({ employeeId, tenantId, policy, defaultShiftName: shiftRow?.name ?? "General", from, to, today, now }),
    prisma.attendanceRecord.findMany({
      where: { tenantId, employeeId, date: { gte: from, lte: to.getTime() < yesterday.getTime() ? to : yesterday } },
      select: { date: true, status: true, firstIn: true, effectiveHours: true, remark: true },
    }),
  ]);

  const out = [...days.values()].sort((a, b) => a.key.localeCompare(b.key)).map((d) => {
    const ins = d.punches.filter((p) => p.dir === 0), outs = d.punches.filter((p) => p.dir === 1);
    return {
      date: d.key,
      kind: d.kind,
      status: d.status,
      holidayName: d.holidayName,
      leaveName: d.leaveName,
      firstIn: ins.length ? ins[0].m : null,
      lastOut: d.open ? null : outs.length ? outs[outs.length - 1].m : null,
      effectiveMinutes: Math.round(d.effectiveMin),
      open: !!d.open,
      chips: d.chips,
      flag: d.flag,
      message: d.message?.text ?? null,
      messageTone: d.message?.tone ?? null,
      pending: d.pendingTypes,
      isToday: d.isToday,
      isFuture: d.isFuture,
    };
  });
  const f = figures(records, from, to);
  return json({
    year, month, days: out,
    summary: {
      present: out.filter((d) => !d.isFuture && (d.effectiveMinutes > 0 || d.firstIn !== null)).length,
      wfh: out.filter((d) => d.chips.includes("wfh")).length,
      leave: out.filter((d) => d.chips.includes("leave")).length,
      holidays: out.filter((d) => d.kind === "HOLIDAY").length,
    },
    figures: { onTimePct: f.onTimePct, avgMinutes: f.avgHours == null ? null : Math.round(f.avgHours * 60) },
    asOf: dayKey(today),
  });
}
