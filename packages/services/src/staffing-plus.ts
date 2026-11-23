import { randomBytes } from "node:crypto";
import { prisma } from "@keka/db";
import { notify } from "./lifecycle";
import { nps, parseCv, clientHealth, smsKeyword, mergeTemplate, normaliseMobile, type ParsedCv, type ClientHealth } from "./staffing-plus-math";
import { fillRate } from "./staffing-math";

/**
 * Staffing extras on the database: NPS after placements end, credential
 * expiry alerts, CV parsing into candidates, client relationship health,
 * and text messaging that honours STOP / START. Fenced by tenantId and
 * audited under STAFFING.
 */

type R<T = object> = ({ ok: true } & T) | { ok: false; message: string };
const fail = (message: string): { ok: false; message: string } => ({ ok: false, message });
const DAY = 86_400_000;
const audit = (tenantId: string, actorId: string | null, action: "CREATE" | "UPDATE", entityType: string, entityId: string | null, summary: string, actorLabel?: string) =>
  prisma.auditLog.create({ data: { tenantId, module: "STAFFING", action, entityType, entityId, summary, actorId, actorLabel: actorId ? null : actorLabel ?? "System" } });

// ---- NPS ------------------------------------------------------------------------------------

/** Survey the temp and the client contact after an assignment ends (once each, within 14 days of the end). */
export async function sendDueNps(tenantId: string, link: (token: string) => string, today = new Date()): Promise<{ sent: number }> {
  const ended = await prisma.staffingPlacement.findMany({
    where: { tenantId, status: "ENDED", type: { not: "PERMANENT" }, endDate: { gte: new Date(today.getTime() - 14 * DAY) } },
    include: { candidate: { select: { firstName: true, email: true } }, approverContact: { select: { name: true, email: true } }, client: { select: { name: true } }, jobOrder: { select: { title: true } }, nps: { select: { respondent: true } } },
  });
  let sent = 0;
  for (const p of ended) {
    const who: Array<{ respondent: "TEMP" | "CLIENT"; email: string | null; name: string; question: string }> = [
      { respondent: "TEMP", email: p.candidate.email, name: p.candidate.firstName, question: `How likely are you to recommend working with us to a friend? Your assignment as ${p.jobOrder.title} at ${p.client.name} has ended.` },
      { respondent: "CLIENT", email: p.approverContact?.email ?? null, name: p.approverContact?.name ?? "", question: `How likely are you to recommend our staffing service to a colleague? ${p.number} (${p.jobOrder.title}) has ended.` },
    ];
    for (const w of who) {
      if (!w.email || p.nps.some((n) => n.respondent === w.respondent)) continue;
      const token = randomBytes(18).toString("base64url");
      await prisma.staffingNps.create({ data: { tenantId, placementId: p.id, respondent: w.respondent, email: w.email, token } });
      await prisma.emailOutbox.create({ data: { tenantId, toAddress: w.email, subject: "One quick question", textBody: `Hello ${w.name},\n\n${w.question}\n\nAnswer in one click (0–10): ${link(token)}`, relatedType: "StaffingNps", relatedId: p.id } });
      sent++;
    }
  }
  return { sent };
}

export async function answerNps(token: string, score: number, comment: string | null): Promise<R> {
  if (!token || token.length < 20) return fail("This link is not valid.");
  if (!Number.isInteger(score) || score < 0 || score > 10) return fail("Choose a score from 0 to 10.");
  const s = await prisma.staffingNps.findUnique({ where: { token } });
  if (!s) return fail("This link is not valid.");
  if (s.answeredAt) return fail("Thank you — you have already answered.");
  await prisma.staffingNps.update({ where: { id: s.id }, data: { score, comment: comment?.trim().slice(0, 1000) || null, answeredAt: new Date() } });
  return { ok: true };
}

export async function npsSummary(tenantId: string, since: Date) {
  const rows = await prisma.staffingNps.findMany({ where: { tenantId, answeredAt: { gte: since } }, select: { respondent: true, score: true } });
  return { temps: nps(rows.filter((r) => r.respondent === "TEMP").map((r) => r.score!)), clients: nps(rows.filter((r) => r.respondent === "CLIENT").map((r) => r.score!)) };
}

// ---- Credential expiry ----------------------------------------------------------------------

/** Tell recruiters (once) about credentials that expire within 30 days for temps on assignment. */
export async function credentialExpiryAlerts(tenantId: string, today = new Date()): Promise<{ alerted: number }> {
  const soon = await prisma.candidateCredential.findMany({
    where: { tenantId, expiryAlertAt: null, expiresOn: { gte: today, lte: new Date(today.getTime() + 30 * DAY) }, candidate: { staffingPlacements: { some: { status: { in: ["APPROVED", "ACTIVE"] } } } } },
    include: { candidate: { select: { firstName: true, lastName: true, staffingPlacements: { where: { status: { in: ["APPROVED", "ACTIVE"] } }, select: { id: true, number: true, recruiterUserId: true, createdById: true } } } } },
  });
  for (const c of soon) {
    const users = [...new Set(c.candidate.staffingPlacements.flatMap((p) => [p.recruiterUserId, p.createdById]).filter((x): x is string => !!x))];
    if (users.length) await notify({ tenantId, userIds: users, kind: "STAFFING", title: `${c.name} expires ${c.expiresOn!.toISOString().slice(0, 10)}: ${c.candidate.firstName} ${c.candidate.lastName}`, body: `Renew it before it lapses, or ${c.candidate.staffingPlacements.map((p) => p.number).join(", ")} will fail its credential check.`, link: `/staffing/placements/${c.candidate.staffingPlacements[0].id}`, email: true });
    await prisma.candidateCredential.update({ where: { id: c.id }, data: { expiryAlertAt: new Date() } });
  }
  return { alerted: soon.length };
}

