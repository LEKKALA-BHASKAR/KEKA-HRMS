import Link from "next/link";
import { forbidden } from "next/navigation";
import { prisma } from "@keka/db";
import { istClock, istDate, VMS_EVENT_LABEL, VMS_ALERT_KINDS } from "@keka/services";
import { requireViewer } from "@/lib/context";
import { PageHead, Card, Badge } from "@/components/ui";
import { visitorAccess, siteOptions } from "@/lib/visitors";
import { companyUrl } from "@/lib/tenant-host-shared";
import { DeviceForm, DeviceDelete, AckButton } from "../_forms";
import s from "../visitors.module.css";

export const metadata = { title: "Devices & events — BOSS-HR" };

const KIND_LABEL: Record<string, string> = { CAMERA: "Camera", ACCESS_CONTROL: "Door controller", KIOSK: "Kiosk", NVR: "NVR / analytics", OTHER: "Other" };

/**
 * Cameras, door controllers and video-analytics servers that report to BOSS
 * VMS, and what they reported. Recognition itself runs on the device or NVR
 * (Hikvision, CP Plus, Matrix, Milestone…); BOSS acts on its events — checks
 * visitors in and out, records attendance, and raises alerts.
 */
export default async function DevicesPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const viewer = await requireViewer();
  const access = visitorAccess(viewer);
  if (!access.view) forbidden();
  const tab = (await searchParams).tab === "events" ? "events" : "devices";
  const [devices, events, sites] = await Promise.all([
    prisma.vmsDevice.findMany({ where: { tenantId: viewer.tenantId }, include: { location: { select: { name: true } }, _count: { select: { events: true } } }, orderBy: { name: "asc" } }),
    prisma.vmsEvent.findMany({ where: { tenantId: viewer.tenantId }, include: { device: { select: { name: true, zone: true } }, visit: { select: { id: true, visitor: { select: { fullName: true } } } } }, orderBy: { occurredAt: "desc" }, take: 100 }),
    siteOptions(viewer.tenantId),
  ]);
  const base = companyUrl(viewer.tenant.subdomain);

  return (
    <div className="stack gap-4">
      <PageHead title="Devices & events" subtitle="Cameras and door controllers that report visits, attendance and alerts" />
      <div className="tabs">
        <Link href="/visitors/devices" className={`tab${tab === "devices" ? " active" : ""}`}>Devices ({devices.length})</Link>
        <Link href="/visitors/devices?tab=events" className={`tab${tab === "events" ? " active" : ""}`}>Events</Link>
      </div>

      {tab === "devices" ? (
        <>
          <div className="card table-wrap">
            <table className="data">
              <thead><tr><th>Device</th><th>Serial</th><th>Site · zone</th><th>Attendance</th><th>Last seen</th><th>Events</th>{access.settings ? <th /> : null}</tr></thead>
              <tbody>
                {devices.length === 0 ? <tr><td colSpan={7} className="muted" style={{ padding: 24, textAlign: "center" }}>No devices yet. Register a camera or door controller below, then point it at the events API.</td></tr> : devices.map((d) => (
                  <tr key={d.id} style={d.active ? undefined : { opacity: 0.55 }}>
                    <td className="strong">{d.name}<div className="text-xs muted">{KIND_LABEL[d.kind]}</div></td>
                    <td className="mono text-sm">{d.serial}</td>
                    <td className="text-sm">{[d.location?.name, d.zone].filter(Boolean).join(" · ") || "—"}</td>
                    <td>{d.punchesAttendance ? <Badge tone="success">Counts punches</Badge> : <span className="text-sm muted">No</span>}</td>
                    <td className="text-sm">{d.lastSeenAt ? `${istDate(d.lastSeenAt)}, ${istClock(d.lastSeenAt)}` : "Never"}</td>
                    <td className="text-sm">{d._count.events}</td>
                    {access.settings ? <td><DeviceDelete id={d.id} name={d.name} /></td> : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {access.settings ? <Card title="Register a device"><DeviceForm sites={sites} /></Card> : null}
          <Card title="Connect a device" description="Send events from the camera, NVR or door controller — or a small bridge script — to the events API.">
            <ol className="text-sm" style={{ margin: "0 0 12px", paddingLeft: 18, lineHeight: 1.7 }}>
              <li>Create an API key with the <span className="mono">vms:events</span> scope under <Link href="/admin/integrations">Admin › Integrations</Link>.</li>
              <li>Register the device here with the serial it will send.</li>
              <li>Post events as below. <span className="mono">ENTRY</span>/<span className="mono">EXIT</span> with a visitor&apos;s <span className="mono">passCode</span> checks them in and out; <span className="mono">FACE_MATCH</span> with an <span className="mono">employeeCode</span> at a device that counts punches records attendance; <span className="mono">WATCHLIST_MATCH</span>, <span className="mono">TAILGATING</span>, <span className="mono">LOITERING</span> and <span className="mono">DOOR_FORCED</span> alert the front desk.</li>
            </ol>
            <pre className={s["code-block"]}>{`curl -X POST ${base}/api/v1/vms/events \\
  -H "Authorization: Bearer kk_xxxx_yyyy" -H "Content-Type: application/json" \\
  -d '{ "events": [
    { "deviceSerial": "CAM-BLR-01", "kind": "ENTRY", "passCode": "ABCD-2345",
      "occurredAt": "2026-10-20T10:02:11+05:30", "externalId": "evt-88121" },
    { "deviceSerial": "CAM-BLR-01", "kind": "FACE_MATCH", "employeeCode": "ACM0009",
      "occurredAt": "2026-10-20T09:31:05+05:30", "confidence": 0.97, "externalId": "evt-88122" }
  ] }'`}</pre>
          </Card>
        </>
      ) : (
        <div className="card table-wrap">
          <table className="data">
            <thead><tr><th>When</th><th>Event</th><th>Device</th><th>Who</th><th>Result</th>{access.manage ? <th /> : null}</tr></thead>
            <tbody>
              {events.length === 0 ? <tr><td colSpan={6} className="muted" style={{ padding: 24, textAlign: "center" }}>No events yet.</td></tr> : events.map((e) => (
                <tr key={e.id}>
                  <td className="text-sm">{istDate(e.occurredAt)}<div className="text-xs muted">{istClock(e.occurredAt)}</div></td>
                  <td>{VMS_ALERT_KINDS.includes(e.kind) ? <Badge tone={e.acknowledgedAt ? "neutral" : "danger"}>{VMS_EVENT_LABEL[e.kind]}</Badge> : VMS_EVENT_LABEL[e.kind]}{e.plate ? <div className="text-xs mono">{e.plate}</div> : null}{e.count !== null ? <div className="text-xs muted">{e.count} people</div> : null}</td>
                  <td className="text-sm">{e.device?.name ?? "—"}{e.device?.zone ? <div className="text-xs muted">{e.device.zone}</div> : null}</td>
                  <td className="text-sm">{e.visit ? <Link href={`/visitors/${e.visit.id}`}>{e.visit.visitor.fullName}</Link> : e.personName ?? "—"}{e.confidence !== null ? <div className="text-xs muted">{Math.round(Number(e.confidence) * 100)}% match</div> : null}</td>
                  <td className="text-sm">{e.outcome ?? "Recorded"}</td>
                  {access.manage ? <td>{VMS_ALERT_KINDS.includes(e.kind) && !e.acknowledgedAt ? <AckButton id={e.id} /> : null}</td> : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
