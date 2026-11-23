import { prisma } from "@keka/db";
import { notify, usersWithPermission } from "./lifecycle";
import {
  THRESHOLD_RULES, thresholdFindings, statutoryCalendar, dueSeverity, finalSettlementDue,
  type ThresholdRule, type DueItem, type Severity,
} from "./compliance-hub-math";

/**
 * The Compliance Hub on the database: headcount per legal entity, per
 * workplace and in contract labour against the thresholds; the statutory
 * calendar with each item's status read from filings and challans already
 * in BOSS HR (or HR's confirmation); and final settlements against the
 * two-working-day deadline. Alerts go to compliance managers once per
 * finding and severity.
 */

export type HubResult<T = object> = ({ ok: true } & T) | { ok: false; message: string };
const DAY = 86_400_000;
const istToday = (now = new Date()) => { const x = new Date(now.getTime() + 330 * 60_000); return new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), x.getUTCDate())); };
const ACTIVE = ["CONFIRMED", "PROBATION", "NOTICE_PERIOD"] as const;
const LWF_STATES = new Set(["MH", "KA", "TN"]);
const PT_STATES = new Set(["KA", "MH", "WB", "AP", "TS", "GJ", "MP", "TN"]);
const MANAGE = "admin.compliance.manage";

export interface HubLaw {
  key: string; rule: ThresholdRule; unit: string; unitId: string; headcount: number;
  status: "APPLIES" | "APPROACHING"; severity: Severity; done: boolean; how: string | null;
}
export interface HubDue extends DueItem { severity: Severity; done: boolean; how: string | null }
export interface HubSettlement { exitId: string; employee: string; lastWorkingDay: Date; due: Date; status: string; severity: Severity }
export interface HubView { today: Date; laws: HubLaw[]; calendar: HubDue[]; settlements: HubSettlement[]; counts: Record<Severity, number> }

const fy = (y: number, m: number) => (m >= 4 ? y : y - 1);

