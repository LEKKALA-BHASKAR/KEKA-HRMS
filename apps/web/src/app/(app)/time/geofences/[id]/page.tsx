import Link from "next/link";
import { forbidden, notFound } from "next/navigation";
import { prisma } from "@keka/db";
import { GEOFENCE_KIND_LABEL, GEOFENCE_SCOPE_LABEL, GEO_OUTCOME_LABEL, formatDistance, geofenceRoster } from "@keka/services";
import { requireViewer } from "@/lib/context";
import { PageHead, Card, Badge, Empty, Callout } from "@/components/ui";
import { GeoMap } from "@/components/geo-map";
import { assignmentTargets, assignmentTargetNames, ASSIGNABLE_SCOPES } from "@/lib/geofence-admin";
import { GeofenceEditor, AssignmentForm, RemoveAssignmentButton, DeleteGeofenceButton } from "../_forms";
import { geofenceAccess, istTime } from "../_data";
import s from "../geofences.module.css";

export const metadata = { title: "Workplace — BOSS-HR" };

export default async function GeofencePage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ created?: string }>;
}) {
  const viewer = await requireViewer();
  const access = await geofenceAccess(viewer);
  if (!access) forbidden();
  const { manage, scope } = access;
  const { id } = await params;
  const sp = await searchParams;
  // Pinned to the viewer's tenant: another tenant's id is simply not found.
  const fence = await prisma.geofence.findFirst({
    where: { id, tenantId: viewer.tenantId },
    include: { assignments: { orderBy: { createdAt: "asc" } } },
  });
  if (!fence) notFound();

  const [names, targets, roster, attempts] = await Promise.all([
    assignmentTargetNames(viewer.tenantId, fence.assignments),
    manage ? assignmentTargets(viewer.tenantId) : null,
    geofenceRoster(viewer.tenantId, { employeeIds: scope }),
    prisma.geoPunchAttempt.findMany({
      where: { tenantId: viewer.tenantId, geofenceId: fence.id, ...(scope === null ? {} : { employeeId: { in: scope } }) },
      orderBy: { at: "desc" }, take: 15,
      include: { employee: { select: { displayName: true, firstName: true, lastName: true } } },
    }),
  ]);
  const covered = roster.rows.filter((r) => r.fenceIds.includes(fence.id));
  const notEnforced = covered.filter((r) => !r.requireGeofence).length;
  const kinds = Object.entries(GEOFENCE_KIND_LABEL).map(([value, label]) => ({ value, label }));
  const values = {
    id: fence.id, name: fence.name, kind: fence.kind, address: fence.address,
    latitude: Number(fence.latitude), longitude: Number(fence.longitude), radiusM: fence.radiusM, isActive: fence.isActive,
  };

  return (
    <div className="stack gap-4">
      <PageHead
        title={fence.name}
        subtitle={`${GEOFENCE_KIND_LABEL[fence.kind]} · ${formatDistance(fence.radiusM)} radius${fence.address ? ` · ${fence.address}` : ""}`}
        actions={<Link className="btn" href="/time/geofences">‹ Geo-fencing</Link>}
      />
      {sp.created ? <Callout tone="success" title="Workplace created">Now assign who it covers below — a department, location, shift, team or individual employees.</Callout> : null}
      {!fence.isActive ? <Callout tone="warning">This workplace is inactive: nobody can clock in inside it until it is switched back on.</Callout> : null}

      <Card title="Geo-fence details">
        {manage ? <GeofenceEditor fence={values} kinds={kinds} /> : (
          <GeoMap fences={[{ id: fence.id, name: fence.name, lat: values.latitude, lng: values.longitude, radiusM: fence.radiusM, inactive: !fence.isActive }]} height={380} label={`Map of ${fence.name}`} />
        )}
      </Card>

      <Card tight title="Assignments" description="Who may clock in here. An employee covered by several workplaces may clock in at any of them.">
        <div style={{ padding: "4px 16px 12px" }}>
          {manage && targets ? (
            <AssignmentForm
              geofenceId={fence.id}
              scopes={ASSIGNABLE_SCOPES.map((v) => ({ value: v, label: v === "TEAM" ? "Team (a manager's direct reports)" : GEOFENCE_SCOPE_LABEL[v] }))}
              targets={targets}
            />
          ) : null}
        </div>
        {fence.assignments.length === 0 ? <Empty title="Not assigned to anyone yet">Until it is, no one can clock in here.</Empty> : (
          <div className="table-wrap">
            <table className="data">
              <thead><tr><th>Applies to</th><th>Who</th><th>Added</th><th /></tr></thead>
              <tbody>
                {fence.assignments.map((a) => {
                  const who = names.get(`${a.scope}:${a.targetId}`) ?? "(no longer exists)";
                  return (
                    <tr key={a.id}>
                      <td><Badge>{GEOFENCE_SCOPE_LABEL[a.scope]}</Badge></td>
                      <td className="strong">{who}</td>
                      <td className="text-sm subtle">{a.createdAt.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric" })}</td>
                      <td className="right">{manage ? <RemoveAssignmentButton id={a.id} label={who} /> : null}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <div className={s.split}>
        <Card title={`Covered employees (${covered.length})`} description={notEnforced ? `${notEnforced} of them are on a policy that does not require the geo-fence, so they can still clock in anywhere.` : "Their attendance policy requires the geo-fence."}>
          {covered.length === 0 ? <div className="text-sm subtle">No current employee is covered.</div> : (
            <ul className={s.people}>
              {covered.slice(0, 50).map((r) => (
                <li key={r.employeeId}>
                  <span>{r.name} <span className="text-xs subtle">{r.employeeNumber}</span></span>
                  {r.requireGeofence ? <Badge tone="success">enforced</Badge> : <Badge>not enforced</Badge>}
                </li>
              ))}
            </ul>
          )}
          {covered.length > 50 ? <div className="text-xs subtle" style={{ marginTop: 6 }}>…and {covered.length - 50} more.</div> : null}
        </Card>
        <Card title="Recent attempts here" action={<Link className="btn ghost sm" href={`/time/geofences/audit?fence=${fence.id}`}>All</Link>}>
          {attempts.length === 0 ? <div className="text-sm subtle">No clock-ins checked against this workplace yet.</div> : (
            <ul className={s.people}>
              {attempts.map((a) => (
                <li key={a.id}>
                  <span className="text-sm">{a.employee.displayName ?? `${a.employee.firstName} ${a.employee.lastName}`} <span className="text-xs subtle">{a.direction === 0 ? "in" : "out"} · {a.at.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short" })} {istTime(a.at)}</span></span>
                  <span className="text-right">
                    <Badge tone={a.outcome === "ACCEPTED" ? "success" : a.outcome === "EXCEPTION_REQUESTED" ? "warning" : "danger"}>{GEO_OUTCOME_LABEL[a.outcome]}</Badge>
                    {a.distanceM != null ? <div className="text-xs subtle">{formatDistance(a.distanceM)} from centre</div> : null}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {manage ? (
        <Card title="Delete workplace" description="Its assignments are removed. Past punches and the attempts log keep its name.">
          <DeleteGeofenceButton id={fence.id} />
        </Card>
      ) : null}
    </div>
  );
}
