import type { ReactNode } from "react";
import Link from "next/link";
import { forbidden } from "next/navigation";
import { prisma } from "@keka/db";
import { vmsSettings, isOverstay, minutesOnSite, formatMinutes, istClock, VISIT_PURPOSE_LABEL, VMS_ALERT_KINDS, VMS_EVENT_LABEL } from "@keka/services";
import { requireViewer } from "@/lib/context";
import { PageHead } from "@/components/ui";
import { Avatar } from "@/components/avatar";
import { visitorAccess, hostName, istDayBounds } from "@/lib/visitors";
import { PassBox, CheckInButton, CheckOutButton, DecideButtons, AckButton } from "./_forms";
import s from "./visitors.module.css";

export const metadata = { title: "Visitors — BOSS-HR" };

/**
 * Visitors › Today: the front desk's whole day on one screen — the pass box
 * for arrivals, walk-ins waiting for their host, who is expected, who is on
 * site (with overstays flagged) and who has left, plus device alerts.
 */
export default async function FrontDeskPage({ searchParams }: { searchParams: Promise<{ site?: string }> }) {
  const viewer = await requireViewer();
  const access = visitorAccess(viewer);
  if (!access.view) forbidden();
  const sp = await searchParams;
  const now = new Date();
  const { start, end } = istDayBounds(now);
  const sites = await prisma.location.findMany({ where: { tenantId: viewer.tenantId }, select: { id: true, name: true }, orderBy: { name: "asc" } });
  const site = sites.find((x) => x.id === sp.site)?.id ?? null;
  const at = site ? { locationId: site } : {};

  const include = { visitor: true, host: { select: { firstName: true, lastName: true, displayName: true } }, location: { select: { name: true } } } as const;
  const [settings, waiting, expected, onSite, left, alerts] = await Promise.all([
    vmsSettings(viewer.tenantId),
    prisma.visit.findMany({ where: { tenantId: viewer.tenantId, status: "PENDING_APPROVAL", ...at }, include, orderBy: { createdAt: "asc" } }),
    prisma.visit.findMany({ where: { tenantId: viewer.tenantId, status: "INVITED", expectedAt: { gte: new Date(start.getTime() - 3 * 3_600_000), lt: end }, ...at }, include, orderBy: { expectedAt: "asc" } }),
    prisma.visit.findMany({ where: { tenantId: viewer.tenantId, status: "CHECKED_IN", ...at }, include, orderBy: { checkedInAt: "asc" } }),
    prisma.visit.findMany({ where: { tenantId: viewer.tenantId, status: "CHECKED_OUT", checkedOutAt: { gte: start, lt: end }, ...at }, include, orderBy: { checkedOutAt: "desc" }, take: 30 }),
    prisma.vmsEvent.findMany({ where: { tenantId: viewer.tenantId, kind: { in: VMS_ALERT_KINDS }, acknowledgedAt: null, ...at }, include: { device: { select: { name: true, zone: true } } }, orderBy: { occurredAt: "desc" }, take: 10 }),
  ]);
  const overstays = onSite.filter((v) => isOverstay(v, now, settings.overstayGraceMinutes));
  const people = onSite.reduce((a, v) => a + 1 + v.guests, 0);

  const who = (v: (typeof onSite)[number], when?: string, flags?: ReactNode) => (
    <div className={s.itemText}>
      <span className={s.itemLine}>
        <Link href={`/visitors/${v.id}`} className={s.itemTitle}>{v.visitor.fullName}</Link>
        {flags}
      </span>
      <span className={s.itemMeta}>
        {[when, v.visitor.company, `${VISIT_PURPOSE_LABEL[v.purpose]} with ${hostName(v.host)}`, v.location && !site ? v.location.name : null, v.guests ? `+${v.guests} guest${v.guests === 1 ? "" : "s"}` : null].filter(Boolean).join(" · ")}
      </span>
    </div>
  );

  return (
    <div className="stack gap-4">
      <PageHead
        title="Visitors today"
        subtitle={`${people} ${people === 1 ? "person" : "people"} on site as visitors · ${expected.length} expected · ${left.length} left today`}
        actions={
          <>
            {sites.length > 1 ? (
              <form className="row gap-1">
                <select name="site" className="select" defaultValue={site ?? ""} aria-label="Site">
                  <option value="">All sites</option>
                  {sites.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                </select>
                <button className="btn" type="submit">Show</button>
              </form>
            ) : null}
            <Link className="btn" href={`/visitors/roll-call${site ? `?site=${site}` : ""}`}>Roll-call</Link>
            {access.manage ? <Link className="btn primary" href="/visitors/new">Register a visitor</Link> : null}
          </>
        }
      />

      <div className={s.tiles}>
        <div className={s.tile}><strong>{onSite.length}</strong><span>On site{people > onSite.length ? ` (${people} with guests)` : ""}</span></div>
        <div className={s.tile}><strong>{expected.length}</strong><span>Expected today</span></div>
        <div className={s.tile} data-tone={waiting.length ? "wait" : undefined}><strong>{waiting.length}</strong><span>Waiting for host</span></div>
        <div className={s.tile} data-tone={overstays.length ? "alert" : undefined}><strong>{overstays.length}</strong><span>Overstaying</span></div>
        <div className={s.tile} data-tone={alerts.length ? "alert" : undefined}><strong>{alerts.length}</strong><span>Device alerts</span></div>
      </div>

      {access.manage ? <PassBox needsNda={settings.requireNda} /> : null}

      {alerts.length ? (
        <section className={s.panel} aria-label="Device alerts">
          <header className={s.panelHead}><h2>Device alerts <span className={s.count}>{alerts.length}</span></h2><Link href="/visitors/devices?tab=events" className="text-sm">All events</Link></header>
          <ul className={s.list}>
            {alerts.map((e) => (
              <li key={e.id} className={s.item}>
                <span className={s.flag}>{VMS_EVENT_LABEL[e.kind]}</span>
                <div className={s.itemText}>
                  <span className={s.itemTitle}>{e.personName ?? "Unidentified"} at {e.device?.zone ?? e.device?.name ?? "a device"}</span>
                  <span className={s.itemMeta}>{istClock(e.occurredAt)}{e.outcome ? ` · ${e.outcome}` : ""}</span>
                </div>
                {access.manage ? <div className={s.itemActions}><AckButton id={e.id} /></div> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className={s.columns}>
        {waiting.length ? (
          <section className={s.panel} aria-label="Waiting for host">
            <header className={s.panelHead}><h2>Waiting for host <span className={s.count}>{waiting.length}</span></h2></header>
            <ul className={s.list}>
              {waiting.map((v) => (
                <li key={v.id} className={s.item}>
                  <Avatar name={v.visitor.fullName} photoUrl={v.visitor.photoUrl} size={34} />
                  {who(v, `waiting ${formatMinutes(minutesOnSite(v.createdAt, null, now))}`)}
                  {access.manage ? <div className={s.itemActions}><DecideButtons visitId={v.id} /></div> : null}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <section className={s.panel} aria-label="Expected today">
          <header className={s.panelHead}><h2>Expected <span className={s.count}>{expected.length}</span></h2></header>
          {expected.length === 0 ? <p className={s.empty}>Nobody else is expected today.</p> : (
            <ul className={s.list}>
              {expected.map((v) => (
                <li key={v.id} className={s.item}>
                  <Avatar name={v.visitor.fullName} photoUrl={v.visitor.photoUrl} size={34} />
                  {who(v, istClock(v.expectedAt), v.watchlistHit ? <span className={`${s.flag} ${s.flagWarn}`}>Watchlist</span> : null)}
                  {access.manage ? (
                    <div className={s.itemActions}>
                      <CheckInButton visitId={v.id} needsNda={settings.requireNda && !v.ndaAcceptedAt} needsId={settings.requireIdProof && !v.visitor.idLast4} />
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className={s.panel} aria-label="On site">
          <header className={s.panelHead}><h2>On site <span className={s.count}>{onSite.length}</span></h2></header>
          {onSite.length === 0 ? <p className={s.empty}>No visitors on site.</p> : (
            <ul className={s.list}>
              {onSite.map((v) => {
                const over = overstays.includes(v);
                return (
                  <li key={v.id} className={s.item}>
                    <Avatar name={v.visitor.fullName} photoUrl={v.visitor.photoUrl} size={34} />
                    {who(v, `${v.badgeNumber ?? "No badge"} · ${formatMinutes(minutesOnSite(v.checkedInAt, null, now))}`, over ? <span className={s.flag}>Overstay</span> : null)}
                    {access.manage ? <div className={s.itemActions}><CheckOutButton visitId={v.id} /></div> : null}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className={s.panel} aria-label="Left today">
          <header className={s.panelHead}><h2>Left today <span className={s.count}>{left.length}</span></h2><Link href="/visitors/log" className="text-sm">Visitor log</Link></header>
          {left.length === 0 ? <p className={s.empty}>Nobody has left yet.</p> : (
            <ul className={s.list}>
              {left.map((v) => (
                <li key={v.id} className={s.item}>
                  {who(v, `${v.checkedInAt ? istClock(v.checkedInAt) : "—"} – ${v.checkedOutAt ? istClock(v.checkedOutAt) : "—"}`)}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
