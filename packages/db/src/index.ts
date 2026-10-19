import { PrismaClient } from "@prisma/client";

// A single client per process. Next.js dev reloads modules on every edit, so
// without this the connection pool is exhausted within a few saves.
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

// The cast keeps the client typed as plain PrismaClient. Without it TypeScript
// structurally compares PrismaClient<{ log }> with PrismaClient for the `??`,
// which on a schema this size costs minutes and gigabytes of heap per typecheck.
function createClient(): PrismaClient {
  const base = process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"];
  // PRISMA_SLOW_MS=<n> prints every query that takes n ms or more (0 prints all),
  // stamped with the wall clock so a crawler can attribute queries to the page
  // it was loading. Parameters can carry personal data, so they are printed only
  // with PRISMA_SLOW_PARAMS=1. Off unless set; never set it in production.
  const raw = process.env.PRISMA_SLOW_MS;
  const slowMs = raw === undefined || raw === "" ? NaN : Number(raw);
  if (!Number.isFinite(slowMs)) return new PrismaClient({ log: base as never }) as unknown as PrismaClient;

  const client = new PrismaClient({ log: [...base, { emit: "event", level: "query" }] as never });
  const withParams = process.env.PRISMA_SLOW_PARAMS === "1";
  (client as unknown as { $on(event: "query", cb: (e: { duration: number; query: string; params: string }) => void): void })
    .$on("query", (e) => {
      if (e.duration < slowMs) return;
      process.stderr.write(`[sql] ${Date.now()} ${e.duration}ms ${e.query.replace(/\s+/g, " ")}${withParams ? ` -- ${e.params}` : ""}\n`);
    });
  return client as unknown as PrismaClient;
}

export const prisma: PrismaClient = globalForPrisma.prisma ?? createClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;

export * from "@prisma/client";
export { Prisma } from "@prisma/client";
