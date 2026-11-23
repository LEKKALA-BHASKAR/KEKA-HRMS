"use client";

import { useState } from "react";
import { useForm } from "@/components/form";
import { decideTimesheetLinkAction } from "./actions";

export function DecideTimesheet({ token, approver }: { token: string; approver: string | null }) {
  const [state, act, pending] = useForm(decideTimesheetLinkAction);
  const [reject, setReject] = useState(false);
  if (state.ok) return <div className="callout success"><div>{state.message}</div></div>;
  return (
    <form action={act} className="stack gap-2">
      <input type="hidden" name="token" value={token} />
      {state.message ? <div className="callout danger"><div>{state.message}</div></div> : null}
      <label className="field"><span className="label">Your name</span><input name="name" className="input" defaultValue={approver ?? ""} required /></label>
      {reject ? <label className="field"><span className="label">What needs correcting?</span><textarea name="reason" className="textarea" rows={3} required /></label> : null}
      <div className="row gap-2">
        {!reject ? <button className="btn primary" type="submit" name="decision" value="approve" disabled={pending}>{pending ? "…" : "Approve"}</button> : null}
        {reject
          ? <><button className="btn danger" type="submit" name="decision" value="reject" disabled={pending}>Send back</button><button className="btn" type="button" onClick={() => setReject(false)}>Cancel</button></>
          : <button className="btn" type="button" onClick={() => setReject(true)}>Reject…</button>}
      </div>
    </form>
  );
}
