/**
 * The shell's badge counts and personal colour themes: counts come from
 * /api/me/nav-counts for the signed-in viewer only, and the Inbox badge is
 * exactly what Take Action lists; a theme is saved per person, only valid
 * presets or #rrggbb colours are accepted (nothing that could inject CSS),
 * and "reset" goes back to the default.
 */
import { signInAs, setTestSession, check, section, report } from "./_test-bootstrap";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  (globalThis as { React?: unknown }).React = await import("react");
  const route = await import("../apps/web/src/app/api/me/nav-counts/route");
  const { saveThemeAction } = await import("../apps/web/src/app/actions/theme");
  const { takeActionSources } = await import("../apps/web/src/app/(app)/inbox/_take/registry");
  const { viewerForUser } = await import("../apps/web/src/lib/context");
  const meera = await prisma.user.findFirstOrThrow({ where: { email: "meera.krishnan@acme.test" } });
  const before = await prisma.userPreference.findUnique({ where: { userId: meera.id }, select: { theme: true } });

  console.log("\nShell: badge counts and colour themes\n" + "=".repeat(72));
  try {
    section("Badge counts");
    setTestSession(null);
    check("Signed out, the counts are refused", (await route.GET()).status === 401);
    const vikram = await prisma.user.findFirstOrThrow({ where: { email: "vikram.menon@acme.test" } });
    await signInAs("vikram.menon@acme.test");
    const res = await route.GET();
    const body = await res.json() as { sections: Record<string, number>; tabs: Record<string, number>; notifications: number };
    const v = await viewerForUser(vikram.id);
    const sources = v ? await takeActionSources(v) : [];
    const expected = (await Promise.all(sources.map((s) => s.count()))).reduce((a, n) => a + n, 0);
    check("The Inbox badge is what Take Action lists", res.status === 200 && (body.sections.inbox ?? 0) === expected, `${body.sections.inbox} vs ${expected}`);
    const unread = await prisma.notification.count({ where: { userId: vikram.id, readAt: null } });
    check("…and the bell is the unread notifications", body.notifications === unread, `${body.notifications} vs ${unread}`);
    check("The answer is private and never cached", res.headers.get("cache-control")?.includes("no-store") === true);

    section("Colour themes");
    await signInAs("meera.krishnan@acme.test");
    const ocean = await saveThemeAction("ocean");
    check("A preset is saved for this person", ocean.ok && (await prisma.userPreference.findUniqueOrThrow({ where: { userId: meera.id } })).theme === "ocean");
    const custom = await saveThemeAction("custom:#1A73E8");
    check("Any colour of their own is saved", custom.ok && (await prisma.userPreference.findUniqueOrThrow({ where: { userId: meera.id } })).theme === "custom:#1a73e8");
    for (const bad of ["custom:red", "custom:#12ab9f;}body{display:none}", "</style><script>alert(1)</script>", "javascript:alert(1)"]) {
      check(`Refused: ${bad.slice(0, 32)}`, (await saveThemeAction(bad)).ok === false);
    }
    check("…and the saved theme is unchanged by refusals", (await prisma.userPreference.findUniqueOrThrow({ where: { userId: meera.id } })).theme === "custom:#1a73e8");
    const reset = await saveThemeAction("");
    check("Reset goes back to the default", reset.ok && (await prisma.userPreference.findUniqueOrThrow({ where: { userId: meera.id } })).theme === null);
    check("Another person's theme is untouched", (await prisma.userPreference.findUnique({ where: { userId: vikram.id } }))?.theme !== "ocean");
  } finally {
    if (before) await prisma.userPreference.update({ where: { userId: meera.id }, data: { theme: before.theme } });
    await prisma.$disconnect();
  }
  report("shell");
}

main().catch((e) => { console.error(e); process.exit(1); });