export async function complianceHub(tenantId: string, now = new Date()): Promise<HubView> {
  const today = istToday(now);
  const [entities, locations, employees, groups, contract, confirmations, filings, challans, exits, holidays] = await Promise.all([
    prisma.legalEntity.findMany({ where: { tenantId }, select: { id: true, name: true } }),
    prisma.location.findMany({ where: { tenantId }, select: { id: true, name: true, stateCode: true } }),
    prisma.employee.findMany({ where: { tenantId, status: { in: [...ACTIVE] } }, select: { legalEntityId: true, locationId: true } }),
    prisma.payGroup.findMany({ where: { tenantId }, select: { legalEntityId: true, filingDetail: { select: { pfRegistrationNumber: true, esiRegistrationNumber: true } } } }),
    prisma.contingentWorker.count({ where: { tenantId, status: { in: ["ACTIVE", "ONBOARDED", "APPROVED"] } } }),
    prisma.complianceHubConfirmation.findMany({ where: { tenantId } }),
    prisma.statutoryFiling.findMany({ where: { tenantId, status: { in: ["FILED", "ACKNOWLEDGED"] } }, select: { type: true, fyStartYear: true, quarter: true, month: true } }),
    prisma.tdsChallan.findMany({ where: { tenantId }, select: { year: true, month: true } }),
    prisma.exitRecord.findMany({ where: { employee: { tenantId }, lastWorkingDay: { gte: new Date(today.getTime() - 120 * DAY), lte: new Date(today.getTime() + 14 * DAY) }, status: { notIn: ["CANCELLED", "REJECTED", "RETAINED"] } }, select: { id: true, lastWorkingDay: true, employee: { select: { id: true, firstName: true, lastName: true, displayName: true, fnfSettlement: { select: { status: true } } } } } }),
    prisma.holiday.findMany({ where: { calendar: { tenantId }, date: { gte: new Date(today.getTime() - 130 * DAY), lte: new Date(today.getTime() + 30 * DAY) }, isOptional: false }, select: { date: true } }).catch(() => [] as Array<{ date: Date }>),
  ]);
  const confirmed = new Map(confirmations.map((c) => [c.key, c]));
  const count = <K extends string | null>(arr: Array<K>) => { const m = new Map<string, number>(); for (const k of arr) if (k) m.set(k, (m.get(k) ?? 0) + 1); return m; };
  const byEntity = count(employees.map((e) => e.legalEntityId));
  const byLocation = count(employees.map((e) => e.locationId));
  const regs = (entityId: string) => groups.filter((g) => g.legalEntityId === entityId);
  const units = [
    ...entities.map((e) => ({ scope: "ENTITY" as const, unit: e.name, unitId: e.id, headcount: byEntity.get(e.id) ?? 0, facts: { PF_REGISTRATION: regs(e.id).some((g) => !!g.filingDetail?.pfRegistrationNumber), ESI_REGISTRATION: regs(e.id).some((g) => !!g.filingDetail?.esiRegistrationNumber) } })),
    ...locations.map((l) => ({ scope: "WORKPLACE" as const, unit: l.name, unitId: l.id, headcount: byLocation.get(l.id) ?? 0 })),
    { scope: "CONTRACT" as const, unit: "Contract workers", unitId: "contract", headcount: contract },
  ];
  const laws: HubLaw[] = thresholdFindings(THRESHOLD_RULES, units).map((f) => {
    const u = units.find((x) => x.unit === f.unit && x.scope === f.rule.scope)!;
    const key = `${f.rule.key}:${u.unitId}`;
    const c = confirmed.get(key);
    const done = f.done === true || !!c;
    const severity: Severity = f.status === "APPROACHING" ? "info" : done ? "ok" : f.rule.check ? "danger" : "warning";
    return { key, rule: f.rule, unit: f.unit, unitId: u.unitId, headcount: f.headcount, status: f.status, severity, done, how: f.done ? "Registration on file" : c ? `Confirmed ${c.confirmedAt.toISOString().slice(0, 10)}: ${c.note}` : null };
  });

  const states = new Set(employees.map((e) => locations.find((l) => l.id === e.locationId)?.stateCode).filter((s): s is string => !!s));
  const bonusApplies = laws.some((l) => l.rule.key === "BONUS" && l.status === "APPLIES");
  const calendar: HubDue[] = statutoryCalendar(new Date(today.getTime() - 30 * DAY), new Date(today.getTime() + 60 * DAY), {
    pf: groups.some((g) => !!g.filingDetail?.pfRegistrationNumber), esi: groups.some((g) => !!g.filingDetail?.esiRegistrationNumber), bonus: bonusApplies,
    ptStates: [...states].filter((s) => PT_STATES.has(s)), lwfStates: [...states].filter((s) => LWF_STATES.has(s)),
  }).map((item) => {
    const auto = autoDone(item, filings, challans);
    const c = confirmed.get(`DUE:${item.key}`);
    const done = !!auto || !!c;
    return { ...item, done, how: auto ?? (c ? `Confirmed ${c.confirmedAt.toISOString().slice(0, 10)}: ${c.note}` : null), severity: dueSeverity(item.due, today, done) };
  });

  const hol = new Set(holidays.map((h) => h.date.toISOString().slice(0, 10)));
  const settlements: HubSettlement[] = exits
    .filter((x) => !["PAID", "ALREADY_PAID"].includes(x.employee.fnfSettlement?.status ?? ""))
    .map((x) => {
      const due = finalSettlementDue(x.lastWorkingDay, hol);
      const days = Math.round((due.getTime() - today.getTime()) / DAY);
      return {
        exitId: x.id, employee: x.employee.displayName ?? `${x.employee.firstName} ${x.employee.lastName}`, lastWorkingDay: x.lastWorkingDay, due,
        status: x.employee.fnfSettlement?.status ?? "NOT STARTED", severity: (days < 0 ? "danger" : days <= 2 ? "warning" : "info") as Severity,
      };
    })
    .sort((a, b) => a.due.getTime() - b.due.getTime());

  const counts: Record<Severity, number> = { danger: 0, warning: 0, info: 0, ok: 0 };
  for (const s of [...laws, ...calendar, ...settlements]) counts[s.severity]++;
  return { today, laws, calendar, settlements, counts };
}

function autoDone(item: DueItem, filings: Array<{ type: string; fyStartYear: number; quarter: number | null; month: number | null }>, challans: Array<{ year: number | null; month: number | null }>): string | null {
  const m = item.key.match(/-(\d{4})-(\d{1,2})$/);
  const y = m ? Number(m[1]) : null, mo = m ? Number(m[2]) : null;
  const filed = (type: string, pred: (f: (typeof filings)[number]) => boolean) => filings.some((f) => f.type === type && pred(f));
  switch (item.kind) {
    case "PF": return y && mo && filed("PF_ECR", (f) => f.fyStartYear === fy(y, mo) && f.month === mo) ? "PF ECR filed in BOSS HR" : null;
    case "ESI": return y && mo && filed("ESI_ECR", (f) => f.fyStartYear === fy(y, mo) && f.month === mo) ? "ESI return filed in BOSS HR" : null;
    case "TDS": return y && mo && challans.some((c) => c.year === y && c.month === mo) ? "TDS challan recorded" : null;
    case "24Q": { const q = item.key.match(/24Q-(\d{4})-(\d)/); return q && filed("FORM_24Q", (f) => f.fyStartYear === Number(q[1]) && f.quarter === Number(q[2])) ? "Form 24Q filed" : null; }
    case "FORM16": { const q = item.key.match(/FORM16-(\d{4})/); return q && filed("FORM_16", (f) => f.fyStartYear === Number(q[1])) ? "Form 16 issued" : null; }
    case "PT": return y && mo && filed("PT_RETURN", (f) => f.month === mo && f.fyStartYear === fy(y, mo)) ? "PT return filed" : null;
    case "LWF": return filed("LWF_RETURN", (f) => item.key.includes(String(f.fyStartYear))) ? "LWF return filed" : null;
    default: return null;
  }
}

