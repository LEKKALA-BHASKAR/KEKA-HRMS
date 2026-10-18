import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "@keka/db";
import { PERMISSIONS } from "@keka/rbac";
import { isMyPayHidden } from "@keka/services";
import { requireViewer, can, type Viewer } from "@/lib/context";
import { Avatar } from "@/components/avatar";
import { teamAttention, operationsAttention, type AttentionItem } from "@/lib/attention";
import { clockGeo } from "@/lib/clock-geo";
import {
  istToday, myPlacement, myLeaveBalances, upcomingHolidays, myPunchesToday, liveAnnouncements, celebrations, longDayLabel,
} from "./home/_lib/data";
import { takeActionSources } from "./inbox/_take/registry";
import type { TakeSource } from "./inbox/_take/types";
import type { ListItem } from "./inbox/_ui/panes";
import { LiveTime, ClockControls } from "./home/_components/time-widget";
import { QuickDecide } from "./home/_components/quick-decide";
import t from "./home/today.module.css";

export const metadata = { title: "Home — BOSS-HR" };

const P = PERMISSIONS;
type SP = Record<string, string | string[] | undefined>;

/** Links into the company wall from before it had its own page keep working. */
const WALL_PARAMS = ["compose", "holidays", "wish", "for", "edit", "add", "widget", "feed", "take"];

