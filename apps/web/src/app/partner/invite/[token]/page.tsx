import type { Metadata } from "next";
import { invitee } from "@/lib/partner/auth";
import { AcceptInvite } from "./form";
import s from "../../partner.module.css";

export const metadata: Metadata = { title: "Accept invitation — BOSS-HR", robots: { index: false, follow: false }, referrer: "no-referrer" };
export const dynamic = "force-dynamic";

export default async function PartnerInvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const u = await invitee(token);
  return (
    <main className={s.center}>
      <div className={s.box}>
        {u ? (
          <>
            <h1>Welcome, {u.name}</h1>
            <p>{u.firm.name} has been given access to a client on BOSS HR. Set your password to see it.</p>
            <AcceptInvite token={token} />
          </>
        ) : (
          <>
            <h1>Invitation not active</h1>
            <p>This link has expired or was already used. Ask your client to send it again, or sign in at /partner.</p>
          </>
        )}
      </div>
    </main>
  );
}