/** HR marks a law's requirement or a deadline done by hand, with a note (e.g. challan number). */
export async function confirmCompliance(tenantId: string, key: string, note: string, actorUserId: string): Promise<HubResult> {
  if (!/^[A-Z0-9_:\-a-z]{3,120}$/.test(key)) return { ok: false, message: "Unknown item." };
  if (!note.trim()) return { ok: false, message: "Add a note: what was done (and a reference)." };
  await prisma.complianceHubConfirmation.upsert({ where: { tenantId_key: { tenantId, key } }, create: { tenantId, key, note: note.trim(), confirmedById: actorUserId }, update: { note: note.trim(), confirmedById: actorUserId, confirmedAt: new Date() } });
  await prisma.auditLog.create({ data: { tenantId, module: "SYSTEM", action: "UPDATE", entityType: "ComplianceHubConfirmation", entityId: key, summary: `Marked ${key} done: ${note.trim()}`, actorId: actorUserId } });
  return { ok: true };
}

export async function undoComplianceConfirmation(tenantId: string, key: string, actorUserId: string): Promise<HubResult> {
  const r = await prisma.complianceHubConfirmation.deleteMany({ where: { tenantId, key } });
  if (!r.count) return { ok: false, message: "Nothing to undo." };
  await prisma.auditLog.create({ data: { tenantId, module: "SYSTEM", action: "UPDATE", entityType: "ComplianceHubConfirmation", entityId: key, summary: `Re-opened ${key}`, actorId: actorUserId } });
  return { ok: true };
}

/** Nightly: tell compliance managers about each new danger or warning, once. */
export async function runComplianceAlerts(tenantId: string, now = new Date()): Promise<{ sent: number }> {
  const hub = await complianceHub(tenantId, now);
  const items: Array<{ key: string; severity: Severity; title: string; body: string }> = [
    ...hub.laws.filter((l) => l.severity === "danger" || l.severity === "warning").map((l) => ({ key: `LAW:${l.key}`, severity: l.severity, title: `${l.rule.key.replace("_", " ")} applies to ${l.unit}`, body: `${l.headcount} people — ${l.rule.requirement} (${l.rule.law})` })),
    ...hub.calendar.filter((c) => c.severity === "danger" || c.severity === "warning").map((c) => ({ key: `DUE:${c.key}`, severity: c.severity, title: `${c.severity === "danger" ? "Overdue" : "Due soon"}: ${c.title}`, body: `${c.period}, due ${c.due.toISOString().slice(0, 10)}.` })),
    ...hub.settlements.filter((x) => x.severity === "danger" || x.severity === "warning").map((x) => ({ key: `FNF:${x.exitId}`, severity: x.severity, title: `${x.severity === "danger" ? "Overdue" : "Due soon"}: final settlement for ${x.employee}`, body: `Last day ${x.lastWorkingDay.toISOString().slice(0, 10)}; the Code on Wages requires payment by ${x.due.toISOString().slice(0, 10)}.` })),
  ];
  if (!items.length) return { sent: 0 };
  const sentBefore = new Set((await prisma.complianceHubNotice.findMany({ where: { tenantId, key: { in: items.map((i) => i.key) } } })).map((n) => `${n.key}|${n.severity}`));
  const fresh = items.filter((i) => !sentBefore.has(`${i.key}|${i.severity}`));
  if (!fresh.length) return { sent: 0 };
  const users = await usersWithPermission(tenantId, MANAGE);
  for (const i of fresh) {
    if (users.length) await notify({ tenantId, userIds: users, kind: "COMPLIANCE", title: i.title, body: i.body, link: "/compliance-hub", email: i.severity === "danger" });
    await prisma.complianceHubNotice.create({ data: { tenantId, key: i.key, severity: i.severity } });
  }
  return { sent: fresh.length };
}
