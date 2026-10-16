import Link from "next/link";
import { forbidden } from "next/navigation";
import { prisma } from "@keka/db";
import { GEOFENCE_KIND_LABEL, GEO_OUTCOME_LABEL, formatDistance } from "@keka/services";
import { requireViewer } from "@/lib/context";
import { PageHead, Card, Stat, Badge, Empty, Callout } from "@/components/ui";
import { GeoMap, type MapPoint } from "@/components/geo-map";
import { liveGeofenceStatus, geofenceAccess, istTime, type LivePerson } from "./_data";
import s from "./geofences.module.css";

export const metadata = { title: "Geo-fencing — BOSS-HR" };

export default async function GeofencesPage({ searchParams }: { searchParams: Promise<{ deleted?: string }> }) {
  const viewer = await requireViewer();
  const access = await geofenceAccess(viewer);
  if (!access) forbidden();
  const { manage } = access;
  const sp = await searchParams;
  const [live, geoPolicies] = await Promise.all([
    liveGeofenceStatus(viewer, access.scope),
    prisma.attendancePolicy.count({ where: { tenantId: viewer.tenantId, isActive: true, requireGeofence: true } }),
  ]);
  const workplaces = live.fences.filter((f) => !f.id.startsWith("location:"));
  const points: MapPoint[] = [
    ...live.fences.flatMap((f) => f.insideNow.flatMap((p) => p.lat != null && p.lng != null ? [{ id: `in-${p.employeeId}`, lat: p.lat, lng: p.lng, label: `${p.name} · in since ${istTime(p.at)}`, tone: "inside" as const }] : [])),
    ...live.outsidePending.flatMap((p) => p.lat != null && p.lng != null ? [{ id: `out-${p.employeeId}`, lat: p.lat, lng: p.lng, label: `${p.name} · outside, awaiting approval`, tone: "outside" as const }] : []),
  ];

  return (
    <div className="stack gap-4">
      <PageHead
        title="Geo-fencing"
        subtitle="Workplaces employees must be inside to clock in from the web or mobile app. The server checks every punch, and keeps a record of each attempt."
        actions={
          <div className="row gap-2">
            <Link className="btn" href="/time/geofences/audit">Attempts log</Link>
            {manage ? <Link className="btn primary" href="/time/geofences/new">Add workplace</Link> : null}
          </div>
        }
      />

      {sp.deleted ? <Callout tone="success">Deleted {sp.deleted}. Past attempts still show its name.</Callout> : null}
      {geoPolicies === 0 ? (
        <Callout tone="info" title="Geo-fencing is not switched on for anyone yet">
          Workplaces take effect for employees whose attendance policy has <strong>Web and mobile clock-in only inside an assigned geo-fence</strong> turned on.
          {manage ? <> Turn it on under <Link href="/time/attendance?tab=policies">Time › Attendance › Policies</Link>.</> : null}
        </Callout>
      ) : null}
      {live.stranded.length > 0 ? (
        <Callout tone="warning" title={`${live.stranded.length} geo-fenced ${live.stranded.length === 1 ? "employee has" : "employees have"} no workplace and cannot clock in`}>
          {live.stranded.slice(0, 8).map((r) => r.name).join(", ")}{live.stranded.length > 8 ? ` and ${live.stranded.length - 8} more` : ""}.
          {manage ? " Assign them a workplace — directly, or through their department, location, shift or manager." : " Ask an attendance administrator to assign them a workplace."}
        </Callout>
      ) : null}

      <div className={s.stats}>
        <Stat label="Active workplaces" value={workplaces.filter((f) => f.isActive).length} meta={`${workplaces.length} in all${live.fences.length > workplaces.length ? `, plus ${live.fences.length - workplaces.length} office location fence${live.fences.length - workplaces.length === 1 ? "" : "s"}` : ""}`} />
        <Stat label="Geo-fenced employees" value={live.geofencedCount} meta={`${geoPolicies} polic${geoPolicies === 1 ? "y" : "ies"} require it`} />
        <Stat label="Clocked in inside" value={live.insideCount} meta="right now" tone="pos" />
        <Stat label="Outside, awaiting approval" value={live.outsidePending.length} meta="today" tone={live.outsidePending.length ? "neg" : undefined} />
        <Stat label="Refused attempts" value={live.refused.length} meta="today" tone={live.refused.length ? "neg" : undefined} />
      </div>

      <div className={s.split}>
        <Card tight title="Map" description="Workplace fences, and where geo-fenced employees who are clocked in punched from.">
          <div style={{ padding: 12 }}>
            {live.fences.length === 0 ? (
              <Empty title="No workplaces yet">{manage ? <Link className="btn primary sm" href="/time/geofences/new">Add the first workplace</Link> : null}</Empty>
            ) : (
              <GeoMap fences={live.fences.map((f) => ({ id: f.id, name: f.name, lat: f.lat, lng: f.lng, radiusM: f.radiusM, inactive: !f.isActive }))} points={points} height={380} label="Map of workplaces and clocked-in employees" />
            )}
          </div>
        </Card>
        <Card title="Today" description="Among geo-fenced employees">
          <TodayList title="Late arrivals" people={live.late} detail={(p) => `in at ${istTime(p.at)}, ${(p as LivePerson & { minutes: number }).minutes} min late`} />
          <TodayList title="Early departures" people={live.early} detail={(p) => `out at ${istTime(p.at)}, ${(p as LivePerson & { minutes: number }).minutes} min early`} />
          <TodayList title="No clock-out yesterday" people={live.missingOut} detail={(p) => `in at ${istTime(p.at)}`} />
          <div className="text-xs subtle" style={{ marginTop: 8 }}>Full late, early and missing-punch reports are under <Link href="/time/reports">Time › Reports</Link>.</div>
        </Card>
      </div>

      <Card tight title="Workplaces" description="Live status by workplace. Office locations with their own coordinates count as a fence for the people based there.">
        {live.fences.length === 0 ? <Empty title="No workplaces yet" /> : (
          <div className="table-wrap">
            <table className="data">
              <thead><tr><th>Workplace</th><th className="right">Radius</th><th className="right">Covers</th><th>Clocked in inside now</th><th>Status</th><th /></tr></thead>
              <tbody>
                {live.fences.map((f) => {
                  const office = f.id.startsWith("location:");
                  return (
                    <tr key={f.id} className={s.fadeIn}>
                      <td>
                        <span className={s.fenceName}><span className={`${s.swatch}${f.isActive ? "" : ` ${s.swatchOff}`}`} aria-hidden="true" /><span className="strong">{f.name}</span></span>
                        <div className="text-xs subtle">{office ? "Office location fence" : GEOFENCE_KIND_LABEL[f.kind ?? "OTHER"]} · <span className={s.coords}>{f.lat.toFixed(5)}, {f.lng.toFixed(5)}</span></div>
                      </td>
                      <td className="right num">{formatDistance(f.radiusM)}</td>
                      <td className="right num">{f.covered}{!office && f.assignmentCount === 0 ? <div className="text-xs neg">no assignments</div> : null}</td>
                      <td className="text-sm">{f.insideNow.length === 0 ? <span className="subtle">—</span> : `${f.insideNow.length}: ${f.insideNow.slice(0, 3).map((p) => p.name).join(", ")}${f.insideNow.length > 3 ? "…" : ""}`}</td>
                      <td>{f.isActive ? <Badge tone="success" dot>Active</Badge> : <Badge dot>Inactive</Badge>}</td>
                      <td className="right">
                        {office
                          ? (manage ? <Link className="btn ghost sm" href={`/org?tab=locations&edit=${f.id.slice("location:".length)}`}>Edit location</Link> : null)
                          : <Link className="btn ghost sm" href={`/time/geofences/${f.id}`}>{manage ? "Manage" : "View"}</Link>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <div className={s.split}>
        <Card title="Refused today" action={<Link className="btn ghost sm" href="/time/geofences/audit?outcome=REFUSED">All refused attempts</Link>}>
          {live.refused.length === 0 ? <div className="text-sm subtle">No refused clock-ins today.</div> : (
            <ul className={s.people}>
              {live.refused.slice(0, 10).map((a) => (
                <li key={a.id}>
                  <span><span className="strong">{a.name}</span> <span className="text-xs subtle">{a.direction === 0 ? "clock-in" : "clock-out"} at {istTime(a.at)}</span></span>
                  <span className="text-right">
                    <Badge tone="danger">{GEO_OUTCOME_LABEL[a.outcome]}</Badge>
                    {a.distanceM != null && a.geofenceName ? <div className="text-xs subtle">{formatDistance(a.distanceM)} from {a.geofenceName}</div> : null}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Outside the fence" description="Punches sent for approval with a reason. They count once a manager approves them under Time › Approvals.">
          {live.outsidePending.length === 0 ? <div className="text-sm subtle">No one is clocked in outside a workplace.</div> : (
            <ul className={s.people}>
              {live.outsidePending.map((p) => <li key={p.employeeId}><span className="strong">{p.name}</span><span className="text-xs subtle">since {istTime(p.at)}</span></li>)}
            </ul>
          )}
          {live.suspected.length > 0 ? (
            <Callout tone="warning" title="Possible location spoofing">
              {live.suspected.length} attempt{live.suspected.length === 1 ? "" : "s"} today moved faster than travel allows, or came from a device reporting a simulated location: {[...new Set(live.suspected.map((a) => a.name))].join(", ")}.{" "}
              <Link href="/time/geofences/audit?flag=suspected">Review</Link>
            </Callout>
          ) : null}
        </Card>
      </div>
    </div>
  );
}

function TodayList({ title, people, detail }: { title: string; people: LivePerson[]; detail: (p: LivePerson) => string }) {
  return (
    <div style={{ marginBottom: 12 }}>
      <div className="row gap-2" style={{ justifyContent: "space-between" }}>
        <span className="strong text-sm">{title}</span>
        <Badge tone={people.length ? "warning" : "neutral"}>{people.length}</Badge>
      </div>
      {people.length ? (
        <ul className={s.people}>
          {people.slice(0, 5).map((p) => <li key={p.employeeId}><span className="text-sm">{p.name}</span><span className="text-xs subtle">{detail(p)}</span></li>)}
        </ul>
      ) : null}
    </div>
  );
}
