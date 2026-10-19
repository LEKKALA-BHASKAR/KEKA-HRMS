import Link from "next/link";
import { notFound } from "next/navigation";
import {
  vmsSettings, qrSvg, formatPassCode, istClock, istDate, isOverstay, minutesOnSite, formatMinutes,
  VISIT_STATUS_LABEL, VISIT_PURPOSE_LABEL, VMS_EVENT_LABEL, PASS_QR_PREFIX,
} from "@keka/services";
import { requireViewer } from "@/lib/context";
import { PageHead, Badge } from "@/components/ui";
import { Avatar } from "@/components/avatar";
import { visitForViewer, hostName, passUrl } from "@/lib/visitors";
import { CheckInButton, CheckOutButton, DecideButtons, CancelButton } from "../_forms";
import s from "../visitors.module.css";

export const metadata = { title: "Visit — BOSS-HR" };

const TONE: Record<string, "success" | "warning" | "danger" | "info" | "neutral"> = {
  INVITED: "info", PENDING_APPROVAL: "warning", CHECKED_IN: "success", CHECKED_OUT: "neutral", CANCELLED: "neutral", DENIED: "danger", NO_SHOW: "neutral",
};

/** One visit: who, with whom, when, its pass, what happened, and what the viewer can do next. */
export default async function VisitPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ checkedIn?: string; invited?: string; note?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const viewer = await requireViewer();
  const found = await visitForViewer(viewer, id);
  if (!found) notFound();
  const { visit: v, isHost, access } = found;
  const settings = await vmsSettings(viewer.tenantId);
  const now = new Date();
  const open = v.status === "INVITED" || v.status === "PENDING_APPROVAL";
  const over = isOverstay(v, now, settings.overstayGraceMinutes);

  const timeline: Array<{ at: Date; text: string }> = [
    { at: v.createdAt, text: v.source === "INVITE" ? "Invited" : v.source === "KIOSK" ? "Registered at the lobby kiosk" : v.source === "API" ? "Registered by a device" : "Registered at the front desk" },
    ...(v.decidedAt ? [{ at: v.decidedAt, text: v.status === "DENIED" ? `Entry refused${v.denyReason ? `: ${v.denyReason}` : ""}` : "Approved by the host" }] : []),
    ...(v.ndaAcceptedAt ? [{ at: v.ndaAcceptedAt, text: "Accepted the visitor agreement" }] : []),
    ...(v.checkedInAt ? [{ at: v.checkedInAt, text: `Checked in${v.badgeNumber ? `, badge ${v.badgeNumber}` : ""}` }] : []),
    ...(v.checkedOutAt ? [{ at: v.checkedOutAt, text: `Left after ${formatMinutes(minutesOnSite(v.checkedInAt, v.checkedOutAt, now))}` }] : []),
    ...v.events.map((e) => ({ at: e.occurredAt, text: `${VMS_EVENT_LABEL[e.kind]} — ${e.device?.zone ?? e.device?.name ?? "device"}${e.outcome ? ` (${e.outcome})` : ""}` })),
  ].sort((a, b) => a.at.getTime() - b.at.getTime());

  return (
    <div className="stack gap-4">
      <PageHead
        title={<span className="row gap-2">{v.visitor.fullName} <Badge tone={TONE[v.status]}>{VISIT_STATUS_LABEL[v.status]}</Badge>{over ? <Badge tone="danger">Overstay</Badge> : null}{v.watchlistHit ? <Badge tone="warning">Watchlist</Badge> : null}</span>}
        subtitle={`${VISIT_PURPOSE_LABEL[v.purpose]} with ${hostName(v.host)} · ${istDate(v.expectedAt)}, ${istClock(v.expectedAt)}${v.location ? ` · ${v.location.name}` : ""}`}
        actions={<Link className="btn" href={access.view ? "/visitors" : "/me/visitors"}>‹ {access.view ? "Today" : "My visitors"}</Link>}
      />
      {sp.checkedIn ? <div className="callout success">Checked in{v.badgeNumber ? ` with badge ${v.badgeNumber}` : ""}. {hostName(v.host)} has been told.</div> : null}
      {sp.invited ? <div className="callout success">Visit registered. {v.visitor.email ? "The visitor has been emailed their pass." : "Share the pass code below with the visitor."}</div> : null}
      {sp.note ? <div className="callout warning">{sp.note}</div> : null}

      <div className={s.detail}>
        <div className="stack gap-4">
          <section className={s.panel} aria-label="Visit details">
            <header className={s.panelHead}><h2>Details</h2></header>
            <dl className={s.facts}>
              <div><dt>Visitor</dt><dd className="row gap-2"><Avatar name={v.visitor.fullName} photoUrl={v.visitor.photoUrl} size={28} />{v.visitor.fullName}</dd></div>
              <div><dt>Company</dt><dd>{v.visitor.company ?? "—"}</dd></div>
              {access.view ? <div><dt>Mobile</dt><dd>{v.visitor.phone ? `+91 ${v.visitor.phone}` : "—"}</dd></div> : null}
              {access.view ? <div><dt>Email</dt><dd>{v.visitor.email ?? "—"}</dd></div> : null}
              <div><dt>Host</dt><dd><Link href={`/directory/${v.host.id}`}>{hostName(v.host)}</Link>{v.host.jobTitleName ? <span className="muted"> · {v.host.jobTitleName}</span> : null}</dd></div>
              <div><dt>Expected</dt><dd>{istDate(v.expectedAt)}, {istClock(v.expectedAt)}{v.expectedUntil ? ` – ${istClock(v.expectedUntil)}` : ""}</dd></div>
              {access.view ? <div><dt>ID shown</dt><dd>{v.visitor.idLast4 ? `${v.visitor.idType ?? "ID"} ending ${v.visitor.idLast4}` : "—"}</dd></div> : null}
              <div><dt>Guests · vehicle</dt><dd>{v.guests || "None"}{v.vehicleNumber ? ` · ${v.vehicleNumber}` : ""}</dd></div>
              {v.purposeNote ? <div style={{ gridColumn: "1 / -1" }}><dt>Note</dt><dd>{v.purposeNote}</dd></div> : null}
              {v.cancelReason ? <div style={{ gridColumn: "1 / -1" }}><dt>Cancelled because</dt><dd>{v.cancelReason}</dd></div> : null}
            </dl>
          </section>

          <section className={s.panel} aria-label="What happened">
            <header className={s.panelHead}><h2>What happened</h2></header>
            <ol className={s.timeline}>
              {timeline.map((t, i) => <li key={i}>{t.text}<time dateTime={t.at.toISOString()}>{istDate(t.at)}, {istClock(t.at)}</time></li>)}
            </ol>
          </section>
        </div>

        <div className="stack gap-4">
          {open && (access.view || isHost) ? (
            <section className={s.panel} aria-label="Pass">
              <header className={s.panelHead}><h2>Pass</h2></header>
              <div className={s.pass}>
                <span dangerouslySetInnerHTML={{ __html: qrSvg(`${PASS_QR_PREFIX}${v.passCode}`, { color: "#2a1910" }) }} />
                <span className={s.code}>{formatPassCode(v.passCode)}</span>
                <span className="text-sm muted">The visitor shows this at reception or types it at the lobby kiosk.</span>
                <a className="btn sm" href={passUrl(viewer, v.passToken)} target="_blank" rel="noreferrer">Open the visitor&apos;s pass page</a>
              </div>
            </section>
          ) : null}

          <section className={s.panel} aria-label="Actions">
            <header className={s.panelHead}><h2>Next step</h2></header>
            <div className={s.actions}>
              {v.status === "PENDING_APPROVAL" && (isHost || access.manage) ? (
                <><p className="text-sm" style={{ margin: 0 }}>{v.visitor.fullName} is waiting at reception. Let them in?</p><DecideButtons visitId={v.id} /></>
              ) : null}
              {v.status === "INVITED" && access.manage ? <CheckInButton visitId={v.id} needsNda={settings.requireNda && !v.ndaAcceptedAt} needsId={settings.requireIdProof && !v.visitor.idLast4} /> : null}
              {v.status === "CHECKED_IN" && access.manage ? <CheckOutButton visitId={v.id} /> : null}
              {open && (isHost || access.manage) ? <CancelButton visitId={v.id} /> : null}
              {!open && v.status !== "CHECKED_IN" ? <p className="text-sm muted" style={{ margin: 0 }}>This visit is closed.</p> : null}
              {v.status === "CHECKED_IN" && !access.manage ? <p className="text-sm muted" style={{ margin: 0 }}>On site for {formatMinutes(minutesOnSite(v.checkedInAt, null, now))}. The front desk checks them out.</p> : null}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
