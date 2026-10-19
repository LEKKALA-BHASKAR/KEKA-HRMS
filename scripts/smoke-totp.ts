/**
 * Authenticator-app sign-in codes end to end: set-up needs a correct first
 * code and shows recovery codes once; the secret is stored encrypted; sign-in
 * then asks for an app code; a code cannot be replayed; a recovery code works
 * exactly once; turning it off needs a current code; everything is audited.
 * Uses Meera; her account is put back as it was.
 */
import { signInAs, setTestSession, setTestHeaders, formData as fd, check, section, report } from "./_test-bootstrap";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const PASSWORD = "Keka@2026";

async function redirectOf(fn: () => Promise<unknown>): Promise<string | null> {
  try { await fn(); return null; } catch (err) {
    const d = (err as { digest?: string }).digest ?? "";
    if (!d.startsWith("NEXT_REDIRECT")) throw err;
    return d.split(";")[2] ?? null;
  }
}

async function main() {
  const sec = await import("../apps/web/src/app/actions/account-security");
  const auth = await import("../apps/web/src/app/actions/auth");
  const box = await import("../apps/web/src/lib/secret-box");
  const svc = await import("@keka/services");
  const user = await prisma.user.findFirstOrThrow({ where: { email: "meera.krishnan@acme.test" } });
  const before = { twoFactor: user.twoFactor, totpSecret: user.totpSecret, totpEnabledAt: user.totpEnabledAt, totpLastStep: user.totpLastStep, totpRecoveryHashes: user.totpRecoveryHashes };
  const since = new Date();
  const secretOf = async () => box.open((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).totpSecret!)!;
  const signIn = () => auth.signIn({}, fd({ email: "meera.krishnan@acme.test", password: PASSWORD, subdomain: "acme" }));

  console.log("\nAuthenticator-app sign-in codes\n" + "=".repeat(72));
  try {
    setTestHeaders({ "x-forwarded-for": "198.51.100.61" });
    section("Setting it up");
    await signInAs("meera.krishnan@acme.test");
    const started = await sec.startTotpAction({});
    const stored = (await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).totpSecret ?? "";
    check("Starting set-up stores a secret", started.ok === true && stored.length > 20);
    check("…encrypted, not as the base32 key the app shows", stored.startsWith("v1.") && !/^[A-Z2-7]{32}$/.test(stored));
    const secret = await secretOf();
    check("A wrong first code does not turn it on", (await sec.confirmTotpAction({}, fd({ code: "000000" }))).ok === false);
    const on = await sec.confirmTotpAction({}, fd({ code: svc.totpAt(secret, Date.now()) }));
    const recovery = typeof on.data?.recovery === "string" ? on.data.recovery.split(" ") : [];
    const u1 = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    check("The right code turns it on", on.ok === true && !!u1.totpEnabledAt && u1.twoFactor === "TOTP", on.message);
    check("…and shows ten recovery codes once", recovery.length === 10 && u1.totpRecoveryHashes.length === 10 && !u1.totpRecoveryHashes.includes(recovery[0]));

    section("Signing in");
    setTestSession(null);
    const toVerify = await redirectOf(signIn);
    check("The password now leads to the app-code step", toVerify === "/signin/verify", toVerify ?? "");
    check("A wrong app code is refused", !!(await auth.verifySecondFactor({}, fd({ code: "123456" }))).error);
    // The confirm step used the current 30-second step; the next code is the following one.
    const next = svc.totpAt(secret, Date.now() + 30_000);
    const done = await redirectOf(() => auth.verifySecondFactor({}, fd({ code: next })));
    check("The newest code completes sign-in", done === "/", done ?? "");
    setTestSession(null);
    await redirectOf(signIn);
    const replay = await auth.verifySecondFactor({}, fd({ code: next }));
    check("The same code cannot be used again", !!replay.error, replay.error ?? "");
    const viaRecovery = await redirectOf(() => auth.verifySecondFactor({}, fd({ code: recovery[0].toUpperCase() })));
    check("A recovery code signs in", viaRecovery === "/", viaRecovery ?? "");
    setTestSession(null);
    await redirectOf(signIn);
    check("…but only once", !!(await auth.verifySecondFactor({}, fd({ code: recovery[0] }))).error);
    check("Failed codes are recorded against the account", (await prisma.loginEvent.count({ where: { userId: user.id, outcome: "TOTP_FAILED", createdAt: { gte: since } } })) >= 2);

    section("Turning it off");
    await signInAs("meera.krishnan@acme.test");
    check("A wrong code does not turn it off", (await sec.disableTotpAction({}, fd({ code: "999999" }))).ok === false);
    const off = await sec.disableTotpAction({}, fd({ code: recovery[1] }));
    const u2 = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    check("A recovery code turns it off", off.ok === true && !u2.totpEnabledAt && !u2.totpSecret && u2.twoFactor === "NONE", off.message);
    check("Each change is in the audit log", (await prisma.auditLog.count({ where: { entityId: user.id, module: "AUTH", action: "UPDATE", createdAt: { gte: since }, summary: { contains: "authenticator" } } })) === 2);
  } finally {
    setTestHeaders({});
    await prisma.user.update({ where: { id: user.id }, data: before });
    await prisma.$disconnect();
  }
  report("authenticator codes");
}

main().catch((e) => { console.error(e); process.exit(1); });
