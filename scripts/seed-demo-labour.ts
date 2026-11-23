/**
 * Demo labour planning for acme: a "Support tickets" driver on Platform
 * Engineering's early shift with ten weeks of daily volumes (busy Mondays,
 * quiet weekends, gently rising), a night-cover minimum, and monthly labour
 * budgets for this month and the next two. Safe to re-run.
 */
import "./_runtime";
import { prisma } from "@keka/db";

const DAY = 86_400_000;

async function main() {
  const t = await prisma.tenant.findUniqueOrThrow({ where: { subdomain: "acme" } });
  const dept = await prisma.department.findFirstOrThrow({ where: { tenantId: t.id, name: "Platform Engineering" } });
  const early = await prisma.shift.findFirstOrThrow({ where: { tenantId: t.id, code: "EARLY" } });
  const night = await prisma.shift.findFirstOrThrow({ where: { tenantId: t.id, code: "NIGHT" } });
  const driver = await prisma.demandDriver.upsert({
    where: { tenantId_name: { tenantId: t.id, name: "Support tickets" } },
    create: { tenantId: t.id, name: "Support tickets", unit: "tickets", shiftId: early.id, departmentId: dept.id, unitsPerStaffHour: 6 },
    update: { shiftId: early.id, departmentId: dept.id, unitsPerStaffHour: 6, isActive: true },
  });
  const today = new Date(new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10) + "T00:00:00Z");
  const SHAPE = [30, 150, 125, 115, 110, 100, 35]; // Sun..Sat
  const rows = Array.from({ length: 70 }, (_, i) => {
    const d = new Date(today.getTime() - (70 - i) * DAY);
    const growth = 1 + i * 0.002, wobble = 1 + (((i * 37) % 11) - 5) / 100;
    return { date: d, volume: Math.round(SHAPE[d.getUTCDay()]! * growth * wobble) };
  });
  for (const r of rows) await prisma.demandVolume.upsert({ where: { driverId_date: { driverId: driver.id, date: r.date } }, create: { driverId: driver.id, ...r }, update: { volume: r.volume } });
  const rule = await prisma.staffingRule.findFirst({ where: { tenantId: t.id, name: "Night support cover" } });
  if (!rule) await prisma.staffingRule.create({ data: { tenantId: t.id, name: "Night support cover", shiftId: night.id, departmentId: dept.id, weekdays: [], minStaff: 1, maxStaff: 2 } });
  for (let k = 0; k < 3; k++) {
    const y = today.getUTCFullYear() + Math.floor((today.getUTCMonth() + k) / 12), m = ((today.getUTCMonth() + k) % 12) + 1;
    const b = await prisma.labourBudget.findFirst({ where: { tenantId: t.id, departmentId: dept.id, year: y, month: m } });
    if (!b) await prisma.labourBudget.create({ data: { tenantId: t.id, departmentId: dept.id, year: y, month: m, amount: 250000 } });
  }
  console.log(`Labour demo: driver with ${rows.length} days, night cover rule, budgets for 3 months (Platform Engineering).`);
  await prisma.$disconnect();
}
main().catch((e) => { console.error(e); process.exit(1); });
