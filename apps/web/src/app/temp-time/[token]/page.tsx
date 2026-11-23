import type { Metadata } from "next";
import { placementForTemp, staffWeekStart } from "@keka/services";
import { throttled, clientIp } from "@/lib/throttle";
import { TimesheetForm } from "@/app/(app)/staffing/_forms";
import { tempTimesheetAction } from "./actions";
import s from "./public.module.css";

export const metadata: Metadata = { title: "My timesheet", robots: { index: false, follow: false }, referrer: "no-referrer" };
export const dynamic = "force-dynamic";

const DAY = 86_400_000;
const ymd = (d: Date) => d.toISOString().slice(0, 10);

/**
 * A temp's own timesheet link: enter the week day by day and submit it; the
 * client's approver is emailed to approve. The last weeks and their status
 * are listed. No login; the link stops working when the placement ends.
 */
export default async function TempTimePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const ip = (await clientIp()) ?? "unknown";
  if (throttled(`temp-view|${ip}`, 60, 10 * 60_000)) return <Frame><p className={s.sub}>Too many requests just now. Try again in a few minutes.</p></Frame>;
  const p = await placementForTemp(token);
  if (!p) return <Frame><h1 className={s.title}>Link not active</h1><p className={s.sub}>This assignment has ended or the link was replaced. Ask your recruiter.</p></Frame>;
  const thisWeek = staffWeekStart(new Date());
  const first = staffWeekStart(p.startDate);
  const weeks: Array<{ value: string; label: string; days?: number[] }> = [];
  for (let w = thisWeek.getTime(); w >= first.getTime() && weeks.length < 6; w -= 7 * DAY) {
    const ws = new Date(w);
    if (p.endDate && ws > p.endDate) continue;
    const sheet = p.timesheets.find((t) => t.weekStart.getTime() === w);
    if (sheet && !["DRAFT", "REJECTED"].includes(sheet.status)) continue;
    weeks.push({ value: ymd(ws), label: `Week of ${ymd(ws)}${sheet?.status === "REJECTED" ? " (sent back)" : sheet ? " (draft)" : ""}`, days: sheet?.days.map(Number) });
  }
  return (
    <Frame company={p.tenant.name}>
      <h1 className={s.title}>Hi {p.candidate.firstName}</h1>
      <p className={s.sub}>{p.jobOrder.title} at {p.client.name} · {p.number}. Enter your {p.rateUnit === "DAY" ? "days" : "hours"} for each day.</p>
      {weeks.length ? <TimesheetForm weeks={weeks} unit={p.rateUnit} action={tempTimesheetAction} token={token} /> : <p className={s.sub}>Every week so far is submitted.</p>}
      {p.timesheets.length ? (
        <table className="data" style={{ marginTop: 18 }}>
          <thead><tr><th>Week</th><th className="num">Total</th><th>Status</th></tr></thead>
          <tbody>{p.timesheets.map((t) => <tr key={t.id}><td>{ymd(t.weekStart)}</td><td className="num">{Number(t.units)}</td><td>{t.status.charAt(0) + t.status.slice(1).toLowerCase()}{t.rejectReason ? ` — ${t.rejectReason}` : ""}</td></tr>)}</tbody>
        </table>
      ) : null}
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
