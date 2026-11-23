"use client";

import { useForm } from "@/components/form";
import { partnerSignInAction } from "../actions";

export function PartnerSignIn() {
  const [state, act, pending] = useForm(partnerSignInAction);
  return (
    <form action={act} className="stack gap-2">
      {state.message ? <div className="callout danger"><div>{state.message}</div></div> : null}
      <label className="field"><span className="label">Email</span><input name="email" type="email" className="input" required autoComplete="username" /></label>
      <label className="field"><span className="label">Password</span><input name="password" type="password" className="input" required autoComplete="current-password" /></label>
      <button className="btn primary" type="submit" disabled={pending}>{pending ? "…" : "Sign in"}</button>
    </form>
  );
}
