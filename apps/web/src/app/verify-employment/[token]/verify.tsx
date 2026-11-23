"use client";

import { useForm } from "@/components/form";
import { verifyEmploymentAction } from "./actions";

const inr = (v: unknown) => (typeof v === "number" ? `₹${v.toLocaleString("en-IN")}` : "—");

export function VerifyForm({ token }: { token: string }) {
  const [state, act, pending] = useForm(verifyEmploymentAction);
  const d = state.data;
  if (state.ok && d) {
    const rows: Array<[string, unknown]> = [
      ["Employee", `${d.employee} (${d.employeeNumber})`], ["Employer", d.company],
      ["Status", d.status === "CURRENT" ? "Currently employed" : "Former employee"], ["Designation", d.designation ?? "—"], ["Department", d.department ?? "—"],
      ["Joined", d.joined], ...(d.left ? [["Left", d.left] as [string, unknown]] : []),
      ...(d.incomeBand ? [["Income", d.incomeBand] as [string, unknown]] : []),
      ...(d.annualCtc !== null && d.annualCtc !== undefined ? [["Annual CTC", inr(d.annualCtc)] as [string, unknown], ["Last month's net pay", inr(d.lastNetPay)] as [string, unknown]] : []),
    ];
    return (
      <div className="stack gap-2">
        <div className="callout success"><div><div className="callout-title">Employment verified</div><div className="text-sm">For {String(d.verifier)} — {String(d.purpose)}</div></div></div>
        <dl className="kv">{rows.map(([k, v]) => <div key={k} style={{ display: "contents" }}><dt>{k}</dt><dd>{String(v)}</dd></div>)}</dl>
        <p className="text-xs muted">Reference {String(d.reference)} · as of {String(d.asOf)} UTC. Shared with the employee's consent; this view is logged.</p>
        <button type="button" className="btn" onClick={() => window.print()}>Print</button>
      </div>
    );
  }
  return (
    <form action={act} className="stack gap-2">
      <input type="hidden" name="token" value={token} />
      {state.message && !state.ok ? <div className="callout danger"><div>{state.message}</div></div> : null}
      <label className="field"><span className="label">PIN from the employee</span><input name="pin" className="input mono" inputMode="numeric" pattern="\d{6}" maxLength={6} required autoComplete="off" style={{ letterSpacing: ".3em", fontSize: 20 }} /></label>
      <div><button className="btn primary" type="submit" disabled={pending}>{pending ? "…" : "Verify"}</button></div>
    </form>
  );
}
