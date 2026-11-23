"use client";

import { useState, type ReactNode } from "react";
import { useForm, Field, TextInput, SelectInput, TextArea, CheckboxInput, FormBanner, SubmitButton } from "@/components/form";
import type { ActionState } from "@/lib/forms";
import {
  saveContactAction, toggleContactAction, createJobOrderAction, convertOpportunityAction, setJobOrderStatusAction,
  submitCandidateAction, moveSubmissionAction, createPlacementAction, approvePlacementAction, rejectPlacementAction,
  endPlacementAction, requestChangeAction, decideChangeAction, addCredentialAction, verifyCredentialAction, removeCredentialAction,
  saveTimesheetAction, submitTimesheetAction, approveOnBehalfAction, createInvoiceAction, invoicePaidAction, voidInvoiceAction,
  saveStaffingSettingsAction,
} from "@/app/actions/staffing";

export interface Option { value: string; label: string }
type Act = (prev: ActionState, fd: FormData) => Promise<ActionState>;

/** A one-line form: hidden fields, optional inputs, a button and its result beside it. */
export function Inline({ action, hidden, children, label, variant = "default", confirmText }: {
  action: Act; hidden: Record<string, string>; children?: ReactNode; label: string;
  variant?: "primary" | "default" | "danger"; confirmText?: string;
}) {
  const [state, act, pending] = useForm(action);
  return (
    <form action={act} className="row gap-2 wrap" onSubmit={(e) => { if (confirmText && !confirm(confirmText)) e.preventDefault(); }}>
      {Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      {children}
      <button type="submit" className={`btn sm${variant === "primary" ? " primary" : variant === "danger" ? " danger" : ""}`} disabled={pending}>{pending ? "…" : label}</button>
      {state.message ? <span className="text-xs" style={{ color: state.ok ? "var(--success)" : "var(--danger)" }} role={state.ok ? "status" : "alert"}>{state.message}</span> : null}
    </form>
  );
}

// ---- Contacts ---------------------------------------------------------------------------

export function ContactForm({ clientId, contact }: { clientId: string; contact?: { id: string; name: string; title: string | null; email: string | null; phone: string | null; isHiringManager: boolean; isBilling: boolean; isTimesheetApprover: boolean } }) {
  const [state, act, pending] = useForm(saveContactAction);
  return (
    <form action={act} className="stack gap-2">
      <FormBanner state={state} />
      <input type="hidden" name="clientId" value={clientId} />
      {contact ? <input type="hidden" name="id" value={contact.id} /> : null}
      <div className="grid grid-2">
        <Field label="Name" name="name" state={state} required><TextInput name="name" state={state} defaultValue={contact?.name} required /></Field>
        <Field label="Title" name="title" state={state}><TextInput name="title" state={state} defaultValue={contact?.title} /></Field>
        <Field label="Email" name="email" state={state} hint="Needed for timesheet approvals"><TextInput name="email" type="email" state={state} defaultValue={contact?.email} /></Field>
        <Field label="Phone" name="phone" state={state}><TextInput name="phone" state={state} defaultValue={contact?.phone} /></Field>
      </div>
      <div className="row gap-4 wrap">
        <CheckboxInput name="isHiringManager" label="Hiring manager" defaultChecked={contact?.isHiringManager} />
        <CheckboxInput name="isTimesheetApprover" label="Approves timesheets" defaultChecked={contact?.isTimesheetApprover} />
        <CheckboxInput name="isBilling" label="Billing contact" defaultChecked={contact?.isBilling} />
      </div>
      <div><SubmitButton pending={pending} size="sm">{contact ? "Save contact" : "Add contact"}</SubmitButton></div>
    </form>
  );
}

export function ContactActiveButton({ id, active }: { id: string; active: boolean }) {
  return <Inline action={toggleContactAction} hidden={{ id, active: active ? "0" : "1" }} label={active ? "Deactivate" : "Reactivate"} />;
}

// ---- Job orders -------------------------------------------------------------------------

export function JobOrderForm({ clients, contacts, opportunities }: { clients: Option[]; contacts: Array<Option & { clientId: string }>; opportunities: Option[] }) {
  const [state, act, pending] = useForm(createJobOrderAction);
  const [client, setClient] = useState(state.values?.clientId ?? "");
  const [type, setType] = useState(state.values?.type ?? "TEMP");
  return (
    <form action={act} className="stack gap-3">
      <FormBanner state={state} />
      <div className="grid grid-3">
        <Field label="Client" name="clientId" state={state} required>
          <select id="clientId" name="clientId" className="select" value={client} onChange={(e) => setClient(e.target.value)} required>
            <option value="">Choose…</option>
            {clients.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          </select>
        </Field>
        <Field label="Hiring manager" name="contactId" state={state}>
          <select id="contactId" name="contactId" className="select" defaultValue={state.values?.contactId ?? ""}>
            <option value="">—</option>
            {contacts.filter((c) => c.clientId === client).map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          </select>
        </Field>
        <Field label="From opportunity" name="opportunityId" state={state}><SelectInput name="opportunityId" state={state} options={opportunities} placeholder="—" /></Field>
        <Field label="Title" name="title" state={state} required><TextInput name="title" state={state} required /></Field>
        <Field label="Type" name="type" state={state} required>
          <select id="type" name="type" className="select" value={type} onChange={(e) => setType(e.target.value)}>
            <option value="TEMP">Temporary</option><option value="CONTRACT">Contract</option><option value="PERMANENT">Permanent (direct hire)</option>
          </select>
        </Field>
        <Field label="Openings" name="openings" state={state} required><TextInput name="openings" type="number" min={1} max={500} state={state} defaultValue={1} required /></Field>
        <Field label="City" name="city" state={state}><TextInput name="city" state={state} /></Field>
        <Field label="Start date" name="startDate" state={state}><TextInput name="startDate" type="date" state={state} /></Field>
        <Field label="End date" name="endDate" state={state}><TextInput name="endDate" type="date" state={state} /></Field>
        <Field label="Experience from (yrs)" name="minExperience" state={state}><TextInput name="minExperience" type="number" step="0.5" min={0} state={state} /></Field>
        <Field label="Experience to (yrs)" name="maxExperience" state={state}><TextInput name="maxExperience" type="number" step="0.5" min={0} state={state} /></Field>
        <div style={{ alignSelf: "end" }}><CheckboxInput name="isRemote" label="Remote" /></div>
      </div>
      {type === "PERMANENT" ? (
        <div className="grid grid-3">
          <Field label="Annual salary (₹)" name="salary" state={state} required><TextInput name="salary" type="number" min={0} state={state} required /></Field>
          <Field label="Fee (% of salary)" name="feePct" state={state} required><TextInput name="feePct" type="number" step="0.01" min={0} max={100} state={state} required /></Field>
          <input type="hidden" name="rateUnit" value="HOUR" />
        </div>
      ) : (
        <div className="grid grid-3">
          <Field label="Rate per" name="rateUnit" state={state}><SelectInput name="rateUnit" state={state} options={[{ value: "HOUR", label: "Hour" }, { value: "DAY", label: "Day" }]} defaultValue="HOUR" /></Field>
          <Field label="Pay rate (₹)" name="payRate" state={state}><TextInput name="payRate" type="number" step="0.01" min={0} state={state} /></Field>
          <Field label="Bill rate (₹)" name="billRate" state={state}><TextInput name="billRate" type="number" step="0.01" min={0} state={state} /></Field>
        </div>
      )}
      <Field label="Skills" name="skills" state={state} hint="Comma separated — used to score and recommend candidates"><TextInput name="skills" state={state} /></Field>
      <Field label="Required credentials" name="requiredCredentials" state={state} hint="Comma separated, e.g. Police verification, Forklift licence — checked before a placement is approved"><TextInput name="requiredCredentials" state={state} /></Field>
      <Field label="Description" name="description" state={state}><TextArea name="description" state={state} rows={4} /></Field>
      <div><SubmitButton pending={pending}>Create job order</SubmitButton></div>
    </form>
  );
}

export function ConvertOpportunityForm({ opportunities }: { opportunities: Option[] }) {
  const [state, act, pending] = useForm(convertOpportunityAction);
  if (!opportunities.length) return <p className="muted text-sm">No open opportunities with a client.</p>;
  return (
    <form action={act} className="row gap-2 wrap">
      <select name="opportunityId" className="select" required defaultValue="">
        <option value="" disabled>Choose an opportunity…</option>
        {opportunities.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      <SubmitButton pending={pending} size="sm" variant="default">Convert to job order</SubmitButton>
      {state.message ? <span className="text-xs" style={{ color: "var(--danger)" }} role="alert">{state.message}</span> : null}
    </form>
  );
}

export function JobStatusForm({ id, status }: { id: string; status: string }) {
  return (
    <Inline action={setJobOrderStatusAction} hidden={{ id }} label="Set status">
      <select name="status" className="select" defaultValue={status} aria-label="Status" style={{ width: "auto" }}>
        <option value="OPEN">Open</option><option value="ON_HOLD">On hold</option><option value="FILLED">Filled</option><option value="CLOSED">Closed</option>
      </select>
    </Inline>
  );
}

export function SubmitCandidateButton({ jobOrderId, candidateId }: { jobOrderId: string; candidateId: string }) {
  return <Inline action={submitCandidateAction} hidden={{ jobOrderId, candidateId }} label="Submit" variant="primary" />;
}

export function SubmitAnyCandidate({ jobOrderId, candidates }: { jobOrderId: string; candidates: Option[] }) {
  return (
    <Inline action={submitCandidateAction} hidden={{ jobOrderId }} label="Submit candidate" variant="primary">
      <select name="candidateId" className="select" required defaultValue="" aria-label="Candidate">
        <option value="" disabled>Any candidate…</option>
        {candidates.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
      </select>
      <input name="note" className="input" placeholder="Note to the client (optional)" aria-label="Note" />
    </Inline>
  );
}

const NEXT: Record<string, Option[]> = {
  SUBMITTED: [{ value: "CLIENT_REVIEW", label: "Client reviewing" }, { value: "INTERVIEW", label: "Interview" }, { value: "OFFERED", label: "Offered" }, { value: "REJECTED", label: "Rejected" }, { value: "WITHDRAWN", label: "Withdrawn" }],
  CLIENT_REVIEW: [{ value: "INTERVIEW", label: "Interview" }, { value: "OFFERED", label: "Offered" }, { value: "REJECTED", label: "Rejected" }, { value: "WITHDRAWN", label: "Withdrawn" }],
  INTERVIEW: [{ value: "OFFERED", label: "Offered" }, { value: "REJECTED", label: "Rejected" }, { value: "WITHDRAWN", label: "Withdrawn" }],
  OFFERED: [{ value: "REJECTED", label: "Rejected" }, { value: "WITHDRAWN", label: "Withdrawn" }],
};

export function MoveSubmission({ id, status }: { id: string; status: string }) {
  const options = NEXT[status];
  if (!options) return null;
  return (
    <Inline action={moveSubmissionAction} hidden={{ id }} label="Move">
      <select name="status" className="select" aria-label="Next stage" defaultValue={options[0].value}>{options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
      <input name="reason" className="input" placeholder="Reason (if rejected)" aria-label="Reason" style={{ width: 170 }} />
    </Inline>
  );
}

// ---- Placements -------------------------------------------------------------------------

export function PlacementForm({ submissionId, perm, approvers, defaults }: {
  submissionId: string; perm: boolean; approvers: Option[];
  defaults: { startDate: string | null; endDate: string | null; payRate: number | null; billRate: number | null; burdenPct: number; salary: number | null; feePct: number | null; commissionPct: number; recruiterSplitPct: number };
}) {
  const [state, act, pending] = useForm(createPlacementAction);
  return (
    <form action={act} className="stack gap-2">
      <FormBanner state={state} />
      <input type="hidden" name="submissionId" value={submissionId} />
      <div className="grid grid-3">
        <Field label="Start" name="startDate" state={state} required><TextInput name="startDate" type="date" state={state} defaultValue={defaults.startDate} required /></Field>
        <Field label="End" name="endDate" state={state}><TextInput name="endDate" type="date" state={state} defaultValue={defaults.endDate} /></Field>
        <Field label="PO number" name="poNumber" state={state}><TextInput name="poNumber" state={state} /></Field>
        {perm ? (
          <>
            <Field label="Annual salary (₹)" name="salary" state={state} required><TextInput name="salary" type="number" state={state} defaultValue={defaults.salary} required /></Field>
            <Field label="Fee %" name="feePct" state={state} required><TextInput name="feePct" type="number" step="0.01" state={state} defaultValue={defaults.feePct} required /></Field>
          </>
        ) : (
          <>
            <Field label="Pay rate (₹)" name="payRate" state={state} required><TextInput name="payRate" type="number" step="0.01" state={state} defaultValue={defaults.payRate} required /></Field>
            <Field label="Bill rate (₹)" name="billRate" state={state} required><TextInput name="billRate" type="number" step="0.01" state={state} defaultValue={defaults.billRate} required /></Field>
            <Field label="Burden %" name="burdenPct" state={state} hint="PF, ESI, gratuity, insurance"><TextInput name="burdenPct" type="number" step="0.01" state={state} defaultValue={defaults.burdenPct} /></Field>
            <Field label="Other cost per unit (₹)" name="otherCost" state={state}><TextInput name="otherCost" type="number" step="0.01" state={state} defaultValue={0} /></Field>
            <Field label="Timesheet approver" name="approverContactId" state={state} required><SelectInput name="approverContactId" state={state} options={approvers} placeholder={approvers.length ? "Choose…" : "Add an approver contact first"} required /></Field>
          </>
        )}
        <Field label="Commission (% of margin)" name="commissionPct" state={state}><TextInput name="commissionPct" type="number" step="0.01" state={state} defaultValue={defaults.commissionPct} /></Field>
        <Field label="Recruiter's share %" name="recruiterSplitPct" state={state}><TextInput name="recruiterSplitPct" type="number" step="0.01" state={state} defaultValue={defaults.recruiterSplitPct} /></Field>
      </div>
      <div><SubmitButton pending={pending} size="sm">Create placement</SubmitButton></div>
    </form>
  );
}

export function ApprovePlacementForm({ id, lowMargin }: { id: string; lowMargin: boolean }) {
  return (
    <Inline action={approvePlacementAction} hidden={{ id }} label="Approve" variant="primary">
      {lowMargin ? <label className="text-xs row gap-1"><input type="checkbox" name="acceptLowMargin" /> Accept low margin</label> : null}
    </Inline>
  );
}

export function RejectPlacementForm({ id }: { id: string }) {
  return (
    <Inline action={rejectPlacementAction} hidden={{ id }} label="Reject" variant="danger">
      <input name="reason" className="input" placeholder="Reason" aria-label="Reason" required />
    </Inline>
  );
}

export function EndPlacementForm({ id, endDate }: { id: string; endDate: string | null }) {
  return (
    <Inline action={endPlacementAction} hidden={{ id }} label="Set end">
      <input name="endDate" type="date" className="input" defaultValue={endDate ?? ""} aria-label="End date" required />
      <input name="reason" className="input" placeholder="Reason" aria-label="Reason" required />
    </Inline>
  );
}

export function ChangeRequestForm({ placementId }: { placementId: string }) {
  const [state, act, pending] = useForm(requestChangeAction);
  return (
    <form action={act} className="stack gap-2">
      <FormBanner state={state} />
      <input type="hidden" name="placementId" value={placementId} />
      <div className="grid grid-4">
        <Field label="Effective from" name="effectiveFrom" state={state} required><TextInput name="effectiveFrom" type="date" state={state} required /></Field>
        <Field label="New pay rate" name="newPayRate" state={state}><TextInput name="newPayRate" type="number" step="0.01" state={state} /></Field>
        <Field label="New bill rate" name="newBillRate" state={state}><TextInput name="newBillRate" type="number" step="0.01" state={state} /></Field>
        <Field label="New end date" name="newEndDate" state={state}><TextInput name="newEndDate" type="date" state={state} /></Field>
      </div>
      <Field label="Reason" name="reason" state={state} required><TextInput name="reason" state={state} required /></Field>
      <div><SubmitButton pending={pending} size="sm" variant="default">Request change</SubmitButton></div>
    </form>
  );
}

export function DecideChangeForm({ id }: { id: string }) {
  return (
    <div className="row gap-2 wrap">
      <Inline action={decideChangeAction} hidden={{ id, decision: "approve" }} label="Approve" variant="primary" />
      <Inline action={decideChangeAction} hidden={{ id, decision: "reject" }} label="Reject" variant="danger">
        <input name="note" className="input" placeholder="Why" aria-label="Why rejected" />
      </Inline>
    </div>
  );
}

// ---- Credentials ------------------------------------------------------------------------

export function CredentialForm({ candidateId, suggestions }: { candidateId: string; suggestions: string[] }) {
  const [state, act, pending] = useForm(addCredentialAction);
  return (
    <form action={act} className="stack gap-2">
      <FormBanner state={state} />
      <input type="hidden" name="candidateId" value={candidateId} />
      <div className="grid grid-4">
        <Field label="Credential" name="name" state={state} required>
          <input id="name" name="name" className="input" list="cred-suggest" required defaultValue={state.values?.name ?? ""} />
          <datalist id="cred-suggest">{suggestions.map((s) => <option key={s} value={s} />)}</datalist>
        </Field>
        <Field label="Number" name="number" state={state}><TextInput name="number" state={state} /></Field>
        <Field label="Issued" name="issuedOn" state={state}><TextInput name="issuedOn" type="date" state={state} /></Field>
        <Field label="Expires" name="expiresOn" state={state}><TextInput name="expiresOn" type="date" state={state} /></Field>
      </div>
      <div><SubmitButton pending={pending} size="sm" variant="default">Add credential</SubmitButton></div>
    </form>
  );
}

export function CredentialButtons({ id, verified }: { id: string; verified: boolean }) {
  return (
    <div className="row gap-1">
      {!verified ? <Inline action={verifyCredentialAction} hidden={{ id }} label="Verify" variant="primary" /> : null}
      <Inline action={removeCredentialAction} hidden={{ id }} label="Remove" confirmText="Remove this credential?" />
    </div>
  );
}

// ---- Timesheets -------------------------------------------------------------------------

const DOW = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function TimesheetForm({ placementId, weeks, unit, action = saveTimesheetAction, token }: {
  placementId?: string; weeks: Array<{ value: string; label: string; days?: number[] }>; unit: "HOUR" | "DAY"; action?: Act; token?: string;
}) {
  const [state, act, pending] = useForm(action);
  const [week, setWeek] = useState(weeks[0]?.value ?? "");
  const current = weeks.find((w) => w.value === week);
  return (
    <form action={act} className="stack gap-2">
      <FormBanner state={state} />
      {placementId ? <input type="hidden" name="placementId" value={placementId} /> : null}
      {token ? <input type="hidden" name="token" value={token} /> : null}
      <Field label="Week (Monday)" name="weekStart">
        <select id="weekStart" name="weekStart" className="select" value={week} onChange={(e) => setWeek(e.target.value)}>
          {weeks.map((w) => <option key={w.value} value={w.value}>{w.label}</option>)}
        </select>
      </Field>
      <div className="grid" style={{ gridTemplateColumns: "repeat(7, minmax(56px, 1fr))", gap: 8 }} key={week}>
        {DOW.map((d, i) => (
          <label key={d} className="stack gap-1 text-xs">
            <span>{d}</span>
            <input name={`d${i}`} type="number" className="input num" min={0} max={unit === "DAY" ? 1 : 24} step={0.25} defaultValue={current?.days?.[i] ?? ""} aria-label={`${d} ${unit === "DAY" ? "days" : "hours"}`} />
          </label>
        ))}
      </div>
      <Field label="Note" name="note"><TextInput name="note" /></Field>
      <div className="row gap-2">
        <button className="btn" type="submit" name="andSubmit" value="0" disabled={pending}>Save draft</button>
        <button className="btn primary" type="submit" name="andSubmit" value="1" disabled={pending}>{pending ? "…" : "Save and submit for approval"}</button>
      </div>
    </form>
  );
}

export function SubmitTimesheetButton({ id }: { id: string }) {
  return <Inline action={submitTimesheetAction} hidden={{ id }} label="Send for approval" variant="primary" />;
}

export function ApproveOnBehalf({ id }: { id: string }) {
  return (
    <Inline action={approveOnBehalfAction} hidden={{ id }} label="Approve for client">
      <input name="note" className="input" placeholder="How the client approved" aria-label="How the client approved" required style={{ width: 200 }} />
    </Inline>
  );
}

// ---- Invoices ---------------------------------------------------------------------------

export function InvoiceForm({ clients, from, to }: { clients: Option[]; from: string; to: string }) {
  const [state, act, pending] = useForm(createInvoiceAction);
  return (
    <form action={act} className="stack gap-2">
      <FormBanner state={state} />
      <div className="grid grid-4">
        <Field label="Client" name="clientId" state={state} required><SelectInput name="clientId" state={state} options={clients} placeholder="Choose…" required /></Field>
        <Field label="From" name="periodFrom" state={state} required><TextInput name="periodFrom" type="date" state={state} defaultValue={from} required /></Field>
        <Field label="To" name="periodTo" state={state} required><TextInput name="periodTo" type="date" state={state} defaultValue={to} required /></Field>
        <Field label="PO number" name="poNumber" state={state} hint="Only placements on this PO"><TextInput name="poNumber" state={state} /></Field>
      </div>
      <div><SubmitButton pending={pending} size="sm">Create invoice</SubmitButton></div>
    </form>
  );
}

export function InvoiceButtons({ id, status }: { id: string; status: string }) {
  if (status !== "ISSUED") return null;
  return (
    <div className="row gap-2">
      <Inline action={invoicePaidAction} hidden={{ id }} label="Mark paid" variant="primary" />
      <Inline action={voidInvoiceAction} hidden={{ id }} label="Void" variant="danger" confirmText="Void this invoice? Its weeks go back to approved." />
    </div>
  );
}

// ---- Settings ---------------------------------------------------------------------------

export function StaffingSettingsForm({ s }: { s: Record<string, number | string> }) {
  const [state, act, pending] = useForm(saveStaffingSettingsAction);
  const num = (name: string, label: string, hint?: string, step = "0.01") => (
    <Field label={label} name={name} state={state} hint={hint} required><TextInput name={name} type="number" step={step} state={state} defaultValue={s[name] as number} required /></Field>
  );
  return (
    <form action={act} className="stack gap-3">
      <FormBanner state={state} />
      <div className="grid grid-3">
        {num("defaultBurdenPct", "Default burden %", "Employer costs on pay: PF, ESI, gratuity, insurance")}
        {num("minMarginPct", "Margin floor %", "Below this, approval needs an explicit 'accept low margin'")}
        {num("otAfterHours", "Overtime after (hours a week)", "Factories Act: 48")}
        {num("otPayMultiplier", "Overtime pay ×")}
        {num("otBillMultiplier", "Overtime bill ×")}
        {num("commissionPct", "Commission (% of margin)")}
        {num("recruiterSplitPct", "Recruiter's share of commission %")}
        {num("invoiceTaxPct", "GST on invoices %")}
        <Field label="Invoice prefix" name="invoicePrefix" state={state} required><TextInput name="invoicePrefix" state={state} defaultValue={s.invoicePrefix as string} required maxLength={8} /></Field>
        {num("redeployWindowDays", "Ending-soon window (days)", "Bullhorn's default is 42", "1")}
        {num("approvalLinkDays", "Client approval link lasts (days)", undefined, "1")}
      </div>
      <div><SubmitButton pending={pending}>Save settings</SubmitButton></div>
    </form>
  );
}
