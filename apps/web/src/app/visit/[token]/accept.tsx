"use client";

import { useActionState } from "react";
import { acceptPassAgreementAction } from "./actions";
import s from "./pass.module.css";

export function AcceptAgreement({ token }: { token: string }) {
  const [state, act, pending] = useActionState(acceptPassAgreementAction, {} as { ok?: boolean; message?: string });
  if (state.ok) return <p className={s.accepted} role="status">{state.message}</p>;
  return (
    <form action={act}>
      <input type="hidden" name="token" value={token} />
      <button type="submit" className="btn primary lg" disabled={pending}>{pending ? "Saving…" : "I agree"}</button>
      {state.message ? <p className={s.note} role="alert">{state.message}</p> : null}
    </form>
  );
}
