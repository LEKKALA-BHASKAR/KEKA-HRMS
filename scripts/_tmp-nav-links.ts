// Prints every nav, quick-action and New-menu link for a user, one per line.
import "./_test-bootstrap";
import { prisma } from "@keka/db";
async function main() {
  const { viewerForUser } = await import("/Users/bhaskarlekkala/KEKA/apps/web/src/lib/context");
  const { buildNav, quickActions, createActions } = await import("/Users/bhaskarlekkala/KEKA/apps/web/src/lib/nav");
  const email = process.argv[2];
  const user = await prisma.user.findFirstOrThrow({ where: { email } });
  const v = await viewerForUser(user.id);
  if (!v) throw new Error("no viewer");
  const nav = buildNav(v, { approvals: 0, leave: 0, attendance: 0, exits: 0, runs: 0, documents: 0, acks: 0, sheets: 0, notifications: 0 }, { hasExit: false, managesProject: false });
  const links = new Set<string>();
  for (const s of nav) { links.add(s.href); for (const t of s.tabs) links.add(t.href); }
  for (const q of quickActions(v)) links.add(q.href);
  for (const c of createActions(v)) links.add(c.href);
  for (const l of links) console.log(l);
  await prisma.$disconnect();
}
main();
