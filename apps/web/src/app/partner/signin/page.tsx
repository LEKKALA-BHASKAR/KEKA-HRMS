import { redirect } from "next/navigation";
import { getPartner } from "@/lib/partner/session";
import { PartnerSignIn } from "./form";
import s from "../partner.module.css";

export const metadata = { title: "Accountant sign in — BOSS-HR" };

export default async function PartnerSignInPage() {
  if (await getPartner()) redirect("/partner");
  return (
    <main className={s.center}>
      <div className={s.box}>
        <h1>BOSS HR for accountants</h1>
        <p>Sign in to see the companies that have given your firm access.</p>
        <PartnerSignIn />
      </div>
    </main>
  );
}
