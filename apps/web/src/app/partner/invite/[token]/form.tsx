"use client";

import { useForm } from "@/components/form";
import { partnerAcceptAction } from "../../actions";

export function AcceptInvite({ token }: { token: string }) {
  const [state, act, pending] = useForm(partnerAcceptAction);
  return (
    <form action={act} className="stack gap-2">
      <input type="hidden" name="token" value={token} />
      {state.message ? <div className="callout danger"><div>{state.message}</div></div> : null}
      <label className="field"><span className="label">Choose a password</span><input name="password" type="password" className="input" required autoComplete="new-password" /><span className="hint">12+ characters with upper- and lower-case letters, a digit and a symbol.</span></label>
      <label className="field"><span className="label">Again</span><input name="confirm" type="password" className="input" required autoComplete="new-password" /></label>
      <button className="btn primary" type="submit" disabled={pending}>{pending ? "…" : "Set password and continue"}</button>
    </form>
  );
}
