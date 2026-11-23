/**
 * ADP-style self-service action cards on Home: each problem in a person's
 * own records shows a card linking to the fix (most urgent first), the card
 * goes away when the problem does, and nobody sees another person's cards.
 * Everything changed is restored.
 */
import { signInAs, check, section, report } from "./_test-bootstrap";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const TAG = "Smoke cards";

async function main() {
  (globalThis as { React?: unknown }).React = await import("react");
  const { actionCards } = await import("../apps/web/src/lib/action-cards");
  const { viewerForUser } = await import("../apps/web/src/lib/context");
  const home = await import("../apps/web/src/app/(app)/page");
  const tenant = await prisma.tenant.findUniqueOrThrow({ where: { subdomain: "acme" } });
  const meeraU = await prisma.user.findFirstOrThrow({ where: { tenantId: tenant.id, email: "meera.krishnan@acme.test" } });
  const arjunU = await prisma.user.findFirstOrThrow({ where: { tenantId: tenant.id, email: "arjun.nair@acme.test" } });
  const meera = await prisma.employee.findFirstOrThrow({ where: { userId: meeraU.id } });
  const cards = async (userId: string) => actionCards((await viewerForUser(userId))!);
  const keys = async (userId: string) => (await cards(userId)).map((c) => c.key);

  const ist = new Date(Date.now() + 330 * 60_000);
  const yesterday = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() - 1));
  const existingRecord = await prisma.attendanceRecord.findUnique({ where: { employeeId_date: { employeeId: meera.id, date: yesterday } } });
  const primary = await prisma.employeeBankAccount.findFirst({ where: { employeeId: meera.id, isPrimary: true } });
  const pan = await prisma.employeeIdentity.findFirst({ where: { employeeId: meera.id, type: "PAN" } });
  let docId: string | null = null;

  console.log("\nAction cards\n" + "=".repeat(72));
  try {
    section("Problems become cards");
    if (existingRecord) await prisma.attendanceRecord.update({ where: { id: existingRecord.id }, data: { firstIn: new Date(yesterday.getTime() + 4 * 3_600_000), lastOut: null } });
    else await prisma.attendanceRecord.create({ data: { tenantId: tenant.id, employeeId: meera.id, date: yesterday, firstIn: new Date(yesterday.getTime() + 4 * 3_600_000), status: "PRESENT" } });
    check("A missed clock-out yesterday shows a card", (await keys(meeraU.id)).includes("missed-punch"));
    if (primary) await prisma.employeeBankAccount.update({ where: { id: primary.id }, data: { isPrimary: false } });
    if (pan) await prisma.employeeIdentity.delete({ where: { id: pan.id } });
    const doc = await prisma.orgDocument.create({ data: { tenantId: tenant.id, title: `${TAG} Code of conduct`, requireAck: true, isPublished: true } as never });
    docId = doc.id;
    const list = await cards(meeraU.id);
    const k = list.map((c) => c.key);
    check("No salary bank account shows a card", k.includes("bank"));
    check("A missing PAN shows a card (tax at 20%)", k.includes("pan") && /20%/.test(list.find((c) => c.key === "pan")?.detail ?? ""));
    check("A policy to acknowledge shows a card", k.includes("policies"));
    check("Each card links to its fix", list.every((c) => c.href.startsWith("/") && c.cta.length > 0));
    check("The most urgent come first", list.findIndex((c) => c.tone === "danger") < list.findIndex((c) => c.tone === "info"));
    const arjun = await prisma.employee.findFirstOrThrow({ where: { userId: arjunU.id } });
    const arjunMissed = await prisma.attendanceRecord.count({ where: { employeeId: arjun.id, date: { gte: new Date(yesterday.getTime() - 6 * 86_400_000), lte: yesterday }, firstIn: { not: null }, lastOut: null } });
    check("Someone else's missed clock-out is not on another person's cards", arjunMissed > 0 || !(await keys(arjunU.id)).includes("missed-punch"));
    await signInAs("meera.krishnan@acme.test");
    const tree = await home.default({ searchParams: Promise.resolve({}) });
    // Find the ActionCards element in the server-rendered tree and read the cards it was given.
    const seen = new Set<unknown>();
    const find = (n: unknown): Array<{ key: string }> | null => {
      if (!n || typeof n !== "object" || seen.has(n)) return null;
      seen.add(n);
      if (Array.isArray(n)) { for (const x of n) { const r = find(x); if (r) return r; } return null; }
      const props = (n as { props?: { cards?: Array<{ key: string }>; children?: unknown } }).props;
      if (props?.cards && Array.isArray(props.cards)) return props.cards;
      return props ? find(props.children) : null;
    };
    const shown = find(tree);
    check("Home shows them under 'Needs your attention'", !!shown && shown.some((c) => c.key === "missed-punch"));

    section("Fixed problems go away");
    const policiesBefore = Number((list.find((c) => c.key === "policies")?.title ?? "0").match(/^\d+/)?.[0] ?? 0);
    if (primary) await prisma.employeeBankAccount.update({ where: { id: primary.id }, data: { isPrimary: true } });
    await prisma.orgDocumentAck.create({ data: { documentId: doc.id, employeeId: meera.id } as never });
    const after = await keys(meeraU.id);
    check("Adding the bank account clears its card", !after.includes("bank"));
    const afterList = await cards(meeraU.id);
    const policiesAfter = Number((afterList.find((c) => c.key === "policies")?.title ?? "0").match(/^\d+/)?.[0] ?? 0);
    check("Acknowledging the policy takes it off the card", policiesAfter === policiesBefore - 1, `${policiesBefore} → ${policiesAfter}`);
  } finally {
    if (existingRecord) await prisma.attendanceRecord.update({ where: { id: existingRecord.id }, data: { firstIn: existingRecord.firstIn, lastOut: existingRecord.lastOut } });
    else await prisma.attendanceRecord.deleteMany({ where: { employeeId: meera.id, date: yesterday } });
    if (primary) await prisma.employeeBankAccount.update({ where: { id: primary.id }, data: { isPrimary: true } });
    if (pan) await prisma.employeeIdentity.create({ data: { ...pan } });
    if (docId) await prisma.orgDocument.delete({ where: { id: docId } });
    await prisma.$disconnect();
  }
  report("action cards");
}

main().catch((e) => { console.error(e); process.exit(1); });
