import { forbidden } from "next/navigation";
import { prisma } from "@keka/db";
import { istDate } from "@keka/services";
import { requireViewer } from "@/lib/context";
import { PageHead, Card, Badge } from "@/components/ui";
import { visitorAccess } from "@/lib/visitors";
import { WatchlistForm, WatchToggle } from "../_forms";

export const metadata = { title: "Watchlist — BOSS-HR" };

/**
 * People security should know about. Every invitation, kiosk walk-in and
 * check-in is matched against this list by mobile, email, or name (told
 * apart by the ID's last four); a BLOCK refuses entry, an ALERT lets them
 * in, and both notify the front desk at once.
 */
export default async function WatchlistPage() {
  const viewer = await requireViewer();
  const access = visitorAccess(viewer);
  if (!access.settings) forbidden();
  const rows = await prisma.visitorWatchlist.findMany({ where: { tenantId: viewer.tenantId }, orderBy: [{ active: "desc" }, { createdAt: "desc" }] });
  return (
    <div className="stack gap-4">
      <PageHead title="Watchlist" subtitle="Checked at every invitation, walk-in and check-in. Matches alert the front desk immediately." />
      <Card title="Add a person"><WatchlistForm /></Card>
      <div className="card table-wrap">
        <table className="data">
          <thead><tr><th>Name</th><th>Identifiers</th><th>On a match</th><th>Reason</th><th>Added</th><th /></tr></thead>
          <tbody>
            {rows.length === 0 ? <tr><td colSpan={6} className="muted" style={{ padding: 24, textAlign: "center" }}>Nobody is on the watchlist.</td></tr> : rows.map((w) => (
              <tr key={w.id} style={w.active ? undefined : { opacity: 0.55 }}>
                <td className="strong">{w.fullName}{w.company ? <div className="text-xs muted">{w.company}</div> : null}</td>
                <td className="text-sm">{[w.phone ? `+91 ${w.phone}` : null, w.email, w.idLast4 ? `ID …${w.idLast4}` : null].filter(Boolean).join(" · ") || "Name only"}</td>
                <td>{w.action === "BLOCK" ? <Badge tone="danger">Refuse entry</Badge> : <Badge tone="warning">Alert only</Badge>}{w.active ? null : <div className="text-xs muted">Paused</div>}</td>
                <td className="text-sm">{w.reason}</td>
                <td className="text-sm">{istDate(w.createdAt)}</td>
                <td><WatchToggle id={w.id} active={w.active} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
