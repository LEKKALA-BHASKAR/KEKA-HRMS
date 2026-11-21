import { redirect } from "next/navigation";
import { prisma } from "@keka/db";
import { PERMISSIONS } from "@keka/rbac";
import { suggestions as askSuggestions, themeCss, pushPublicKey } from "@keka/services";
import { requireViewer, can } from "@/lib/context";
import { AppShell } from "@/components/shell";
import { buildNav, quickActions, createActions, settingsLink } from "@/lib/nav";
import { NavProgress } from "@/components/nav-progress";
import { EmergencyBanner } from "@/components/emergency-banner";
import { Suspense } from "react";
import { brandingForViewer, appearanceCss } from "@/lib/core2";
import { navOptions } from "@/lib/nav-counts";

const P = PERMISSIONS;

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const viewer = await requireViewer();
  // An expired or administrator-reset password must be changed before anything else.
  if (viewer.user.mustChangePassword) redirect("/account/password?required=1");

  // The navigation is assembled from permissions, so a viewer never sees a
  // link to something they cannot open.
  // Badge counts arrive later from /api/me/nav-counts, so they never slow a page down.
  const NO_COUNTS = { approvals: 0, leave: 0, attendance: 0, exits: 0, runs: 0, documents: 0, acks: 0, sheets: 0, notifications: 0 };
  const [opts, brand, pref] = await Promise.all([
    navOptions(viewer), brandingForViewer(viewer), prisma.userPreference.findUnique({ where: { userId: viewer.user.id } }),
  ]);
  const sections = buildNav(viewer, NO_COUNTS, opts);

  const name = viewer.employee?.displayName ?? viewer.user.email;
  // Their colour theme (a company brand colour applies only when they haven't picked one),
  // then their accessibility choices on top.
  const theme = pref?.theme ?? null;
  const css = appearanceCss(theme ? null : brand, pref);
  return (
    <>
      <style id="boss-theme">{themeCss(theme)}</style>
      {css ? <style data-appearance="">{css}</style> : null}
      <Suspense fallback={null}><NavProgress /></Suspense>
      <AppShell
        sections={sections}
        company={brand?.portalTitle ?? viewer.tenant.name}
        actions={quickActions(viewer)}
        creates={createActions(viewer)}
        settingsHref={settingsLink(viewer)}
        theme={theme}
        pushKey={pushPublicKey()}
        askSuggestions={askSuggestions({
          employee: !!viewer.employee, manager: viewer.allReportIds.size > 0,
          desk: can(viewer, P.VISITOR_VIEW) || can(viewer, P.VISITOR_MANAGE), hr: can(viewer, P.EMPLOYEE_VIEW_ALL),
        })}
        user={{
          id: viewer.user.id, name, email: viewer.user.email, roles: viewer.roleNames, title: viewer.employee?.jobTitleName ?? null,
          employeeId: viewer.employee?.id ?? null, photoUrl: viewer.employee?.photoUrl ?? null,
        }}
      >
        <EmergencyBanner viewer={viewer} />
        {children}
      </AppShell>
    </>
  );
}
