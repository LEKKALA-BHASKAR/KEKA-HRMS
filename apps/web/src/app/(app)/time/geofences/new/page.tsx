import Link from "next/link";
import { PERMISSIONS } from "@keka/rbac";
import { GEOFENCE_KIND_LABEL } from "@keka/services";
import { requireAuth } from "@/lib/context";
import { PageHead, Card } from "@/components/ui";
import { GeofenceEditor } from "../_forms";

export const metadata = { title: "New workplace — BOSS-HR" };

export default async function NewGeofencePage() {
  await requireAuth(PERMISSIONS.ATTENDANCE_MANAGE);
  const kinds = Object.entries(GEOFENCE_KIND_LABEL).map(([value, label]) => ({ value, label }));
  return (
    <div className="stack gap-4">
      <PageHead
        title="New workplace"
        subtitle="Place the workplace on the map and set how close employees must be to clock in. You can assign who it covers once it is saved."
        actions={<Link className="btn" href="/time/geofences">‹ Geo-fencing</Link>}
      />
      <Card>
        <GeofenceEditor kinds={kinds} />
      </Card>
    </div>
  );
}
