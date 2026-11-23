"use client";

import { useForm, Field, TextInput, FormBanner, SubmitButton } from "@/components/form";
import { grantPartnerAction, revokePartnerAction } from "@/app/actions/partners";

export function GrantForm() {
  const [s, act, pending] = useForm(grantPartnerAction);
  return (
    <form action={act} className="stack gap-3">
      <FormBanner state={s} />
      <div className="grid grid-4">
        <Field label="Firm" name="firmName" state={s} hint="New firms only"><TextInput name="firmName" state={s} /></Field>
        <Field label="Accountant's name" name="name" state={s}><TextInput name="name" state={s} /></Field>
        <Field label="Accountant's email" name="email" state={s} required><TextInput name="email" type="email" state={s} required /></Field>
        <Field label="For how many days" name="days" state={s} hint="Leave empty for no end date"><TextInput name="days" type="number" min={1} max={730} state={s} /></Field>
      </div>
      <div className="row gap-4 wrap">
        <label className="checkbox-row"><input type="checkbox" name="scopes" value="PAYROLL" defaultChecked /><span className="text-sm">Payroll summaries</span></label>
        <label className="checkbox-row"><input type="checkbox" name="scopes" value="FILINGS" defaultChecked /><span className="text-sm">Statutory filings</span></label>
        <label className="checkbox-row"><input type="checkbox" name="scopes" value="REPORTS" /><span className="text-sm">Headcount reports</span></label>
      </div>
      <div><SubmitButton pending={pending} size="sm">Give access</SubmitButton></div>
    </form>
  );
}

export function RevokeButton({ id }: { id: string }) {
  const [s, act, pending] = useForm(revokePartnerAction);
  return (
    <form action={act} className="row gap-2" onSubmit={(e) => { if (!confirm("Revoke this firm's access now?")) e.preventDefault(); }}>
      <input type="hidden" name="id" value={id} />
      <button className="btn sm danger" type="submit" disabled={pending}>Revoke</button>
      {s.message ? <span className="text-xs" style={{ color: s.ok ? "var(--success)" : "var(--danger)" }}>{s.message}</span> : null}
    </form>
  );
}
