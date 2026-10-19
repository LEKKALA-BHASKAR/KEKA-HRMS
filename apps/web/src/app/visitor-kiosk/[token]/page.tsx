import type { Metadata } from "next";
import { prisma } from "@keka/db";
import { tenantForKiosk, vmsSettings, VISIT_PURPOSE_LABEL, DEFAULT_NDA } from "@keka/services";
import { throttled, clientIp } from "@/lib/throttle";
import { KioskApp } from "./kiosk";

export const metadata: Metadata = { title: "Visitor check-in", robots: { index: false, follow: false }, referrer: "no-referrer" };
export const dynamic = "force-dynamic";

/**
 * The lobby kiosk: a tablet at reception where visitors check themselves in
 * with their pass (typed, or its QR held up to the camera), register as a
 * walk-in and wait for their host's yes, or check out. Opened from the
 * address in Visitors › Settings; switching the kiosk off or issuing a new
 * address stops the old one at once.
 */
export default async function VisitorKioskPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const ip = (await clientIp()) ?? "unknown";
  const tenantId = throttled(`vkiosk-view|${ip}`, 120, 10 * 60_000) ? null : await tenantForKiosk(token);
  if (!tenantId) {
    return (
      <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 24, background: "var(--bg)" }}>
        <div className="card" style={{ maxWidth: 420, padding: 28, textAlign: "center" }}>
          <h1 style={{ fontSize: 22, margin: "0 0 8px" }}>Kiosk unavailable</h1>
          <p className="muted" style={{ margin: 0 }}>This kiosk address is not active. Please ask at reception.</p>
        </div>
      </main>
    );
  }
  const [tenant, settings] = await Promise.all([prisma.tenant.findUnique({ where: { id: tenantId }, select: { name: true } }), vmsSettings(tenantId)]);
  return (
    <KioskApp token={token} company={tenant?.name ?? ""} nda={settings.requireNda ? settings.ndaText ?? DEFAULT_NDA : null}
      purposes={Object.entries(VISIT_PURPOSE_LABEL).map(([value, label]) => ({ value, label }))} />
  );
}
