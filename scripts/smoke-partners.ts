/**
 * Accountant (partner) access end to end — Gusto Pro for BOSS HR:
 * - only an admin with PARTNER_ACCESS_MANAGE can give a firm access, and
 *   not to someone who already has a company login;
 * - a new accountant gets a one-time invite to set a strong password;
 * - the accountant's portal lists every client that granted the firm
 *   access (two companies here), read-only and within the scopes given;
 * - each view is written to the client's audit log;
 * - revoking or expiring access hides the client at once;
 * - wrong passwords are refused the same way as unknown accounts and lock
 *   the account after five tries;
 * - a partner session is not a company session.
 * Everything created is removed at the end.
 */
import { signInAs, setTestSession, testCookie, formData as fd, check, section, report } from "./_test-bootstrap";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const EMAIL = "ca.partner@smoke-partner.example";
const FIRM = "Smoke & Co Chartered Accountants";

async function redirected(fn: () => Promise<unknown>): Promise<string | null> {
  try { await fn(); return null; } catch (e) { const d = (e as { digest?: string }).digest ?? ""; if (!d.startsWith("NEXT_REDIRECT")) throw e; return d.split(";")[2] ?? null; }
}
async function notFoundThrown(fn: () => Promise<unknown>) {
  try { await fn(); return false; } catch (e) { return /HTTP_ERROR_FALLBACK;404|NEXT_NOT_FOUND/.test((e as { digest?: string }).digest ?? (e as Error).message); }
}

