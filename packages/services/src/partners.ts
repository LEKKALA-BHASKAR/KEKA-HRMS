import { randomBytes } from "node:crypto";
import { prisma } from "@keka/db";

/**
 * Accountant (partner) access, the data side. A company grants a firm
 * read-only scopes; the firm's people see only companies with an active,
 * unexpired grant, only within its scopes, and each view is written to the
 * company's own audit log. Passwords and sessions live in the web app.
 */

export const PARTNER_SCOPES = ["PAYROLL", "REPORTS", "FILINGS"] as const;
export type PartnerScope = (typeof PARTNER_SCOPES)[number];
export type PartnerResult<T = object> = ({ ok: true } & T) | { ok: false; message: string };
const fail = (message: string): { ok: false; message: string } => ({ ok: false, message });
const DAY = 86_400_000;
const n = (d: unknown) => (d === null || d === undefined ? 0 : Number(d));

async function audit(tenantId: string, actor: { userId: string | null; label?: string }, action: "CREATE" | "UPDATE" | "VIEW", entityId: string | null, summary: string) {
  await prisma.auditLog.create({ data: { tenantId, module: "PARTNER", action, entityType: "PartnerClientAccess", entityId, summary, actorId: actor.userId, actorLabel: actor.userId ? null : actor.label ?? null } });
}

export interface GrantInput { firmName: string; email: string; name: string; scopes: string[]; days: number | null }

/**
 * Give a firm access. An accountant already on BOSS HR keeps their firm;
 * a new one is invited (a one-time link to set their password, valid 7 days).
 */
export async function grantPartnerAccess(tenantId: string, input: GrantInput, actor: { userId: string }): Promise<PartnerResult<{ accessId: string; inviteToken: string | null; firmName: string }>> {
  const email = input.email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail("Enter the accountant's email.");
  const scopes = [...new Set(input.scopes)].filter((s): s is PartnerScope => (PARTNER_SCOPES as readonly string[]).includes(s));
  if (!scopes.length) return fail("Choose what they may see.");
  if (input.days !== null && !(Number.isInteger(input.days) && input.days >= 1 && input.days <= 730)) return fail("Access lasts 1–730 days (or leave it open).");
  if (await prisma.user.findFirst({ where: { tenantId, email }, select: { id: true } })) return fail("That person already has a login in your company; give them a role instead.");
  let user = await prisma.partnerUser.findUnique({ where: { email }, include: { firm: true } });
  let inviteToken: string | null = null;
  if (!user) {
    if (!input.firmName.trim() || !input.name.trim()) return fail("Enter the firm's name and the accountant's name.");
    const firm = await prisma.partnerFirm.create({ data: { name: input.firmName.trim() } });
    inviteToken = randomBytes(24).toString("base64url");
    user = await prisma.partnerUser.create({ data: { firmId: firm.id, email, name: input.name.trim(), inviteToken, inviteExpiresAt: new Date(Date.now() + 7 * DAY) }, include: { firm: true } });
  } else if (!user.passwordHash) {
    inviteToken = randomBytes(24).toString("base64url");
    await prisma.partnerUser.update({ where: { id: user.id }, data: { inviteToken, inviteExpiresAt: new Date(Date.now() + 7 * DAY) } });
  }
  const expiresAt = input.days ? new Date(Date.now() + input.days * DAY) : null;
  const access = await prisma.partnerClientAccess.upsert({
    where: { firmId_tenantId: { firmId: user.firmId, tenantId } },
    create: { firmId: user.firmId, tenantId, scopes, expiresAt, grantedById: actor.userId },
    update: { scopes, expiresAt, status: "ACTIVE", grantedById: actor.userId, grantedAt: new Date(), revokedAt: null, revokedById: null },
  });
  await audit(tenantId, actor, "CREATE", access.id, `Gave ${user.firm.name} (${email}) read-only ${scopes.join(", ").toLowerCase()} access${expiresAt ? ` until ${expiresAt.toISOString().slice(0, 10)}` : ""}`);
  return { ok: true, accessId: access.id, inviteToken, firmName: user.firm.name };
}

export async function revokePartnerAccess(tenantId: string, accessId: string, actor: { userId: string }): Promise<PartnerResult> {
  const a = await prisma.partnerClientAccess.findFirst({ where: { id: accessId, tenantId }, include: { firm: true } });
  if (!a) return fail("That access was not found.");
  if (a.status === "REVOKED") return fail("Already revoked.");
  await prisma.partnerClientAccess.update({ where: { id: a.id }, data: { status: "REVOKED", revokedAt: new Date(), revokedById: actor.userId } });
  await audit(tenantId, actor, "UPDATE", a.id, `Revoked ${a.firm.name}'s access`);
  return { ok: true };
}

