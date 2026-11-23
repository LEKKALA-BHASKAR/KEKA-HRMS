import type { Metadata } from "next";
import { VerifyForm } from "./verify";
import s from "./public.module.css";

export const metadata: Metadata = { title: "Employment verification", robots: { index: false, follow: false }, referrer: "no-referrer" };
export const dynamic = "force-dynamic";

/**
 * A verifier's page: with the link and the PIN the employee gave them, they
 * see only what the employee chose to share. Wrong PINs are counted (five
 * close the link) and every view is logged for the employee to see.
 */
export default async function VerifyEmploymentPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return (
    <main className={s.page}>
      <div className={s.card}>
        <div className={s.brand}><span className={s.mark}>B</span>Employment verification</div>
        <h1 className={s.title}>Verify employment</h1>
        <p className={s.sub}>Enter the 6-digit PIN the employee gave you. Only what they chose to share is shown.</p>
        <VerifyForm token={token} />
        <p className={s.foot}>Verification by BOSS HR</p>
      </div>
    </main>
  );
}