const inr = (n: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(n);
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const shortDate = (d: Date) => `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const REQUEST_LABEL: Record<string, string> = {
  ADJUSTMENT: "Attendance correction", REGULARISATION: "Regularisation", PARTIAL_DAY: "Partial day",
  WORK_FROM_HOME: "Work from home", ON_DUTY: "On duty", REMOTE_CLOCK_IN: "Remote clock-in", GEOFENCE_EXCEPTION: "Clock-in outside workplace",
};

/**
 * Home: the viewer's own day, in the order they need it — clock in, decide
 * what is waiting on them (approving in place), see where their own
 * requests stand, then their balances, pay and what is coming up. Managers
 * see their team's day and HR sees the organisation's; the company's news
 * stays a glance, with the full wall one click away.
 */
export default async function HomePage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  if (WALL_PARAMS.some((k) => sp[k] !== undefined)) {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) if (typeof v === "string") q.set(k, v);
    redirect(`/wall?${q.toString()}`);
  }

  const viewer = await requireViewer();
  const today = istToday();
  const me = await myPlacement(viewer);
  const emp = viewer.employee;
  const payrollOn = !viewer.tenant.disabledModules.includes("payroll");

  const [needs, mine, balances, holidays, punches, policyCount, geo, pay, team, ops, news, parties, myLeaveAhead] = await Promise.all([
    needsYou(viewer),
    emp ? myRequests(viewer) : Promise.resolve([]),
    emp ? myLeaveBalances(viewer, today) : Promise.resolve([]),
    upcomingHolidays(viewer, today, me?.locationId),
    emp ? myPunchesToday(viewer, today) : Promise.resolve([]),
    emp
      ? prisma.employeeTimePolicy.count({ where: { employeeId: emp.id, effectiveFrom: { lte: today.date }, OR: [{ effectiveTo: null }, { effectiveTo: { gte: today.date } }] } })
      : Promise.resolve(0),
    emp ? clockGeo(emp.id) : Promise.resolve(null),
    emp && payrollOn ? lastPay(viewer) : Promise.resolve(null),
    teamAttention(viewer),
    operationsAttention(viewer),
    can(viewer, P.ANNOUNCEMENT_VIEW) ? liveAnnouncements(viewer, me, 2) : Promise.resolve([]),
    celebrations(viewer, today),
    emp
      ? prisma.leaveRequest.findMany({
          where: { employeeId: emp.id, tenantId: viewer.tenantId, status: "APPROVED", toDate: { gte: today.date } },
          orderBy: { fromDate: "asc" }, take: 3,
          select: { id: true, fromDate: true, toDate: true, totalDays: true, leaveType: { select: { name: true } } },
        })
      : Promise.resolve([]),
  ]);

  const firstName = (emp?.displayName ?? viewer.user.email).split(/[\s@]/)[0];
  const hour = Number(new Date().toLocaleString("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", hour12: false }));
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const last = punches[punches.length - 1];
  const clockedIn = last?.direction === 0;
  const nextHoliday = holidays[0];
  const todayParties = parties.flatMap((g) => g.today.map((p) => ({ ...p, kind: g.key })));

  // One sentence that says what the day holds.
  const summary = [
    needs.total ? `${plural(needs.total, "approval")} waiting on you` : null,
    mine.length ? `${plural(mine.length, "request")} of yours in progress` : null,
    nextHoliday ? `${nextHoliday.name} ${nextHoliday.inDays === 0 ? "is today" : nextHoliday.inDays === 1 ? "is tomorrow" : `in ${nextHoliday.inDays} days`}` : null,
  ].filter(Boolean) as string[];

  return (
    <div className={t.page}>
      <section className={t.hero} aria-label="Today">
        <div className={t.heroText}>
          <p className={t.date}>{longDayLabel(today.date)}</p>
          <h1 className={t.hello}>{greeting}, {firstName}</h1>
          <p className={t.summary}>{summary.length ? summary.join(" · ") : "Nothing is waiting on you. Have a good day."}</p>
        </div>
        {emp ? (
          <div className={t.clockCard}>
            <div className={t.clockHead}>
              <span className={t.clockLabel}>{clockedIn ? "You are clocked in" : punches.length ? "You have clocked out" : "Not clocked in yet"}</span>
              {last ? <span className={t.clockMeta}>Last punch {last.timestamp.toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" })}</span> : null}
            </div>
            {policyCount === 0 && punches.length === 0 ? (
              <p className={t.clockNote}>No shift or attendance policy is assigned to you yet. <Link href="/me/attendance">Attendance</Link></p>
            ) : (
              <div className={t.clockRow}>
                <LiveTime initialIso={new Date().toISOString()} />
                <ClockControls clockedIn={clockedIn} sinceIso={clockedIn ? last.timestamp.toISOString() : null} geo={geo} look="app" />
              </div>
            )}
          </div>
        ) : null}
      </section>

      <div className={t.grid}>
        <div className={t.main}>
          <Card title="Needs you" count={needs.total} action={needs.total ? { href: "/inbox", label: "Open inbox" } : undefined}>
            {needs.rows.length === 0 ? (
              <Calm>Nothing is waiting for your approval.</Calm>
            ) : (
              <ul className={t.list}>
                {needs.rows.map(({ src, it }) => {
                  const href = `/inbox?cat=${encodeURIComponent(src.key)}&id=${encodeURIComponent(it.id)}`;
                  const who = it.person?.name ?? it.heading ?? it.title;
                  return (
                    <li key={`${src.key}:${it.id}`} className={t.row}>
                      <Avatar name={who} photoUrl={it.person?.photoUrl ?? null} size={36} />
                      <div className={t.rowText}>
                        <Link href={href} className={t.rowTitle}>{it.person ? it.person.name : it.heading ?? it.title}</Link>
                        <span className={t.rowMeta}>{it.person ? it.title : src.label}{it.tag ? ` · ${it.tag}` : ""}</span>
                      </div>
                      {src.bulk ? <QuickDecide entity={src.bulk.entity} requestId={it.id} reviewHref={href} who={who} /> : <Link href={href} className="btn sm">Open</Link>}
                    </li>
                  );
                })}
              </ul>
            )}
            {needs.more > 0 ? <p className={t.more}><Link href="/inbox">{plural(needs.more, "more item")} in your inbox →</Link></p> : null}
          </Card>

          {emp ? (
            <Card title="Your requests" action={{ href: "/me/requests", label: "All requests" }}>
              {mine.length === 0 ? (
                <Calm>No requests in progress. <Link href="/me/leave?apply=1">Apply leave</Link> or <Link href="/me/attendance?request=WFH">ask to work from home</Link>.</Calm>
              ) : (
                <ul className={t.list}>
                  {mine.map((r) => (
                    <li key={r.key} className={t.row}>
                      <span className={t.kind} data-kind={r.kind}>{r.kindLabel}</span>
                      <div className={t.rowText}>
                        <Link href={r.href} className={t.rowTitle}>{r.title}</Link>
                        <span className={t.rowMeta}>{r.meta}</span>
                      </div>
                      <span className={t.pending}>{r.status}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          ) : null}

          {team.length ? <Attention title="Your team today" items={team} /> : null}
          {ops.length ? <Attention title="Across the organisation" items={ops} /> : null}
        </div>

        <aside className={t.side}>
          {emp && balances.length ? (
            <Card title="Leave balance" action={{ href: "/me/leave?apply=1", label: "Apply" }}>
              <ul className={t.balances}>
                {balances.slice(0, 4).map((b) => {
                  const pct = b.total > 0 ? Math.min(100, Math.round((b.available / b.total) * 100)) : 0;
                  return (
                    <li key={b.id}>
                      <div className={t.balHead}><span>{b.name}</span><strong>{fmtDays(b.available)}<small> / {fmtDays(b.total)}</small></strong></div>
                      <div className={t.bar} role="img" aria-label={`${fmtDays(b.available)} of ${fmtDays(b.total)} days left`}><span style={{ width: `${pct}%` }} /></div>
                    </li>
                  );
                })}
              </ul>
            </Card>
          ) : null}

          {pay ? (
            <Card title="Pay" action={{ href: "/finances/pay", label: "Payslips" }}>
              <div className={t.pay}>
                <span className={t.payLabel}>Net pay for {MONTHS[pay.month - 1]} {pay.year}</span>
                <strong className={t.payValue}>{inr(pay.net)}</strong>
              </div>
            </Card>
          ) : null}

          <Card title="Coming up" action={{ href: "/wall?holidays=" + today.year, label: "Holidays" }}>
            {holidays.length === 0 && myLeaveAhead.length === 0 ? <Calm>No holidays or leave coming up.</Calm> : (
              <ul className={t.upcoming}>
                {myLeaveAhead.map((l) => (
                  <li key={l.id}>
                    <DateTile d={l.fromDate} tone="leave" />
                    <div><strong>Your {l.leaveType.name.toLowerCase()}</strong><span>{shortDate(l.fromDate)}{l.toDate.getTime() !== l.fromDate.getTime() ? ` – ${shortDate(l.toDate)}` : ""} · {fmtDays(Number(l.totalDays))} {Number(l.totalDays) === 1 ? "day" : "days"}</span></div>
                  </li>
                ))}
                {holidays.slice(0, 3).map((h) => (
                  <li key={h.id}>
                    <DateTile d={new Date(h.iso)} tone="holiday" />
                    <div><strong>{h.name}</strong><span>{h.inDays === 0 ? "Today" : h.inDays === 1 ? "Tomorrow" : `In ${h.inDays} days`}{h.optional ? " · optional" : ""}</span></div>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="Company" action={{ href: "/wall", label: "Open wall" }}>
            {news.length === 0 && todayParties.length === 0 ? <Calm>No announcements or celebrations today.</Calm> : null}
            {news.length ? (
              <ul className={t.news}>
                {news.map((a) => (
                  <li key={a.id}>
                    <Link href={`/announcements/${a.id}`}><strong>{a.title}</strong></Link>
                    <span>{a.excerpt}</span>
                    {a.needsAck ? <span className={t.ack}>Needs your acknowledgement</span> : null}
                  </li>
                ))}
              </ul>
            ) : null}
            {todayParties.length ? (
              <div className={t.parties}>
                <span className={t.partiesLabel}>Celebrating today</span>
                <div className={t.partyList}>
                  {todayParties.slice(0, 6).map((p) => (
                    <Link key={`${p.kind}:${p.id}`} href={`/wall?wish=${p.id}&for=${p.kind === "birthdays" ? "BIRTHDAY" : p.kind === "anniversaries" ? "WORK_ANNIVERSARY" : "NEW_JOINEE"}`} className={t.party} title={`${p.name} — ${p.kind === "birthdays" ? "birthday" : p.kind === "anniversaries" ? "work anniversary" : "new joiner"}`}>
                      <Avatar name={p.name} photoUrl={p.photoUrl} size={32} />
                      <span>{p.name.split(" ")[0]}</span>
                    </Link>
                  ))}
                </div>
              </div>
            ) : null}
          </Card>
        </aside>
      </div>
    </div>
  );
}

const fmtDays = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

function Card({ title, count, action, children }: { title: string; count?: number; action?: { href: string; label: string }; children: React.ReactNode }) {
  return (
    <section className={t.card} aria-label={title}>
      <header className={t.cardHead}>
        <h2>{title}{count ? <span className={t.cardCount}>{count}</span> : null}</h2>
        {action ? <Link href={action.href} className={t.cardAction}>{action.label}</Link> : null}
      </header>
      {children}
    </section>
  );
}

function Calm({ children }: { children: React.ReactNode }) {
  return <p className={t.calm}>{children}</p>;
}

function DateTile({ d, tone }: { d: Date; tone: "leave" | "holiday" }) {
  return (
    <span className={t.tile} data-tone={tone} aria-hidden="true">
      <span>{MONTHS[d.getUTCMonth()]}</span>
      <strong>{d.getUTCDate()}</strong>
    </span>
  );
}

function Attention({ title, items }: { title: string; items: AttentionItem[] }) {
  return (
    <Card title={title}>
      <ul className={t.attn}>
        {items.map((a) => (
          <li key={a.title} data-severity={a.severity}>
            <Link href={a.href}>
              <span className={t.attnDot} aria-hidden="true" />
              <span className={t.rowText}>
                <span className={t.rowTitle}>{a.title}</span>
                <span className={t.rowMeta}>{a.detail}</span>
              </span>
              <span className="sr-only">{a.severity === "red" ? "Urgent" : a.severity === "amber" ? "Needs attention" : "Fine"}</span>
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** The newest items waiting on the viewer, across Inbox categories. */
async function needsYou(viewer: Viewer): Promise<{ total: number; more: number; rows: Array<{ src: TakeSource; it: ListItem }> }> {
  const sources = await takeActionSources(viewer);
  const counts = await Promise.all(sources.map((s) => s.count()));
  const live = sources.map((src, i) => ({ src, count: counts[i] })).filter((x) => x.count > 0);
  const total = live.reduce((a, x) => a + x.count, 0);
  const lists = await Promise.all(live.slice(0, 5).map(async ({ src }) => (await src.list()).slice(0, 5).map((it) => ({ src, it }))));
  const rows = lists.flat().sort((a, b) => b.it.at.getTime() - a.it.at.getTime()).slice(0, 6);
  return { total, more: Math.max(0, total - rows.length), rows };
}

interface MyRequest { key: string; kind: "leave" | "attendance" | "expense" | "ticket"; kindLabel: string; title: string; meta: string; status: string; href: string }

/** The viewer's own requests still waiting on someone else. */
async function myRequests(viewer: Viewer): Promise<MyRequest[]> {
  const id = viewer.employee!.id;
  const tenantId = viewer.tenantId;
  const [leave, attendance, claims, tickets] = await Promise.all([
    prisma.leaveRequest.findMany({
      where: { employeeId: id, tenantId, status: "PENDING" }, orderBy: { createdAt: "desc" }, take: 4,
      select: { id: true, fromDate: true, toDate: true, totalDays: true, createdAt: true, leaveType: { select: { name: true } } },
    }),
    prisma.attendanceRequest.findMany({
      where: { employeeId: id, tenantId, status: "PENDING" }, orderBy: { createdAt: "desc" }, take: 4,
      select: { id: true, type: true, fromDate: true, createdAt: true },
    }),
    prisma.expenseClaim.findMany({
      where: { employeeId: id, tenantId, stage: { in: ["SUBMITTED", "PARTIALLY_APPROVED", "PAYMENT_PENDING"] } }, orderBy: { createdAt: "desc" }, take: 3,
      select: { id: true, title: true, claimNumber: true, claimedTotal: true, stage: true, createdAt: true },
    }),
    prisma.helpdeskTicket.findMany({
      where: { employeeId: id, tenantId, status: { in: ["OPEN", "IN_PROGRESS", "WAITING_ON_EMPLOYEE", "ON_HOLD"] } }, orderBy: { createdAt: "desc" }, take: 3,
      select: { id: true, number: true, subject: true, status: true, createdAt: true },
    }),
  ]);
  const rows: Array<MyRequest & { at: Date }> = [
    ...leave.map((l) => ({
      key: `l:${l.id}`, kind: "leave" as const, kindLabel: "Leave", at: l.createdAt, href: "/me/leave",
      title: `${l.leaveType.name}, ${shortDate(l.fromDate)}${l.toDate.getTime() !== l.fromDate.getTime() ? ` – ${shortDate(l.toDate)}` : ""}`,
      meta: `${fmtDays(Number(l.totalDays))} ${Number(l.totalDays) === 1 ? "day" : "days"}`, status: "Waiting for approval",
    })),
    ...attendance.map((a) => ({
      key: `a:${a.id}`, kind: "attendance" as const, kindLabel: "Attendance", at: a.createdAt, href: "/me/attendance",
      title: `${REQUEST_LABEL[a.type] ?? a.type}, ${shortDate(a.fromDate)}`, meta: `Asked ${shortDate(a.createdAt)}`, status: "Waiting for approval",
    })),
    ...claims.map((c) => ({
      key: `e:${c.id}`, kind: "expense" as const, kindLabel: "Expense", at: c.createdAt, href: "/me/expenses",
      title: c.title || c.claimNumber, meta: `${c.claimNumber} · ${inr(Number(c.claimedTotal))}`,
      status: c.stage === "PAYMENT_PENDING" ? "Approved, payment due" : c.stage === "PARTIALLY_APPROVED" ? "Partly approved" : "Waiting for approval",
    })),
    ...tickets.map((tk) => ({
      key: `t:${tk.id}`, kind: "ticket" as const, kindLabel: "Ticket", at: tk.createdAt, href: "/me/helpdesk",
      title: tk.subject, meta: `#${tk.number}`,
      status: tk.status === "WAITING_ON_EMPLOYEE" ? "Waiting on you" : tk.status === "IN_PROGRESS" ? "Being worked on" : tk.status === "ON_HOLD" ? "On hold" : "Open",
    })),
  ];
  return rows.sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, 6).map(({ at: _at, ...r }) => r);
}

/** The viewer's latest released payslip, unless the company hides pay from employees. */
async function lastPay(viewer: Viewer): Promise<{ net: number; month: number; year: number } | null> {
  if (await isMyPayHidden(viewer.tenantId)) return null;
  const slip = await prisma.payslip.findFirst({
    where: { employeeId: viewer.employee!.id, status: "RELEASED", isSegregated: false, run: { tenantId: viewer.tenantId } },
    orderBy: [{ year: "desc" }, { month: "desc" }],
    select: { netPay: true, month: true, year: true },
  });
  return slip ? { net: Number(slip.netPay), month: slip.month, year: slip.year } : null;
}

