import Link from "next/link";
import { forbidden } from "next/navigation";
import { prisma } from "@keka/db";
import { vmsSettings, formatPassCode, istClock, istDate, VISIT_STATUS_LABEL, VISIT_PURPOSE_LABEL } from "@keka/services";
import { requireViewer } from "@/lib/context";
import { PageHead, Card, Badge } from "@/components/ui";
import { visitorAccess, siteOptions } from "@/lib/visitors";
import { InviteForm, DecideButtons, CancelButton } from "../../visitors/_forms";
import s from "../../visitors/visitors.module.css";

export const metadata = { title: "My visitors — BOSS-HR" };

/**
 * Me › Visitors: invite a guest in under a minute — they get a pass by email
 * and the front desk sees them on today's list — and decide walk-ins who ask
 * for you at reception.
 */
export default async function MyVisitorsPage({ searchParams }: { searchParams: Promise<{ invited?: string; new?: string }> }) {
  const viewer = await requireViewer();
  const access = visitorAccess(viewer);
  if (!access.invite || !viewer.employee) forbidden();
  const sp = await searchParams;
  const me = viewer.employee;
  const [settings, sites, myLoc, upcoming, past] = await Promise.all([
    vmsSettings(viewer.tenantId),
    siteOptions(viewer.tenantId),
    prisma.employee.findUnique({ where: { id: me.id }, select: { locationId: true } }),
    prisma.visit.findMany({
      where: { tenantId: viewer.tenantId, hostEmployeeId: me.id, status: { in: ["PENDING_APPROVAL", "INVITED", "CHECKED_IN"] } },
      include: { visitor: { select: { fullName: true, company: true } }, location: { select: { name: true } } }, orderBy: [{ status: "desc" }, { expectedAt: "asc" }],
    }),
    prisma.visit.findMany({
      where: { tenantId: viewer.tenantId, hostEmployeeId: me.id, status: { in: ["CHECKED_OUT", "CANCELLED", "DENIED", "NO_SHOW"] } },
      include: { visitor: { select: { fullName: true, company: true } } }, orderBy: { expectedAt: "desc" }, take: 15,
    }),
  ]);
  const invited = sp.invited ? upcoming.find((v) => v.id === sp.invited) : null;
  const today = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);

  return (
    <div className="stack gap-4">
      <PageHead title="My visitors" subtitle="Invite guests, see who is on their way, and let in walk-ins who ask for you" />
      {invited ? (
        <div className="callout success">
          Invitation ready for {invited.visitor.fullName}. Their pass code is <strong className="mono">{formatPassCode(invited.passCode)}</strong>{" "}
          — <Link href={`/visitors/${invited.id}`}>open the pass</Link> to share its QR.
        </div>
      ) : null}

      <div className={s.columns}>
        <section className={s.panel} aria-label="Upcoming">
          <header className={s.panelHead}><h2>Upcoming and on site <span className={s.count}>{upcoming.length}</span></h2></header>
          {upcoming.length === 0 ? <p className={s.empty}>No visitors expected. Invite one with the form.</p> : (
            <ul className={s.list}>
              {upcoming.map((v) => (
                <li key={v.id} className={s.item}>
                  <div className={s.itemText}>
                    <Link href={`/visitors/${v.id}`} className={s.itemTitle}>{v.visitor.fullName}{v.visitor.company ? <span className="muted" style={{ fontWeight: 400 }}> · {v.visitor.company}</span> : null}</Link>
                    <span className={s.itemMeta}>{VISIT_PURPOSE_LABEL[v.purpose]} · {istDate(v.expectedAt)}, {istClock(v.expectedAt)}{v.location ? ` · ${v.location.name}` : ""}</span>
                  </div>
                  <Badge tone={v.status === "CHECKED_IN" ? "success" : v.status === "PENDING_APPROVAL" ? "warning" : "info"}>{VISIT_STATUS_LABEL[v.status]}</Badge>
                  <div className={s.itemActions}>
                    {v.status === "PENDING_APPROVAL" ? <DecideButtons visitId={v.id} /> : v.status === "INVITED" ? <CancelButton visitId={v.id} /> : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <Card title="Invite a visitor" description="They get an email with a pass code and QR to show at reception.">
          <InviteForm desk={false} hosts={[]} sites={sites} today={today} defaultSite={myLoc?.locationId ?? null} defaultDuration={settings.defaultVisitMinutes}
            purposes={Object.entries(VISIT_PURPOSE_LABEL).map(([value, label]) => ({ value, label }))} />
        </Card>
      </div>

      {past.length ? (
        <section className={s.panel} aria-label="Past visits">
          <header className={s.panelHead}><h2>Past visits</h2></header>
          <ul className={s.list}>
            {past.map((v) => (
              <li key={v.id} className={s.item}>
                <div className={s.itemText}>
                  <Link href={`/visitors/${v.id}`} className={s.itemTitle}>{v.visitor.fullName}</Link>
                  <span className={s.itemMeta}>{istDate(v.expectedAt)} · {VISIT_STATUS_LABEL[v.status]}</span>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
