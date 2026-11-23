"use client";

import { useForm } from "@/components/form";
import { confirmComplianceAction, undoComplianceAction } from "@/app/actions/compliance-hub";

export function ConfirmDone({ k, placeholder }: { k: string; placeholder: string }) {
  const [s, act, pending] = useForm(confirmComplianceAction);
  return (
    <form action={act} className="row gap-2 wrap">
      <input type="hidden" name="key" value={k} />
      <input name="note" className="input" placeholder={placeholder} aria-label="What was done" required style={{ width: 220 }} />
      <button className="btn sm" type="submit" disabled={pending}>Mark done</button>
      {s.message ? <span className="text-xs" style={{ color: s.ok ? "var(--success)" : "var(--danger)" }}>{s.message}</span> : null}
    </form>
  );
}

export function Reopen({ k }: { k: string }) {
  const [, act, pending] = useForm(undoComplianceAction);
  return <form action={act}><input type="hidden" name="key" value={k} /><button className="btn sm" type="submit" disabled={pending}>Re-open</button></form>;
}