async function main() {
  (globalThis as { React?: unknown }).React = await import("react");
  const grant = await import("../apps/web/src/app/actions/partners");
  const portal = await import("../apps/web/src/app/partner/actions");
  const home = await import("../apps/web/src/app/partner/page");
  const client = await import("../apps/web/src/app/partner/clients/[tenantId]/page");
  const admin = await import("../apps/web/src/app/(app)/admin/accountants/page");
  const appHome = await import("../apps/web/src/app/(app)/page");
  const svc = await import("@keka/services");

  const acme = await prisma.tenant.findUniqueOrThrow({ where: { subdomain: "acme" } });
  const since = new Date();
  const cleanup = async () => {
    await prisma.partnerFirm.deleteMany({ where: { users: { some: { email: EMAIL } } } });
    await prisma.partnerFirm.deleteMany({ where: { name: FIRM } });
    await prisma.tenant.deleteMany({ where: { subdomain: { in: ["partner-client-smoke", "partner-stranger-smoke"] } } });
  };
  await cleanup();
  const other = await prisma.tenant.create({ data: { subdomain: "partner-client-smoke", name: "Second Client Pvt Ltd" } });

  console.log("\nAccountant access\n" + "=".repeat(72));
  try {
    section("Giving a firm access");
    await signInAs("meera.krishnan@acme.test");
    check("An employee cannot give access", (await grant.grantPartnerAction({}, fd({ email: EMAIL, firmName: FIRM, name: "Priya CA", scopes: "PAYROLL" }))).ok === false);
    await signInAs("vikram.menon@acme.test");
    check("Scopes are required", (await grant.grantPartnerAction({}, fd({ email: EMAIL, firmName: FIRM, name: "Priya CA" }))).ok === false);
    check("A company user cannot be made an outside accountant", (await grant.grantPartnerAction({}, fd({ email: "meera.krishnan@acme.test", firmName: FIRM, name: "x", scopes: "PAYROLL" }))).ok === false);
    const f = new FormData();
    for (const [k, v] of Object.entries({ email: EMAIL, firmName: FIRM, name: "Priya CA", days: "90" })) f.set(k, v);
    f.append("scopes", "PAYROLL"); f.append("scopes", "FILINGS");
    const given = await grant.grantPartnerAction({}, f);
    check("An admin gives a new firm 90 days of payroll and filings access", given.ok === true, given.message);
    const pu = await prisma.partnerUser.findUniqueOrThrow({ where: { email: EMAIL }, include: { firm: true } });
    const mail = await prisma.emailOutbox.findFirst({ where: { toAddress: EMAIL, createdAt: { gte: since } } });
    check("The accountant is emailed a one-time link to set a password", !!pu.inviteToken && !!mail?.textBody.includes(`/partner/invite/${pu.inviteToken}`));
    const access = await prisma.partnerClientAccess.findFirstOrThrow({ where: { firmId: pu.firmId, tenantId: acme.id } });
    check("…with an end date", !!access.expiresAt && Math.round((access.expiresAt.getTime() - Date.now()) / 86_400_000) === 90);
    let adminOpens = true;
    try { await admin.default(); } catch { adminOpens = false; }
    check("The admin's Accountant access page opens", adminOpens);

    section("The accountant's first sign-in");
    setTestSession(null);
    check("A weak password is refused", (await portal.partnerAcceptAction({}, fd({ token: pu.inviteToken!, password: "short", confirm: "short" }))).ok === false);
    check("Mismatched passwords are refused", (await portal.partnerAcceptAction({}, fd({ token: pu.inviteToken!, password: "Str0ng!Passw0rd", confirm: "Different!1" }))).ok === false);
    const to = await redirected(() => portal.partnerAcceptAction({}, fd({ token: pu.inviteToken!, password: "Str0ng!Passw0rd", confirm: "Str0ng!Passw0rd" })));
    check("Setting a strong password signs them in to the portal", to === "/partner" && !!testCookie("boss_partner"));
    check("The invite link cannot be used again", (await portal.partnerAcceptAction({}, fd({ token: pu.inviteToken!, password: "An0ther!Passw0rd", confirm: "An0ther!Passw0rd" }))).ok === false);

    section("Many clients, one portal");
    await svc.grantPartnerAccess(other.id, { firmName: "", email: EMAIL, name: "", scopes: ["REPORTS"], days: null }, { userId: "x" }).catch(() => null);
    const clients = await svc.partnerClients(pu.id);
    check("A second company grants the same firm; the portal shows both", clients.length === 2 && clients.some((c) => c.name === acme.name) && clients.some((c) => c.name === "Second Client Pvt Ltd"), clients.map((c) => c.name).join(", "));
    const ac = clients.find((c) => c.tenantId === acme.id)!;
    check("Acme's card shows headcount, last payroll and what needs attention", ac.headcount > 0 && !!ac.lastRun && ac.openRuns >= 0);
    const sc = clients.find((c) => c.tenantId === other.id)!;
    check("Without the payroll scope, no payroll figures are shown", sc.lastRun === null && sc.openRuns === 0);
    await home.default();
    const viewsBefore = await prisma.auditLog.count({ where: { tenantId: acme.id, module: "PARTNER", action: "VIEW" } });
    const detail = await svc.partnerClientDetail(pu.id, acme.id);
    check("The client page shows payroll by month and filings", !!detail && detail.runs.length > 0 && Array.isArray(detail.filings) && detail.byStatus.length === 0);
    check("…and the view is logged in the client's audit log", (await prisma.auditLog.count({ where: { tenantId: acme.id, module: "PARTNER", action: "VIEW" } })) === viewsBefore + 1);
    await client.default({ params: Promise.resolve({ tenantId: acme.id }) });
    const stranger = await prisma.tenant.create({ data: { subdomain: "partner-stranger-smoke", name: "Never Granted Ltd" } });
    check("A company that never granted access is not found", await notFoundThrown(() => client.default({ params: Promise.resolve({ tenantId: stranger.id }) })));
    await prisma.tenant.delete({ where: { id: stranger.id } });

    section("A partner session is not a company session");
    const appTo = await redirected(() => appHome.default({ searchParams: Promise.resolve({}) }));
    check("With only a partner session, company pages send you to sign in", !!appTo && /signin/.test(appTo), appTo ?? "");

    section("Revoking and expiry");
    await signInAs("vikram.menon@acme.test");
    check("The admin revokes the firm", (await grant.revokePartnerAction({}, fd({ id: access.id }))).ok === true);
    check("Acme disappears from the portal at once", !(await svc.partnerClients(pu.id)).some((c) => c.tenantId === acme.id));
    check("…and its page is not found", await notFoundThrown(() => client.default({ params: Promise.resolve({ tenantId: acme.id }) })));
    await prisma.partnerClientAccess.updateMany({ where: { firmId: pu.firmId, tenantId: other.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    check("Expired access hides the other client too", (await svc.partnerClients(pu.id)).length === 0);

    section("Sign-in protection");
    setTestSession(null);
    const unknown = await portal.partnerSignInAction({}, fd({ email: "nobody@smoke-partner.example", password: "Whatever!1234" }));
    const wrong = await portal.partnerSignInAction({}, fd({ email: EMAIL, password: "Wrong!Passw0rd" }));
    check("A wrong password and an unknown account get the same answer", wrong.ok === false && wrong.message === unknown.message);
    for (let i = 0; i < 4; i++) await portal.partnerSignInAction({}, fd({ email: EMAIL, password: "Wrong!Passw0rd" }));
    const locked = await portal.partnerSignInAction({}, fd({ email: EMAIL, password: "Str0ng!Passw0rd" }));
    check("Five wrong passwords lock the account, even against the right one", locked.ok === false && /Too many/.test(locked.message ?? ""), locked.message);
    await prisma.partnerUser.update({ where: { id: pu.id }, data: { lockedUntil: null } });
    check("The right password works once unlocked", (await redirected(() => portal.partnerSignInAction({}, fd({ email: EMAIL, password: "Str0ng!Passw0rd" })))) === "/partner");
    check("Signing out ends the partner session", (await redirected(() => portal.partnerSignOutAction())) === "/partner/signin");
  } finally {
    await prisma.emailOutbox.deleteMany({ where: { toAddress: EMAIL } });
    await cleanup();
    await prisma.$disconnect();
  }
  report("accountant access");
}

main().catch((e) => { console.error(e); process.exit(1); });
