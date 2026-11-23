import Link from "next/link";
import { forbidden } from "next/navigation";
import { prisma, type Prisma } from "@keka/db";
import { margin } from "@keka/services";
import { requireViewer } from "@/lib/context";
import { PageHead, Card, Empty, Badge } from "@/components/ui";
import { staffingAccess, inr, ymd, label } from "@/lib/staffing";

export const metadata = { title: "Placements — BOSS-HR" };

const TONE: Record<string, "success" | "warning" | "neutral" | "info" | "danger"> = { PENDING: "warning", APPROVED: "info", ACTIVE: "success", ENDED: "neutral", CANCELLED: "danger" };
const STATUSES = ["PENDING", "APPROVED", "ACTIVE", "ENDED", "CANCELLED"];

/** Staffing › Placements: who is placed where, at what rates and margin. */
export default async function PlacementsPage({ searchParams }: { searchParams: Promise<{ status?: string; client?: string }> }) {
  const viewer = await requireViewer();
  const access = staffingAccess(viewer);
  if (!access.view) forbidden();
  const sp = await searchParams;
  const where: Prisma.StaffingPlacementWhereInput = {
    tenantId: viewer.tenantId,
    ...(sp.status && STATUSES.includes(sp.status) ? { status: sp.status as "ACTIVE" } : {}),
    ...(sp.client ? { clientId: sp.client } : {}),
  };
  const [rows, clients] = await Promise.all([
    prisma.staffingPlacement.findMany({ where, orderBy: [{ status: "asc" }, { startDate: "desc" }], take: 300, include: { candidate: { select: { firstName: true, lastName: true } }, client: { select: { name: true } }, jobOrder: { select: { title: true } } } }),
    prisma.client.findMany({ where: { tenantId: viewer.tenantId }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  return (
    <div className="stack gap-4">
      <PageHead title="Placements" subtitle={`${rows.length} shown`} />
      <form className="row gap-2 wrap">
        <select name="status" className="select" defaultValue={sp.status ?? ""} aria-label="Status"><option value="">Any status</option>{STATUSES.map((s) => <option key={s} value={s}>{label(s)}</option>)}</select>
        <select name="client" className="select" defaultValue={sp.client ?? ""} aria-label="Client"><option value="">Any client</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        <button className="btn" type="submit">Filter</button>
      </form>
      <Card tight>
        {rows.length ? (
          <div className="table-wrap"><table className="data">
            <thead><tr><th>Placement</th><th>Temp / hire</th><th>Client · role</th><th>Status</th><th>Dates</th>{access.finance ? <><th className="num">Pay / bill</th><th className="num">Margin</th></> : null}</tr></thead>
            <tbody>
              {rows.map((p) => {
                const m = p.type === "PERMANENT" ? null : margin({ payRate: Number(p.payRate), billRate: Number(p.billRate), burdenPct: Number(p.burdenPct), otherCost: Number(p.otherCost) });
                return (
                  <tr key={p.id}>
                    <td><Link className="strong" href={`/staffing/placements/${p.id}`}>{p.number}</Link><div className="text-xs muted">{label(p.type)}</div></td>
                    <td>{p.candidate.firstName} {p.candidate.lastName}</td>
                    <td>{p.client.name}<div className="text-xs muted">{p.jobOrder.title}</div></td>
                    <td><Badge tone={TONE[p.status]}>{label(p.status)}</Badge></td>
                    <td className="muted">{ymd(p.startDate)} → {ymd(p.endDate)}</td>
                    {access.finance ? <>
                      <td className="num">{p.type === "PERMANENT" ? `${Number(p.feePct)}% of ${inr(Number(p.salary))}` : `${inr(Number(p.payRate))} / ${inr(Number(p.billRate))}`}</td>
                      <td className="num" style={m && (m.marginPct ?? 0) < 0 ? { color: "var(--danger)" } : undefined}>{m ? `${m.marginPct ?? "—"}%` : "—"}</td>
                    </> : null}
                  </tr>
                );
              })}
            </tbody>
          </table></div>
        ) : <Empty title="No placements">Place a candidate from a job order's submissions.</Empty>}
      </Card>
    </div>
  );
}
