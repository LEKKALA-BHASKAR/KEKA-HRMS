import { NextResponse } from "next/server";
import { getViewer } from "@/lib/context";
import { navCounts } from "@/lib/nav-counts";

/** GET /api/me/nav-counts — the signed-in viewer's badge counts, fetched by the app shell after the page loads. */
export const dynamic = "force-dynamic";

export async function GET() {
  const viewer = await getViewer();
  if (!viewer) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  return NextResponse.json(await navCounts(viewer), { headers: { "Cache-Control": "private, no-store" } });
}
