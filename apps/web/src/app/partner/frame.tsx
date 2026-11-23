import type { ReactNode } from "react";
import type { PartnerViewer } from "@/lib/partner/session";
import { partnerSignOutAction } from "./actions";
import s from "./partner.module.css";

export function PartnerFrame({ partner, children }: { partner: PartnerViewer; children: ReactNode }) {
  return (
    <>
      <header className={s.top}>
        <span className={s.logo}>BOSS<small>HR</small></span>
        <span className={s.firm}>{partner.firm} · Accountant portal</span>
        <span className={s.who}>{partner.name}</span>
        <form action={partnerSignOutAction}><button className={s.out} type="submit">Sign out</button></form>
      </header>
      <main className={s.main}>{children}</main>
    </>
  );
}
