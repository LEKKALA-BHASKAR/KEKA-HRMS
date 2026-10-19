import { forbidden } from "next/navigation";
import { vmsSettings, DEFAULT_NDA } from "@keka/services";
import { requireViewer } from "@/lib/context";
import { PageHead, Card } from "@/components/ui";
import { visitorAccess, kioskUrl } from "@/lib/visitors";
import { SettingsForm, KioskControls } from "../_forms";

export const metadata = { title: "Visitor settings — BOSS-HR" };

export default async function VisitorSettingsPage() {
  const viewer = await requireViewer();
  if (!visitorAccess(viewer).settings) forbidden();
  const st = await vmsSettings(viewer.tenantId);
  return (
    <div className="stack gap-4" style={{ maxWidth: 980 }}>
      <PageHead title="Visitor settings" subtitle="How visits work at your company: agreements, ID checks, walk-ins, badges and how long records are kept" />
      <Card title="Lobby kiosk" description="A tablet at reception where visitors check themselves in with their pass, register as a walk-in, or check out.">
        {st.kioskToken ? (
          <div className="stack gap-2">
            <div className="text-sm">Open this address on the lobby tablet and add it to the home screen:</div>
            <div className="mono text-sm" style={{ padding: "8px 12px", background: "var(--surface-sunken)", borderRadius: 8, wordBreak: "break-all" }}>{kioskUrl(viewer, st.kioskToken)}</div>
            <div className="text-xs muted">Anyone with the address can use the kiosk, so keep it on the tablet. Issue a new one if it leaks.</div>
            <KioskControls enabled />
          </div>
        ) : <KioskControls enabled={false} />}
      </Card>
      <Card title="Rules">
        <SettingsForm s={{ ...st, ndaText: st.ndaText ?? DEFAULT_NDA }} />
      </Card>
    </div>
  );
}
