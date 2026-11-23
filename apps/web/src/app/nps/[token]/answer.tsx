"use client";

import { useState } from "react";
import { useForm } from "@/components/form";
import { answerNpsAction } from "./actions";
import s from "../../timesheet-approval/[token]/public.module.css";

export function AnswerNps({ token }: { token: string }) {
  const [state, act, pending] = useForm(answerNpsAction);
  const [score, setScore] = useState<number | null>(null);
  if (state.ok) return <p className={s.sub} role="status">{state.message}</p>;
  return (
    <form action={act}>
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="score" value={score ?? ""} />
      <div role="radiogroup" aria-label="Score from 0 to 10" style={{ display: "grid", gridTemplateColumns: "repeat(11, 1fr)", gap: 4, margin: "12px 0 4px" }}>
        {Array.from({ length: 11 }, (_, i) => (
          <button key={i} type="button" role="radio" aria-checked={score === i} onClick={() => setScore(i)} className={`btn sm${score === i ? " primary" : ""}`} style={{ padding: "8px 0", minWidth: 0 }}>{i}</button>
        ))}
      </div>
      <div className="row" style={{ justifyContent: "space-between", fontSize: 12, color: "var(--text-muted)" }}><span>Not likely</span><span>Very likely</span></div>
      <label className="stack gap-1" style={{ marginTop: 14, fontSize: 13 }}>Anything we should know? (optional)<textarea name="comment" rows={3} maxLength={1000} className="textarea" /></label>
      {state.message ? <p role="alert" style={{ color: "var(--danger)", fontSize: 13 }}>{state.message}</p> : null}
      <button type="submit" className="btn primary" disabled={pending || score === null} style={{ marginTop: 12 }}>{pending ? "Sending…" : "Send"}</button>
    </form>
  );
}