/** The grants that let a partner user see a company right now. */
async function liveAccess(partnerUserId: string, tenantId?: string) {
  const u = await prisma.partnerUser.findUnique({ where: { id: partnerUserId } });
  if (!u || !u.isActive) return [];
  return prisma.partnerClientAccess.findMany({
    where: { firmId: u.firmId, status: "ACTIVE", ...(tenantId ? { tenantId } : {}), OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }], tenant: { isActive: true } },
    include: { tenant: { select: { id: true, name: true, subdomain: true } } },
  });
}

export interface ClientCard {
  tenantId: string; name: string; scopes: string[]; expiresAt: Date | null; headcount: number;
  lastRun: { year: number; month: number; status: string; net: number; gross: number } | null;
  openRuns: number; pendingApprovals: number; filingsOpen: number | null;
}

/** Every client a partner can see, with what needs their attention (Gusto Pro's client list). */
export async function partnerClients(partnerUserId: string): Promise<ClientCard[]> {
  const grants = await liveAccess(partnerUserId);
  return Promise.all(grants.map(async (g) => {
    const t = g.tenantId;
    const payroll = g.scopes.includes("PAYROLL");
    const [headcount, last, open, approvals, filings] = await Promise.all([
      prisma.employee.count({ where: { tenantId: t, status: { in: ["CONFIRMED", "PROBATION", "NOTICE_PERIOD"] } } }),
      payroll ? prisma.payrollRun.findFirst({ where: { tenantId: t, type: "REGULAR" }, orderBy: [{ year: "desc" }, { month: "desc" }], select: { year: true, month: true, status: true, totalNetPay: true, totalGross: true } }) : null,
      payroll ? prisma.payrollRun.count({ where: { tenantId: t, status: { in: ["DRAFT", "IN_PROGRESS", "PENDING_APPROVAL", "LOCKED"] } } }) : 0,
      payroll ? prisma.payrollApprovalRequest.count({ where: { status: "PENDING", run: { tenantId: t } } }) : 0,
      g.scopes.includes("FILINGS") ? prisma.statutoryFiling.count({ where: { tenantId: t, status: { in: ["DRAFT", "GENERATED"] } } }) : Promise.resolve(null),
    ]);
    return {
      tenantId: t, name: g.tenant.name, scopes: g.scopes, expiresAt: g.expiresAt, headcount,
      lastRun: last ? { year: last.year, month: last.month, status: last.status, net: n(last.totalNetPay), gross: n(last.totalGross) } : null,
      openRuns: open, pendingApprovals: approvals, filingsOpen: filings,
    };
  }));
}

/** One client's payroll history (and filings, with that scope); the view is audited at the client. */
export async function partnerClientDetail(partnerUserId: string, tenantId: string) {
  const [g] = await liveAccess(partnerUserId, tenantId);
  if (!g) return null;
  const u = await prisma.partnerUser.findUniqueOrThrow({ where: { id: partnerUserId }, include: { firm: true } });
  const payroll = g.scopes.includes("PAYROLL");
  const [runs, filings, byStatus] = await Promise.all([
    payroll ? prisma.payrollRun.findMany({ where: { tenantId, type: "REGULAR" }, orderBy: [{ year: "desc" }, { month: "desc" }], take: 12, select: { id: true, year: true, month: true, status: true, employeeCount: true, totalGross: true, totalDeductions: true, totalNetPay: true, totalEmployerCost: true, finalizedAt: true, payGroup: { select: { name: true } } } }) : [],
    g.scopes.includes("FILINGS") ? prisma.statutoryFiling.findMany({ where: { tenantId }, orderBy: { createdAt: "desc" }, take: 24, select: { id: true, type: true, fyStartYear: true, quarter: true, month: true, status: true, createdAt: true } }) : [],
    g.scopes.includes("REPORTS") ? prisma.employee.groupBy({ by: ["status"], where: { tenantId }, _count: true }) : [],
  ]);
  await audit(tenantId, { userId: null, label: `Accountant ${u.name} (${u.firm.name})` }, "VIEW", g.id, `${u.firm.name} viewed the payroll summary`);
  return { client: g.tenant.name, scopes: g.scopes, expiresAt: g.expiresAt, firm: u.firm.name, runs, filings, byStatus };
}
