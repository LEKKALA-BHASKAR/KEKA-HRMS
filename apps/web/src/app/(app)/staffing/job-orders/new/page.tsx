import { forbidden } from "next/navigation";
import { prisma } from "@keka/db";
import { requireViewer } from "@/lib/context";
import { PageHead, Card } from "@/components/ui";
import { staffingAccess } from "@/lib/staffing";
import { JobOrderForm, ConvertOpportunityForm } from "../../_forms";

export const metadata = { title: "New job order — BOSS-HR" };

/** Staffing › New job order: from scratch, or converted from a client opportunity. */
export default async function NewJobOrderPage() {
  const viewer = await requireViewer();
  if (!staffingAccess(viewer).manage) forbidden();
  const [clients, contacts, opps] = await Promise.all([
    prisma.client.findMany({ where: { tenantId: viewer.tenantId, isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.clientContact.findMany({ where: { tenantId: viewer.tenantId, isActive: true, isHiringManager: true }, select: { id: true, name: true, clientId: true }, orderBy: { name: "asc" } }),
    prisma.opportunity.findMany({ where: { tenantId: viewer.tenantId, clientId: { not: null }, archivedAt: null, staffingJobOrders: { none: {} } }, select: { id: true, number: true, name: true, client: { select: { name: true } } }, orderBy: { createdAt: "desc" }, take: 100 }),
  ]);
  const oppOptions = opps.map((o) => ({ value: o.id, label: `${o.number} — ${o.name} (${o.client?.name ?? ""})` }));
  return (
    <div className="stack gap-4">
      <PageHead title="New job order" subtitle="A client's request to fill one or more positions" />
      <Card title="Convert a won opportunity" description="Pre-fills the client, title and dates from the deal">
        <ConvertOpportunityForm opportunities={oppOptions} />
      </Card>
      <Card title="Or enter it">
        <JobOrderForm clients={clients.map((c) => ({ value: c.id, label: c.name }))} contacts={contacts.map((c) => ({ value: c.id, label: c.name, clientId: c.clientId }))} opportunities={oppOptions} />
      </Card>
    </div>
  );
}