// ---- CV parsing -----------------------------------------------------------------------------

export async function parseCvForTenant(tenantId: string, text: string): Promise<ParsedCv & { duplicateOf: { id: string; name: string } | null }> {
  const [jobs, cands] = await Promise.all([
    prisma.staffingJobOrder.findMany({ where: { tenantId }, select: { skills: true }, take: 500 }),
    prisma.candidate.findMany({ where: { tenantId, NOT: { skills: { equals: null as never } } }, select: { skills: true }, take: 2000 }),
  ]);
  const vocab = [...new Set([...jobs.flatMap((j) => j.skills), ...cands.flatMap((c) => (Array.isArray(c.skills) ? (c.skills as unknown[]).filter((x): x is string => typeof x === "string") : []))].map((s) => s.trim()).filter(Boolean))];
  const p = parseCv(text, vocab);
  const dup = p.email || p.phone ? await prisma.candidate.findFirst({ where: { tenantId, OR: [...(p.email ? [{ email: p.email }] : []), ...(p.phone ? [{ phone: { contains: p.phone } }] : [])] }, select: { id: true, firstName: true, lastName: true } }) : null;
  return { ...p, duplicateOf: dup ? { id: dup.id, name: `${dup.firstName} ${dup.lastName}` } : null };
}

export async function createCandidateFromCv(tenantId: string, input: { firstName: string; lastName: string; email: string; phone?: string | null; title?: string | null; city?: string | null; experienceYears?: number | null; skills: string[] }, actorId: string): Promise<R<{ id: string }>> {
  if (!input.firstName.trim() || !input.lastName.trim()) return fail("Check the name.");
  const email = input.email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail("Check the email address.");
  if (await prisma.candidate.findFirst({ where: { tenantId, email }, select: { id: true } })) return fail("A candidate with that email already exists.");
  const c = await prisma.candidate.create({ data: { tenantId, firstName: input.firstName.trim(), lastName: input.lastName.trim(), email, phone: input.phone?.trim() || null, currentTitle: input.title?.trim() || null, city: input.city?.trim() || null, totalExperienceYears: input.experienceYears ?? null, skills: [...new Set(input.skills.map((s) => s.trim()).filter(Boolean))], source: "AGENCY" } });
  await audit(tenantId, actorId, "CREATE", "Candidate", c.id, `Added ${c.firstName} ${c.lastName} from a CV`);
  return { ok: true, id: c.id };
}

// ---- Client health ------------------------------------------------------------------------

export async function clientHealthFor(tenantId: string, today = new Date()): Promise<Map<string, ClientHealth>> {
  const since90 = new Date(today.getTime() - 90 * DAY);
  const clients = await prisma.client.findMany({
    where: { tenantId, OR: [{ staffingJobOrders: { some: {} } }, { staffingPlacements: { some: {} } }] },
    select: {
      id: true,
      staffingJobOrders: { select: { openings: true, createdAt: true, updatedAt: true, _count: { select: { placements: { where: { status: { in: ["APPROVED", "ACTIVE", "ENDED"] } } } } } } },
      staffingPlacements: { select: { status: true, startDate: true, endDate: true, updatedAt: true, timesheets: { where: { approvedAt: { not: null }, submittedAt: { not: null, gte: since90 } }, select: { submittedAt: true, approvedAt: true, updatedAt: true } } } },
      staffingInvoices: { where: { status: { not: "VOID" } }, select: { status: true, issuedAt: true } },
    },
  });
  const out = new Map<string, ClientHealth>();
  for (const c of clients) {
    const dates = [...c.staffingJobOrders.map((j) => j.updatedAt), ...c.staffingPlacements.map((p) => p.updatedAt), ...c.staffingPlacements.flatMap((p) => p.timesheets.map((t) => t.updatedAt))];
    const last = dates.length ? Math.max(...dates.map((d) => d.getTime())) : null;
    const approvals = c.staffingPlacements.flatMap((p) => p.timesheets).map((t) => (t.approvedAt!.getTime() - t.submittedAt!.getTime()) / 3_600_000);
    const activeAt = (d: Date) => c.staffingPlacements.filter((p) => ["APPROVED", "ACTIVE", "ENDED"].includes(p.status) && p.startDate <= d && (!p.endDate || p.endDate >= d)).length;
    const openings = c.staffingJobOrders.reduce((a, j) => a + j.openings, 0);
    const filled = c.staffingJobOrders.reduce((a, j) => a + Math.min(j.openings, j._count.placements), 0);
    out.set(c.id, clientHealth({
      daysSinceActivity: last === null ? null : Math.floor((today.getTime() - last) / DAY),
      avgApprovalHours: approvals.length ? approvals.reduce((a, b) => a + b, 0) / approvals.length : null,
      invoicesIssued: c.staffingInvoices.length, invoicesPaid: c.staffingInvoices.filter((i) => i.status === "PAID").length,
      overdueInvoices: c.staffingInvoices.filter((i) => i.status === "ISSUED" && i.issuedAt < new Date(today.getTime() - 30 * DAY)).length,
      activeNow: activeAt(today), active90DaysAgo: activeAt(since90), fillRate: fillRate(openings, filled),
    }));
  }
  return out;
}

