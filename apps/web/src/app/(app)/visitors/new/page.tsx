import Link from "next/link";
import { forbidden } from "next/navigation";
import { vmsSettings, VISIT_PURPOSE_LABEL } from "@keka/services";
import { requireViewer } from "@/lib/context";
import { PageHead, Card } from "@/components/ui";
import { visitorAccess, siteOptions, hostOptions } from "@/lib/visitors";
import { InviteForm } from "../_forms";

export const metadata = { title: "Register a visitor — BOSS-HR" };

/** The front desk registers a visit for any host — ahead of time, or a walk-in standing at the desk. */
export default async function NewVisitPage() {
  const viewer = await requireViewer();
  if (!visitorAccess(viewer).manage) forbidden();
  const [hosts, sites, settings] = await Promise.all([hostOptions(viewer.tenantId), siteOptions(viewer.tenantId), vmsSettings(viewer.tenantId)]);
  const today = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
  return (
    <div className="stack gap-4" style={{ maxWidth: 980 }}>
      <PageHead title="Register a visitor" subtitle="For a walk-in, tick “here now” to check them in straight away. Otherwise they get a pass by email."
        actions={<Link className="btn" href="/visitors">‹ Today</Link>} />
      <Card>
        <InviteForm desk hosts={hosts} sites={sites} today={today} defaultSite={null} defaultDuration={settings.defaultVisitMinutes}
          purposes={Object.entries(VISIT_PURPOSE_LABEL).map(([value, label]) => ({ value, label }))} />
      </Card>
    </div>
  );
}
