import { NextResponse } from "next/server";
import { resolveTimePolicy } from "@keka/services";
import { getViewer } from "@/lib/context";
import type { OfflineProfile } from "@/lib/offline-queue";

/**
 * GET /api/me/offline-profile — what this phone must remember to let the
 * signed-in person clock in when it has no connection: who they are and
 * what their attendance policy asks for. Fetched by the app shell after the
 * page loads and kept in the browser; nothing here is sensitive beyond the
 * person's own name.
 */
export const dynamic = "force-dynamic";

export async function GET() {
  const viewer = await getViewer();
  if (!viewer) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const policy = viewer.employee ? await resolveTimePolicy(viewer.employee.id, new Date()) : null;
  const profile: Omit<OfflineProfile, "savedAt"> = {
    userId: viewer.user.id,
    name: viewer.employee?.displayName ?? viewer.user.email,
    allowed: !!policy?.allowMobileClockIn,
    requireLocation: !!policy?.requireGeofence,
    requireSelfie: !!policy?.requireSelfie,
    requireComment: !!policy?.requireClockInComment,
  };
  return NextResponse.json(profile, { headers: { "Cache-Control": "private, no-store" } });
}