// ---- Text messages --------------------------------------------------------------------------

export type SmsSender = (to: string, body: string) => Promise<{ ok: boolean; ref?: string; error?: string }>;

/** Queue a text to a candidate (blocked if their number opted out). */
export async function queueSms(tenantId: string, input: { candidateId: string; template: string; values?: Record<string, string | null> }, actorId: string | null): Promise<R<{ id: string; status: "QUEUED" | "BLOCKED" }>> {
  const c = await prisma.candidate.findFirst({ where: { id: input.candidateId, tenantId }, select: { id: true, firstName: true, phone: true } });
  if (!c) return fail("That candidate was not found.");
  const phone = normaliseMobile(c.phone);
  if (!phone) return fail(`${c.firstName} has no valid mobile number.`);
  const body = mergeTemplate(input.template, { firstName: c.firstName, ...input.values }).trim();
  if (!body) return fail("Write the message.");
  if (body.length > 640) return fail("Keep a text under 640 characters (4 parts).");
  const out = await prisma.smsOptOut.findUnique({ where: { tenantId_phone: { tenantId, phone } } });
  const m = await prisma.smsMessage.create({ data: { tenantId, candidateId: c.id, phone, direction: "OUT", body, status: out ? "BLOCKED" : "QUEUED", sentById: actorId, error: out ? "Opted out (replied STOP)" : null } });
  return { ok: true, id: m.id, status: out ? "BLOCKED" : "QUEUED" };
}

/** Send queued texts through the configured provider (none configured: they wait). */
export async function deliverSms(sender: SmsSender | null, limit = 200): Promise<{ sent: number; failed: number; waiting: number }> {
  const queued = await prisma.smsMessage.findMany({ where: { status: "QUEUED", direction: "OUT" }, orderBy: { createdAt: "asc" }, take: limit });
  if (!sender) return { sent: 0, failed: 0, waiting: queued.length };
  let sent = 0, failed = 0;
  for (const m of queued) {
    // Re-check: a STOP may have arrived after queueing.
    if (await prisma.smsOptOut.findUnique({ where: { tenantId_phone: { tenantId: m.tenantId, phone: m.phone } } })) { await prisma.smsMessage.update({ where: { id: m.id }, data: { status: "BLOCKED", error: "Opted out (replied STOP)" } }); continue; }
    const r = await sender(m.phone, m.body);
    await prisma.smsMessage.update({ where: { id: m.id }, data: r.ok ? { status: "SENT", sentAt: new Date(), providerRef: r.ref ?? null } : { status: "FAILED", error: r.error ?? "Provider error" } });
    if (r.ok) sent++; else failed++;
  }
  return { sent, failed, waiting: 0 };
}

/** A reply from a candidate: logged; STOP opts the number out, START back in. */
export async function receiveSms(tenantId: string, fromRaw: string, body: string): Promise<R<{ keyword: "STOP" | "START" | null }>> {
  const phone = normaliseMobile(fromRaw);
  if (!phone) return fail("Unrecognised number.");
  const cand = await prisma.candidate.findFirst({ where: { tenantId, phone: { contains: phone.slice(-10) } }, select: { id: true } });
  const keyword = smsKeyword(body);
  await prisma.smsMessage.create({ data: { tenantId, candidateId: cand?.id ?? null, phone, direction: "IN", body: body.slice(0, 1600), status: "RECEIVED" } });
  if (keyword === "STOP") {
    await prisma.smsOptOut.upsert({ where: { tenantId_phone: { tenantId, phone } }, create: { tenantId, phone }, update: {} });
    await prisma.smsMessage.updateMany({ where: { tenantId, phone, status: "QUEUED" }, data: { status: "BLOCKED", error: "Opted out (replied STOP)" } });
    await audit(tenantId, null, "UPDATE", "SmsOptOut", null, `${phone} opted out of texts`, "SMS reply");
  } else if (keyword === "START") {
    await prisma.smsOptOut.deleteMany({ where: { tenantId, phone } });
    await audit(tenantId, null, "UPDATE", "SmsOptOut", null, `${phone} opted back in to texts`, "SMS reply");
  }
  return { ok: true, keyword };
}
