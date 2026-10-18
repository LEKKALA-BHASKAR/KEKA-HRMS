"use client";

import Link from "next/link";
import { useActionState } from "react";
import { decideTimeRequestAction } from "@/app/actions/time-requests";
import type { ActionState } from "@/lib/forms";
import t from "../today.module.css";

/**
 * Approve from Home in one click. The decision runs through the same
 * server action as the Inbox, which re-checks the viewer's scope; a
 * rejection needs a reason, so it opens the request in the Inbox instead.
 */
export function QuickDecide({ entity, requestId, reviewHref, who }: { entity: string; requestId: string; reviewHref: string; who: string }) {
  const [state, action, pending] = useActionState(decideTimeRequestAction, {} as ActionState);
  if (state.ok) return <span className={t.decided} role="status">Approved</span>;
  return (
    <form action={action} className={t.decide}>
      <input type="hidden" name="entity" value={entity} />
      <input type="hidden" name="requestId" value={requestId} />
      <input type="hidden" name="decision" value="approve" />
      <Link href={reviewHref} className="btn sm">Review</Link>
      <button type="submit" className="btn sm primary" disabled={pending} aria-label={`Approve ${who}'s request`}>{pending ? "Approving…" : "Approve"}</button>
      {state.message && !state.ok ? <span className={t.decideError} role="alert">{state.message}</span> : null}
    </form>
  );
}
