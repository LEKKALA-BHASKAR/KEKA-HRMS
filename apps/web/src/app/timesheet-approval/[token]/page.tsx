import type { Metadata } from "next";
import { timesheetForApproval } from "@keka/services";
import { throttled, clientIp } from "@/lib/throttle";
import { DecideTimesheet } from "./decide";
import s from "./public.module.css";

/** The token is the authority: keep it out of search engines and referrer logs. */
export const metadata: Metadata = { title: "Approve timesheet", robots: { index: false, follow: false }, referrer: "no-referrer" };
export const dynamic = "force-dynamic";

const DOW = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const inr = (v: number) => `₹${v.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

/**
 * A client contact's one-time link to approve a temp's week: the hours day
 * by day, overtime and the amount it will be billed, then approve or send
 * back with a reason. No login; the link works once and expires.
 */
export default async function ApproveTimesheetPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const ip = (await clientIp()) ?? "unknown";
  if (throttled(`ts-view|${ip}`, 60, 10 * 60_000)) return <Frame><p className={s.sub}>Too many requests just now. Try again in a few minutes.</p></Frame>;
  const t = await timesheetForApproval(token);
  if (!t) return <Frame><h1 className={s.title}>Link not active</h1><p className={s.sub}>This approval link has expired or was already used. Contact the staffing firm if the week still needs approval.</p></Frame>;
  const unit = t.unit === "DAY" ? "days" : "hours";
  return (
    <Frame company={t.company}>
      <h1 className={s.title}>{t.temp} — week of {t.weekStart.toISOString().slice(0, 10)}</h1>
      <p className={s.sub}>{t.role} at {t.client} · {t.placement}</p>
      <div className={s.days}>{DOW.map((d, i) => <div key={d}>{d}<strong>{t.days[i]}</strong></div>)}</div>
      <div className={s.total}><span>Total</span><strong>{t.units} {unit}{t.overtime ? ` (${t.overtime} overtime)` : ""}</strong></div>
      <div className={s.total}><span>To be billed</span><strong>{inr(t.billAmount)}</strong></div>
      {t.note ? <p className={s.sub}>Note: {t.note}</p> : null}
      <DecideTimesheet token={token} approver={t.approver} />
    </Frame>
  );
}

function Frame({ children, company }: { children: React.ReactNode; company?: string }) {
  return (
    <main className={s.page}>
      <div className={s.card}>
        {company ? <div className={s.brand}><span className={s.mark}>B</span>{company}</div> : null}
        {children}
        <p className={s.foot}>Timesheets by BOSS HR</p>
      </div>
    </main>
  );
}
