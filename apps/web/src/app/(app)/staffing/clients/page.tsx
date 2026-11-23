import Link from "next/link";
import { forbidden } from "next/navigation";
import { prisma } from "@keka/db";
import { clientHealthFor } from "@keka/services";
import { requireViewer } from "@/lib/context";
import { PageHead, Card, Empty, Badge } from "@/components/ui";
import { staffingAccess } from "@/lib/staffing";
import { ContactForm, ContactActiveButton } from "../_forms";

export const metadata = { title: "Staffing clients — BOSS-HR" };

/**
 * Staffing › Clients: each client's people — hiring managers who raise job
 * orders, contacts who approve timesheets, and billing contacts — with the
 * client's open orders and temps on assignment. Clients themselves are the
 * same records Projects uses (add new ones under Projects › Clients).
 * Health (Bullhorn Pulse) scores each relationship from recent activity,
 * timesheet approval speed, invoices paid, growth and fill rate, and says why.
 */
export default async function StaffingClientsPage({ searchParams }: { searchParams: Promise<{ client?: string }> }) {
  const viewer = await requireViewer();
  const access = staffingAccess(viewer);
  if (!access.view) forbidden();
  const sp = await searchParams;
  const clients = await prisma.client.findMany({
    where: { tenantId: viewer.tenantId, isActive: true }, orderBy: { name: "asc" },
    select: {
      id: true, name: true, city: true, gstin: true,
      contacts: { orderBy: [{ isActive: "desc" }, { name: "asc" }] },
      _count: { select: { staffingJobOrders: { where: { status: "OPEN" } }, staffingPlacements: { where: { status: "ACTIVE" } } } },
    },
  });
  const health = await clientHealthFor(viewer.tenantId);
  const open = clients.find((c) => c.id === sp.client) ?? null;
  return (
    <div className="stack gap-4">
      <PageHead title="Clients & contacts" subtitle={`${clients.length} active clients`} actions={<Link className="btn" href="/projects?tab=billing">Manage clients</Link>} />
      <Card tight>
        {clients.length ? (
          <table className="data">
            <thead><tr><th>Client</th><th className="num">Open job orders</th><th className="num">Temps working</th><th>Health</th><th>Contacts</th><th /></tr></thead>
            <tbody>
              {clients.map((c) => (
                <tr key={c.id}>
                  <td className="strong">{c.name}<div className="text-xs muted">{[c.city, c.gstin ? `GSTIN ${c.gstin}` : null].filter(Boolean).join(" · ")}</div></td>
                  <td className="num"><Link href={`/staffing/job-orders?client=${c.id}&status=OPEN`}>{c._count.staffingJobOrders}</Link></td>
                  <td className="num"><Link href={`/staffing/placements?client=${c.id}&status=ACTIVE`}>{c._count.staffingPlacements}</Link></td>
                  <td>{(() => { const h = health.get(c.id); return h ? <><Badge tone={h.band === "STRONG" ? "success" : h.band === "STEADY" ? "info" : "danger"}>{h.score} · {h.band === "AT_RISK" ? "At risk" : h.band === "STRONG" ? "Strong" : "Steady"}</Badge>{h.reasons.length ? <div className="text-xs muted" style={{ maxWidth: 260 }}>{h.reasons.slice(0, 2).join(" · ")}</div> : null}</> : <span className="muted text-sm">—</span>; })()}</td>
                  <td className="text-sm">{c.contacts.filter((x) => x.isActive).map((x) => x.name).join(", ") || <span className="muted">None</span>}</td>
                  <td><Link className="btn sm" href={`/staffing/clients?client=${c.id}#contacts`}>Contacts</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <Empty title="No clients">Add clients under Projects › Clients first.</Empty>}
      </Card>
      {open ? (
        <div id="contacts">
          <Card title={`${open.name} — contacts`}>
            {open.contacts.length ? (
              <table className="data"><tbody>
                {open.contacts.map((x) => (
                  <tr key={x.id} style={x.isActive ? undefined : { opacity: 0.55 }}>
                    <td className="strong">{x.name}<div className="text-xs muted">{[x.title, x.email, x.phone].filter(Boolean).join(" · ")}</div></td>
                    <td className="row gap-1 wrap">
                      {x.isHiringManager ? <Badge tone="info">Hiring manager</Badge> : null}
                      {x.isTimesheetApprover ? <Badge tone="success">Approves timesheets</Badge> : null}
                      {x.isBilling ? <Badge tone="neutral">Billing</Badge> : null}
                    </td>
                    <td>{access.manage ? <ContactActiveButton id={x.id} active={x.isActive} /> : null}</td>
                  </tr>
                ))}
              </tbody></table>
            ) : <p className="muted text-sm">No contacts yet.</p>}
            {access.manage ? <div style={{ marginTop: 16 }}><ContactForm clientId={open.id} /></div> : null}
          </Card>
        </div>
      ) : null}
    </div>
  );
}
