import Link from "next/link";
import { forbidden } from "next/navigation";
import { prisma, type Prisma } from "@keka/db";
import { requireViewer } from "@/lib/context";
import { PageHead, Card, Empty, Badge } from "@/components/ui";
import { staffingAccess, inr, ymd, label } from "@/lib/staffing";
import { SubmitTimesheetButton, ApproveOnBehalf } from "../_forms";

export const metadata = { title: "Staffing timesheets — BOSS-HR" };

const STATUSES = ["DRAFT", "SUBMITTED", "APPROVED", "REJECTED", "INVOICED"];
const TONE: Record<string, "success" | "warning" | "danger" | "neutral" | "info"> = { DRAFT: "neutral", SUBMITTED: "warning", APPROVED: "success", REJECTED: "danger", INVOICED: "info" };

/** Staffing › Timesheets: every temp's weeks — drafts to send, weeks waiting on clients, rejections to fix. */
export default async function StaffTimesheetsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const viewer = await requireViewer();
  const access = staffingAccess(viewer);
  if (!access.view) forbidden();
  const sp = await searchParams;
  const status = sp.status && STATUSES.includes(sp.status) ? sp.status : "SUBMITTED";
  const where: Prisma.StaffingTimesheetWhereInput = { tenantId: viewer.tenantId, status: status as "SUBMITTED" };
  const [rows, counts] = await Promise.all([
    prisma.staffingTimesheet.findMany({ where, orderBy: { weekStart: "desc" }, take: 300, include: { placement: { select: { id: true, number: true, candidate: { select: { firstName: true, lastName: true } }, client: { select: { name: true } }, approverContact: { select: { name: true } } } } } }),
    prisma.staffingTimesheet.groupBy({ by: ["status"], where: { tenantId: viewer.tenantId }, _count: true }),
  ]);
  const count = (s: string) => counts.find((c) => c.status === s)?._count ?? 0;
  return (
    <div className="stack gap-4">
      <PageHead title="Timesheets" subtitle="Weekly time for temps and contractors, approved by the client" />
      <div className="tabs">
        {STATUSES.map((s) => <Link key={s} href={`/staffing/timesheets?status=${s}`} className={`tab${s === status ? " active" : ""}`}>{label(s)} ({count(s)})</Link>)}
      </div>
      <Card tight>
        {rows.length ? (
          <div className="table-wrap"><table className="data">
            <thead><tr><th>Week</th><th>Temp</th><th>Client · approver</th><th className="num">Total</th>{access.finance ? <th className="num">Bill</th> : null}<th>Status</th><th /></tr></thead>
            <tbody>
              {rows.map((t) => (
                <tr key={t.id}>
                  <td>{ymd(t.weekStart)}</td>
                  <td><Link href={`/staffing/placements/${t.placement.id}`} className="strong">{t.placement.candidate.firstName} {t.placement.candidate.lastName}</Link><div className="text-xs muted">{t.placement.number}</div></td>
                  <td>{t.placement.client.name}<div className="text-xs muted">{t.placement.approverContact?.name ?? "—"}</div></td>
                  <td className="num">{Number(t.units)}{Number(t.overtimeUnits) ? <span className="muted"> ({Number(t.overtimeUnits)} OT)</span> : null}</td>
                  {access.finance ? <td className="num">{inr(Number(t.billAmount))}</td> : null}
                  <td><Badge tone={TONE[t.status]}>{label(t.status)}</Badge>{t.rejectReason ? <div className="text-xs" style={{ color: "var(--danger)" }}>{t.rejectReason}</div> : null}</td>
                  <td>{access.manage && ["DRAFT", "REJECTED"].includes(t.status) ? <SubmitTimesheetButton id={t.id} /> : null}{access.approve && t.status === "SUBMITTED" ? <ApproveOnBehalf id={t.id} /> : null}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        ) : <Empty title={`No ${label(status).toLowerCase()} timesheets`} />}
      </Card>
    </div>
  );
}
