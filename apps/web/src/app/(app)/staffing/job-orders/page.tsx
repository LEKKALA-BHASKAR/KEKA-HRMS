import Link from "next/link";
import { forbidden } from "next/navigation";
import { prisma, type Prisma } from "@keka/db";
import { requireViewer } from "@/lib/context";
import { PageHead, Card, Empty, Badge } from "@/components/ui";
import { staffingAccess, inr, ymd, label } from "@/lib/staffing";

export const metadata = { title: "Job orders — BOSS-HR" };

const TONE: Record<string, "success" | "warning" | "neutral" | "info"> = { OPEN: "success", ON_HOLD: "warning", FILLED: "info", CLOSED: "neutral" };

/** Staffing › Job orders: every client request, filterable by status, type and client. */
export default async function JobOrdersPage({ searchParams }: { searchParams: Promise<{ status?: string; type?: string; client?: string; q?: string }> }) {
  const viewer = await requireViewer();
  const access = staffingAccess(viewer);
  if (!access.view) forbidden();
  const sp = await searchParams;
  const where: Prisma.StaffingJobOrderWhereInput = {
    tenantId: viewer.tenantId,
    ...(sp.status && ["OPEN", "ON_HOLD", "FILLED", "CLOSED"].includes(sp.status) ? { status: sp.status as "OPEN" } : {}),
    ...(sp.type && ["TEMP", "CONTRACT", "PERMANENT"].includes(sp.type) ? { type: sp.type as "TEMP" } : {}),
    ...(sp.client ? { clientId: sp.client } : {}),
    ...(sp.q ? { OR: [{ title: { contains: sp.q, mode: "insensitive" } }, { number: { contains: sp.q, mode: "insensitive" } }] } : {}),
  };
  const [orders, clients] = await Promise.all([
    prisma.staffingJobOrder.findMany({
      where, orderBy: { createdAt: "desc" }, take: 200,
      include: { client: { select: { name: true } }, _count: { select: { submissions: true, placements: { where: { status: { in: ["APPROVED", "ACTIVE", "ENDED"] } } } } } },
    }),
    prisma.client.findMany({ where: { tenantId: viewer.tenantId, isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  return (
    <div className="stack gap-4">
      <PageHead title="Job orders" subtitle={`${orders.length} shown`} actions={access.manage ? <Link className="btn primary" href="/staffing/job-orders/new">New job order</Link> : null} />
      <form className="row gap-2 wrap">
        <input name="q" className="input" placeholder="Title or JO number" defaultValue={sp.q ?? ""} aria-label="Search" />
        <select name="status" className="select" defaultValue={sp.status ?? ""} aria-label="Status"><option value="">Any status</option>{["OPEN", "ON_HOLD", "FILLED", "CLOSED"].map((s) => <option key={s} value={s}>{label(s)}</option>)}</select>
        <select name="type" className="select" defaultValue={sp.type ?? ""} aria-label="Type"><option value="">Any type</option>{["TEMP", "CONTRACT", "PERMANENT"].map((s) => <option key={s} value={s}>{label(s)}</option>)}</select>
        <select name="client" className="select" defaultValue={sp.client ?? ""} aria-label="Client"><option value="">Any client</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        <button className="btn" type="submit">Filter</button>
      </form>
      <Card tight>
        {orders.length ? (
          <div className="table-wrap">
            <table className="data">
              <thead><tr><th>Job order</th><th>Client</th><th>Type</th><th>Status</th><th className="num">Openings</th><th className="num">Submitted</th><th className="num">Placed</th><th>Start</th>{access.finance ? <th className="num">Bill / pay</th> : null}</tr></thead>
              <tbody>
                {orders.map((o) => (
                  <tr key={o.id}>
                    <td><Link href={`/staffing/job-orders/${o.id}`} className="strong">{o.number}</Link> <span className="muted">{o.title}</span></td>
                    <td>{o.client.name}</td>
                    <td>{label(o.type)}</td>
                    <td><Badge tone={TONE[o.status]}>{label(o.status)}</Badge></td>
                    <td className="num">{o.openings}</td>
                    <td className="num">{o._count.submissions}</td>
                    <td className="num">{o._count.placements}</td>
                    <td>{ymd(o.startDate)}</td>
                    {access.finance ? <td className="num">{o.type === "PERMANENT" ? `${Number(o.feePct ?? 0)}% fee` : `${inr(Number(o.billRate ?? 0))} / ${inr(Number(o.payRate ?? 0))}`}</td> : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Empty title="No job orders">Create one from a client's request, or convert a won opportunity.</Empty>}
      </Card>
    </div>
  );
}
