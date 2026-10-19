/** Loads (or refreshes) the BOSS VMS demo data for Acme without reseeding everything: npx tsx scripts/seed-demo-visitors.ts */
import path from "node:path";
import { config as loadEnv } from "dotenv";
loadEnv({ path: path.resolve(__dirname, "../.env") });

async function main() {
  const { PrismaClient } = await import("@prisma/client");
  const { seedVisitors } = await import("../packages/db/prisma/seed/visitors");
  const prisma = new PrismaClient();
  try {
    const t = await prisma.tenant.findUniqueOrThrow({ where: { subdomain: "acme" } });
    console.log("Visitor demo data:", await seedVisitors(prisma, { tenantId: t.id }));
  } finally {
    await prisma.$disconnect();
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
