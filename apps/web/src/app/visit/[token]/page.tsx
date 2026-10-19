import type { Metadata } from "next";
import { prisma } from "@keka/db";
import { qrSvg, formatPassCode, istClock, istDate, passWindow, PASS_QR_PREFIX, VISIT_PURPOSE_LABEL, DEFAULT_NDA } from "@keka/services";
import { throttled, clientIp } from "@/lib/throttle";
import { AcceptAgreement } from "./accept";
import s from "./pass.module.css";

/** The token is the address: keep it out of search engines and referrer logs. */
export const metadata: Metadata = { title: "Your visit pass", robots: { index: false, follow: false }, referrer: "no-referrer" };
export const dynamic = "force-dynamic";

/**
 * The visitor's own pass, from the link in their invitation: when and where
 * to come, whom they are seeing, and the code and QR to show at reception or
 * the lobby kiosk. When the company asks for one, they accept the visitor
 * agreement here before arriving. Nothing about the visitor beyond their
 * name is shown.
 */
export default async function PassPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const ip = (await clientIp()) ?? "unknown";
  if (throttled(`pass-view|${ip}`, 60, 10 * 60_000)) return <Frame><p className={s.note}>Too many requests just now. Try again in a few minutes.</p></Frame>;
  const v = token.length >= 20 ? await prisma.visit.findUnique({
    where: { passToken: token },
    include: {
      visitor: { select: { fullName: true } },
      host: { select: { firstName: true, lastName: true, displayName: true } },
      location: { select: { name: true, addressLine1: true, addressLine2: true, city: true } },
      tenant: { select: { name: true, vmsSettings: { select: { requireNda: true, ndaText: true } } } },
    },
  }) : null;
  if (!v) return <Frame><h1 className={s.title}>Pass not found</h1><p className={s.note}>This link is not valid. Ask your host to invite you again.</p></Frame>;

  const host = v.host.displayName ?? `${v.host.firstName} ${v.host.lastName}`;
  const open = v.status === "INVITED" || v.status === "PENDING_APPROVAL";
  const win = passWindow(v.expectedAt, v.expectedUntil);
  const expired = open && new Date() > win.to;
  const nda = v.tenant.vmsSettings?.requireNda ? v.tenant.vmsSettings.ndaText ?? DEFAULT_NDA : null;
  const closedText: Record<string, string> = {
    CHECKED_IN: "You are checked in. Welcome!", CHECKED_OUT: "This visit is over. Thank you for coming.",
    CANCELLED: "This visit was cancelled by your host.", DENIED: "This visit was not approved.", NO_SHOW: "This pass has expired.",
  };

  return (
    <Frame company={v.tenant.name}>
      <p className={s.kicker}>Visit pass</p>
      <h1 className={s.title}>{v.visitor.fullName}</h1>
      <p className={s.sub}>{VISIT_PURPOSE_LABEL[v.purpose]} with <strong>{host}</strong></p>

      {open && !expired ? (
        <>
          <div className={s.qr} dangerouslySetInnerHTML={{ __html: qrSvg(`${PASS_QR_PREFIX}${v.passCode}`, { color: "#2a1910", moduleSize: 5 }) }} />
          <p className={s.code} aria-label={`Pass code ${v.passCode.split("").join(" ")}`}>{formatPassCode(v.passCode)}</p>
          <p className={s.note}>Show this at reception, or scan it or type the code at the lobby kiosk.</p>
        </>
      ) : <p className={s.status}>{expired ? "This pass has expired. Ask your host for a new invitation." : closedText[v.status]}</p>}

      <dl className={s.facts}>
        <div><dt>When</dt><dd>{istDate(v.expectedAt)}, {istClock(v.expectedAt)}{v.expectedUntil ? ` – ${istClock(v.expectedUntil)}` : ""}</dd></div>
        <div><dt>Where</dt><dd>{v.location ? [v.location.name, v.location.addressLine1, v.location.addressLine2, v.location.city].filter(Boolean).join(", ") : v.tenant.name}</dd></div>
        {v.guests ? <div><dt>Guests</dt><dd>{v.guests} with you</dd></div> : null}
        {open ? <div><dt>Pass works</dt><dd>From {istClock(win.from)} on {istDate(win.from)} until {istClock(win.to)} on {istDate(win.to)}</dd></div> : null}
      </dl>

      {nda && open && !expired ? (
        <section className={s.nda}>
          <h2>Visitor agreement</h2>
          <p>{nda}</p>
          {v.ndaAcceptedAt ? <p className={s.accepted}>You accepted this on {istDate(v.ndaAcceptedAt)}. You&apos;re all set.</p> : <AcceptAgreement token={token} />}
        </section>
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
        <p className={s.foot}>Visitor management by BOSS HR</p>
      </div>
    </main>
  );
}
