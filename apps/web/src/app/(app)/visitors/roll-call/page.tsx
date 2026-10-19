import { forbidden } from "next/navigation";
import { prisma } from "@keka/db";
import { rollCall, rollCallTotals, istClock, istDate } from "@keka/services";
import { requireViewer } from "@/lib/context";
import { writeAudit } from "@/lib/forms";
import { PageHead } from "@/components/ui";
import { visitorAccess } from "@/lib/visitors";
import { PrintButton } from "./print";
import s from "../visitors.module.css";

export const metadata = { title: "Roll-call — BOSS-HR" };

/**
 * Emergency roll-call: everyone to account for at a site, right now — the
 * visitors checked in (with their guests) and the employees whose last punch
 * today is an office clock-in. This is where visitor management and
 * attendance meet; print it, or read it off a phone at the assembly point.
 */
export default async function RollCallPage({ searchParams }: { searchParams: Promise<{ site?: string }> }) {
  const viewer = await requireViewer();
  if (!visitorAccess(viewer).view) forbidden();
  const sp = await searchParams;
  const sites = await prisma.location.findMany({ where: { tenantId: viewer.tenantId }, select: { id: true, name: true }, orderBy: { name: "asc" } });
  const site = sites.find((x) => x.id === sp.site) ?? null;
  const now = new Date();
  const people = await rollCall(viewer.tenantId, site?.id ?? null, now);
  const totals = rollCallTotals(people);
  await writeAudit(viewer, { module: "VISITOR", action: "VIEW", entityType: "RollCall", entityId: site?.id ?? null, summary: `Opened the roll-call${site ? ` for ${site.name}` : ""} (${totals.total} people)` });

  return (
    <div className="stack gap-4">
      <PageHead
        title={`Roll-call${site ? ` — ${site.name}` : ""}`}
        subtitle={`As of ${istDate(now)}, ${istClock(now)}. Employees are counted from today's office clock-ins; remote clock-ins are left out.`}
        actions={
          <div className={`row gap-2 ${s.noPrint}`}>
            {sites.length > 1 ? (
              <form className="row gap-1">
                <select name="site" className="select" defaultValue={site?.id ?? ""} aria-label="Site">
                  <option value="">All sites</option>
                  {sites.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                </select>
                <button className="btn" type="submit">Show</button>
              </form>
            ) : null}
            <PrintButton />
          </div>
        }
      />
      <div className={`card ${s.rollHead}`} style={{ padding: "16px 20px" }}>
        <span><strong>{totals.total}</strong> people to account for</span>
        <span className="muted">{totals.employees} employees · {totals.visitors} visitors{totals.guests ? ` + ${totals.guests} guests` : ""}</span>
      </div>
      <div className="card table-wrap">
        <table className={s.roll}>
          <thead><tr><th className={s.tick} aria-label="Accounted for" /><th>Name</th><th>Who</th><th>Details</th><th>Since</th></tr></thead>
          <tbody>
            {people.length === 0 ? <tr><td colSpan={5} className="muted" style={{ padding: 24, textAlign: "center" }}>Nobody is recorded on site.</td></tr> : people.map((p) => (
              <tr key={`${p.kind}:${p.id}`}>
                <td className={s.tick}><span /></td>
                <td className="strong">{p.name}{p.extra ? <span className="muted"> + {p.extra}</span> : null}</td>
                <td><span className={s.kindChip} data-kind={p.kind}>{p.kind === "VISITOR" ? "Visitor" : "Employee"}</span></td>
                <td className="text-sm">{p.detail || "—"}</td>
                <td className="text-sm">{istClock(p.since)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
