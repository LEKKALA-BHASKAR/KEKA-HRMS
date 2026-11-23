import type { Metadata } from "next";
import { prisma } from "@keka/db";
import { throttled, clientIp } from "@/lib/throttle";
import { AnswerNps } from "./answer";
import s from "../../timesheet-approval/[token]/public.module.css";

export const metadata: Metadata = { title: "One quick question", robots: { index: false, follow: false }, referrer: "no-referrer" };
export const dynamic = "force-dynamic";

/**
 * The one-question survey sent when an assignment ends (Bullhorn's
 * NPS): temps rate the agency as an employer, client contacts rate the
 * service. No login; the link works once.
 */
export default async function NpsPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const ip = (await clientIp()) ?? "unknown";
  if (throttled(`nps-view|${ip}`, 60, 10 * 60_000)) return <Frame><p className={s.sub}>Too many requests just now. Try again in a few minutes.</p></Frame>;
  const n = token.length >= 20 ? await prisma.staffingNps.findUnique({ where: { token }, include: { tenant: { select: { name: true } }, placement: { select: { jobOrder: { select: { title: true } }, client: { select: { name: true } } } } } }) : null;
  if (!n) return <Frame><h1 className={s.title}>Link not active</h1><p className={s.sub}>This survey link is not valid.</p></Frame>;
  if (n.answeredAt) return <Frame company={n.tenant.name}><h1 className={s.title}>Thank you</h1><p className={s.sub}>You have already answered this survey.</p></Frame>;
  const q = n.respondent === "TEMP" ? `How likely are you to recommend working with ${n.tenant.name} to a friend?` : `How likely are you to recommend ${n.tenant.name} to a colleague?`;
  return (
    <Frame company={n.tenant.name}>
      <h1 className={s.title}>{q}</h1>
      <p className={s.sub}>About the {n.placement.jobOrder.title} assignment at {n.placement.client.name}.</p>
      <AnswerNps token={token} />
    </Frame>
  );
}

function Frame({ children, company }: { children: React.ReactNode; company?: string }) {
  return (
    <main className={s.page}>
      <div className={s.card}>
        {company ? <div className={s.brand}><span className={s.mark}>B</span>{company}</div> : null}
        {children}
        <p className={s.foot}>Surveys by BOSS HR</p>
      </div>
    </main>
  );
}
