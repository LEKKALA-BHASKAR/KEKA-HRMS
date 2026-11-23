"use client";

import { useState, type ReactNode } from "react";
import { useForm, Field, TextInput, SelectInput, TextArea, CheckboxInput, FormBanner, SubmitButton } from "@/components/form";
import type { ActionState } from "@/lib/forms";
import {
  requestEwaAction, cancelEwaAction, payEwaAction, rejectEwaAction, saveEwaSettingsAction, addSavingsAccountAction, saveSplitAction, removeSplitAction,
  saveGarnishmentAction, garnishmentStatusAction, applyDeductionsAction, remitGarnishmentsAction, saveGivingSettingsAction, saveCharityAction,
  pledgeAction, stopPledgeAction, recordCashAction, saveAutopilotAction, cancelAutopilotAction, runAutopilotNowAction, importSurveyAction,
  createVerificationAction, revokeVerificationAction,
} from "@/app/actions/pay-plus";

type Act = (prev: ActionState, fd: FormData) => Promise<ActionState>;
export interface Option { value: string; label: string }

function Inline({ action, hidden, children, label, variant = "default", confirmText }: { action: Act; hidden: Record<string, string>; children?: ReactNode; label: string; variant?: "primary" | "default" | "danger"; confirmText?: string }) {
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

function Simple({ action, children, submit, hidden }: { action: Act; children: (s: ActionState) => ReactNode; submit: string; hidden?: Record<string, string> }) {
  const [state, act, pending] = useForm(action);
  return (
    <form action={act} className="stack gap-3">
      <FormBanner state={state} />
      {hidden ? Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />) : null}
      {children(state)}
      <div><SubmitButton pending={pending} size="sm">{submit}</SubmitButton></div>
    </form>
  );
}

// ---- Earned wage access ------------------------------------------------------------------

export function EwaRequestForm({ max, min, fee }: { max: number; min: number; fee: number }) {
  return (
    <Simple action={requestEwaAction} submit="Get it now">
      {(s) => (
        <Field label={`Amount (₹${min.toLocaleString("en-IN")}–₹${max.toLocaleString("en-IN")})`} name="amount" state={s} required hint={fee ? `A ₹${fee} fee is added to what comes off your salary.` : "No fee. It comes off this month's salary."}>
          <TextInput name="amount" type="number" min={min} max={max} step={1} state={s} defaultValue={Math.min(max, Math.max(min, Math.floor(max / 2)))} required />
        </Field>
      )}
    </Simple>
  );
}
export const EwaCancel = ({ id }: { id: string }) => <Inline action={cancelEwaAction} hidden={{ id }} label="Cancel" />;
export function EwaDecide({ id }: { id: string }) {
  return (
    <div className="row gap-2 wrap">
      <Inline action={payEwaAction} hidden={{ id }} label="Mark paid" variant="primary"><input name="reference" className="input" placeholder="Bank reference (UTR)" aria-label="Bank reference" required style={{ width: 170 }} /></Inline>
      <Inline action={rejectEwaAction} hidden={{ id }} label="Decline" variant="danger"><input name="reason" className="input" placeholder="Reason" aria-label="Reason" style={{ width: 140 }} /></Inline>
    </div>
  );
}
export function EwaSettingsForm({ s }: { s: { enabled: boolean; needsApproval: boolean; maxPct: number; maxRequestsPerMonth: number; minAmount: number; fee: number; closeDaysBeforeMonthEnd: number } }) {
  return (
    <Simple action={saveEwaSettingsAction} submit="Save">
      {(st) => (
        <>
          <div className="row gap-4 wrap">
            <CheckboxInput name="enabled" label="Employees can draw earned pay early" defaultChecked={s.enabled} />
            <CheckboxInput name="needsApproval" label="Payroll pays each request (untick to pay as requested)" defaultChecked={s.needsApproval} />
          </div>
          <div className="grid grid-3">
            <Field label="Share of earned pay %" name="maxPct" state={st} required><TextInput name="maxPct" type="number" min={10} max={80} state={st} defaultValue={s.maxPct} required /></Field>
            <Field label="Draws a month" name="maxRequestsPerMonth" state={st} required><TextInput name="maxRequestsPerMonth" type="number" min={1} max={4} state={st} defaultValue={s.maxRequestsPerMonth} required /></Field>
            <Field label="Minimum draw (₹)" name="minAmount" state={st} required><TextInput name="minAmount" type="number" state={st} defaultValue={s.minAmount} required /></Field>
            <Field label="Fee per draw (₹)" name="fee" state={st} required><TextInput name="fee" type="number" state={st} defaultValue={s.fee} required /></Field>
            <Field label="Close days before month end" name="closeDaysBeforeMonthEnd" state={st} required><TextInput name="closeDaysBeforeMonthEnd" type="number" state={st} defaultValue={s.closeDaysBeforeMonthEnd} required /></Field>
          </div>
        </>
      )}
    </Simple>
  );
}

// ---- Pay splits -----------------------------------------------------------------------------

export function SavingsAccountForm() {
  return (
    <Simple action={addSavingsAccountAction} submit="Add account">
      {(s) => (
        <div className="grid grid-4">
          <Field label="Bank" name="bankName" state={s} required><TextInput name="bankName" state={s} required /></Field>
          <Field label="Account number" name="accountNumber" state={s} required><TextInput name="accountNumber" state={s} required /></Field>
          <Field label="IFSC" name="ifsc" state={s} required><TextInput name="ifsc" state={s} required maxLength={11} /></Field>
          <Field label="Name on account" name="accountHolder" state={s}><TextInput name="accountHolder" state={s} /></Field>
        </div>
      )}
    </Simple>
  );
}
export function SplitForm({ accounts }: { accounts: Option[] }) {
  const [kind, setKind] = useState("FIXED");
  return (
    <Simple action={saveSplitAction} submit="Add split">
      {(s) => (
        <div className="grid grid-3">
          <Field label="Name" name="label" state={s} required hint="e.g. Emergency fund, Rent, SIP"><TextInput name="label" state={s} required /></Field>
          <Field label="To account" name="bankAccountId" state={s} required><SelectInput name="bankAccountId" state={s} options={accounts} placeholder={accounts.length ? "Choose…" : "Add an account first"} required /></Field>
          <Field label="How much" name="kind" state={s}>
            <select id="kind" name="kind" className="select" value={kind} onChange={(e) => setKind(e.target.value)}><option value="FIXED">A fixed amount</option><option value="PERCENT">A % of net pay</option></select>
          </Field>
          <Field label={kind === "FIXED" ? "Amount (₹)" : "Percent"} name="value" state={s} required><TextInput name="value" type="number" step="0.01" state={s} required /></Field>
          <Field label="Savings goal (₹)" name="goalAmount" state={s} hint="Optional — shows progress"><TextInput name="goalAmount" type="number" state={s} /></Field>
          <Field label="Order" name="priority" state={s}><TextInput name="priority" type="number" min={1} max={9} state={s} defaultValue={1} /></Field>
        </div>
      )}
    </Simple>
  );
}
export const SplitRemove = ({ id }: { id: string }) => <Inline action={removeSplitAction} hidden={{ id }} label="Stop" confirmText="Stop this split? The money stays in your main account from the next salary." />;

// ---- Garnishments ---------------------------------------------------------------------------

export function GarnishmentForm({ employees, defaultStart }: { employees: Option[]; defaultStart: string }) {
  const [mode, setMode] = useState("FIXED");
  return (
    <Simple action={saveGarnishmentAction} submit="Record order">
      {(s) => (
        <>
          <div className="grid grid-3">
            <Field label="Employee" name="employeeId" state={s} required><SelectInput name="employeeId" state={s} options={employees} placeholder="Choose…" required /></Field>
            <Field label="Kind" name="kind" state={s} required><SelectInput name="kind" state={s} options={[{ value: "ATTACHMENT", label: "Court attachment (decree)" }, { value: "MAINTENANCE", label: "Maintenance order" }, { value: "TAX_RECOVERY", label: "Tax recovery (s.226(1))" }, { value: "OTHER", label: "Other authority" }]} defaultValue="ATTACHMENT" /></Field>
            <Field label="Court / authority" name="authority" state={s} required><TextInput name="authority" state={s} required /></Field>
            <Field label="Case / order number" name="caseNumber" state={s} required><TextInput name="caseNumber" state={s} required /></Field>
            <Field label="Order date" name="orderDate" state={s} required><TextInput name="orderDate" type="date" state={s} required /></Field>
            <Field label="First payroll month" name="start" state={s} required><TextInput name="start" type="month" state={s} defaultValue={defaultStart} required /></Field>
            <Field label="Pay to" name="payeeName" state={s} required><TextInput name="payeeName" state={s} required /></Field>
            <Field label="Decree amount (₹)" name="totalAmount" state={s} hint="Leave empty for an open-ended maintenance order"><TextInput name="totalAmount" type="number" state={s} /></Field>
            <Field label="Instalment" name="mode">
              <select className="select" value={mode} onChange={(e) => setMode(e.target.value)} aria-label="Instalment type"><option value="FIXED">Fixed ₹ a month</option><option value="PCT">% of net pay</option></select>
            </Field>
            {mode === "FIXED"
              ? <Field label="₹ a month" name="monthlyAmount" state={s} required><TextInput name="monthlyAmount" type="number" state={s} required /></Field>
              : <Field label="% of net pay" name="percentOfNet" state={s} required><TextInput name="percentOfNet" type="number" step="0.01" state={s} required /></Field>}
            <Field label="Priority" name="priority" state={s} hint="Lower goes first"><TextInput name="priority" type="number" min={1} max={9} state={s} defaultValue={1} /></Field>
          </div>
          <Field label="Payee's bank / address" name="payeeDetails" state={s}><TextInput name="payeeDetails" state={s} /></Field>
          <Field label="Notes" name="notes" state={s}><TextArea name="notes" state={s} rows={2} /></Field>
        </>
      )}
    </Simple>
  );
}
export function GarnishmentStatus({ id, status }: { id: string; status: string }) {
  if (status === "COMPLETED" || status === "WITHDRAWN") return null;
  return (
    <Inline action={garnishmentStatusAction} hidden={{ id }} label="Set">
      <select name="status" className="select" defaultValue={status} aria-label="Status" style={{ width: "auto" }}><option value="ACTIVE">Active</option><option value="SUSPENDED">Suspended</option><option value="WITHDRAWN">Withdrawn</option></select>
    </Inline>
  );
}
export function ApplyDeductions({ month }: { month: string }) {
  return (
    <Inline action={applyDeductionsAction} hidden={{}} label="Apply to payroll" variant="primary">
      <input name="month" type="month" className="input" defaultValue={month} aria-label="Payroll month" style={{ width: "auto" }} />
    </Inline>
  );
}
export function RemitForm({ rows }: { rows: Array<{ id: string; label: string }> }) {
  const [state, act, pending] = useForm(remitGarnishmentsAction);
  if (!rows.length) return <p className="muted text-sm">Nothing deducted is waiting to be paid over.</p>;
  return (
    <form action={act} className="stack gap-2">
      <FormBanner state={state} />
      {rows.map((r) => <label key={r.id} className="checkbox-row"><input type="checkbox" name="ids" value={r.id} defaultChecked /><span className="text-sm">{r.label}</span></label>)}
      <div className="row gap-2"><input name="reference" className="input" placeholder="Payment reference" aria-label="Payment reference" required style={{ width: 220 }} /><SubmitButton pending={pending} size="sm">Mark paid over</SubmitButton></div>
    </form>
  );
}

// ---- Giving ---------------------------------------------------------------------------------

export function GivingSettingsForm({ s }: { s: { enabled: boolean; matchPct: number; matchCapMonthly: number } }) {
  return (
    <Simple action={saveGivingSettingsAction} submit="Save">
      {(st) => (
        <>
          <CheckboxInput name="enabled" label="Employees can give through payroll" defaultChecked={s.enabled} />
          <div className="grid grid-2">
            <Field label="Company match %" name="matchPct" state={st} required hint="100 = rupee for rupee"><TextInput name="matchPct" type="number" min={0} max={200} state={st} defaultValue={s.matchPct} required /></Field>
            <Field label="Match cap per person per month (₹)" name="matchCapMonthly" state={st} required hint="0 = no cap"><TextInput name="matchCapMonthly" type="number" state={st} defaultValue={s.matchCapMonthly} required /></Field>
          </div>
        </>
      )}
    </Simple>
  );
}
export function CharityForm() {
  return (
    <Simple action={saveCharityAction} submit="Add charity">
      {(s) => (
        <div className="grid grid-4">
          <Field label="Name" name="name" state={s} required><TextInput name="name" state={s} required /></Field>
          <Field label="Registration no." name="registrationNo" state={s}><TextInput name="registrationNo" state={s} /></Field>
          <Field label="PAN" name="pan" state={s}><TextInput name="pan" state={s} maxLength={10} /></Field>
          <div style={{ alignSelf: "end" }}><CheckboxInput name="has80G" label="80G approved" defaultChecked /></div>
        </div>
      )}
    </Simple>
  );
}
export function PledgeForm({ charities }: { charities: Option[] }) {
  return (
    <Simple action={pledgeAction} submit="Give every month">
      {(s) => (
        <div className="grid grid-2">
          <Field label="Charity" name="charityId" state={s} required><SelectInput name="charityId" state={s} options={charities} placeholder="Choose…" required /></Field>
          <Field label="Monthly amount (₹)" name="monthlyAmount" state={s} required><TextInput name="monthlyAmount" type="number" min={50} state={s} defaultValue={500} required /></Field>
        </div>
      )}
    </Simple>
  );
}
export const PledgeStop = ({ id }: { id: string }) => <Inline action={stopPledgeAction} hidden={{ id }} label="Stop" confirmText="Stop this monthly gift?" />;

// ---- Cash and autopilot -------------------------------------------------------------------

export function CashForm() {
  return (
    <Simple action={recordCashAction} submit="Record">
      {(s) => (
        <div className="grid grid-3">
          <Field label="Cash in bank (₹)" name="bankBalance" state={s} required><TextInput name="bankBalance" type="number" state={s} required /></Field>
          <Field label="Bills due before payday (₹)" name="upcomingBills" state={s} required><TextInput name="upcomingBills" type="number" state={s} defaultValue={0} required /></Field>
          <Field label="Note" name="note" state={s}><TextInput name="note" state={s} /></Field>
        </div>
      )}
    </Simple>
  );
}
export function AutopilotForm({ s }: { s: { enabled: boolean; daysBefore: number; noticeHours: number } }) {
  return (
    <Simple action={saveAutopilotAction} submit="Save">
      {(st) => (
        <>
          <CheckboxInput name="enabled" label="Run payroll on autopilot" defaultChecked={s.enabled} hint="Finalised in your name. Lock approvals must be off, everyone needs a bank account, and the cash check must not be low." />
          <div className="grid grid-2">
            <Field label="Submit this many days before pay day" name="daysBefore" state={st} required><TextInput name="daysBefore" type="number" min={1} max={10} state={st} defaultValue={s.daysBefore} required /></Field>
            <Field label="Hours of notice (to cancel)" name="noticeHours" state={st} required><TextInput name="noticeHours" type="number" min={4} max={72} state={st} defaultValue={s.noticeHours} required /></Field>
          </div>
        </>
      )}
    </Simple>
  );
}
export const AutopilotCancel = ({ runId }: { runId: string }) => <Inline action={cancelAutopilotAction} hidden={{ runId }} label="Cancel for this month" variant="danger" confirmText="Cancel autopilot for this month? You will run it by hand." />;
export const AutopilotRunNow = () => <Inline action={runAutopilotNowAction} hidden={{}} label="Check now" />;

// ---- Benchmarks -----------------------------------------------------------------------------

export function SurveyForm({ today }: { today: string }) {
  return (
    <Simple action={importSurveyAction} submit="Import survey">
      {(s) => (
        <>
          <div className="grid grid-3">
            <Field label="Survey name" name="name" state={s} required><TextInput name="name" state={s} required /></Field>
            <Field label="Source" name="source" state={s} hint="e.g. Aon, Mercer, Naukri"><TextInput name="source" state={s} /></Field>
            <Field label="Effective date" name="effectiveDate" state={s} required><TextInput name="effectiveDate" type="date" state={s} defaultValue={today} required /></Field>
          </div>
          <Field label="Rows" name="csv" state={s} required hint="One role per line: job title, city (blank = all India), p25, p50, p75, p90 — annual ₹"><TextArea name="csv" state={s} rows={6} required placeholder={"Job title,City,P25,P50,P75,P90\nSoftware Engineer,Bengaluru,900000,1100000,1350000,1600000"} /></Field>
        </>
      )}
    </Simple>
  );
}

// ---- Verification -------------------------------------------------------------------------

export function VerificationForm({ base }: { base: string }) {
  const [state, act, pending] = useForm(createVerificationAction);
  const token = state.data?.token as string | undefined;
  return (
    <form action={act} className="stack gap-3">
      <FormBanner state={state} />
      {token ? (
        <div className="callout info"><div><div className="callout-title">Link and PIN</div>
          <div className="text-sm">Link: <code className="mono" style={{ wordBreak: "break-all" }}>{base}/verify-employment/{token}</code></div>
          <div className="text-sm">PIN: <strong className="mono" style={{ fontSize: 18, letterSpacing: ".15em" }}>{String(state.data?.pin)}</strong></div>
        </div></div>
      ) : null}
      <div className="grid grid-3">
        <Field label="Who is verifying" name="verifierName" state={state} required hint="e.g. HDFC Bank home loans"><TextInput name="verifierName" state={state} required /></Field>
        <Field label="Their email" name="verifierEmail" state={state}><TextInput name="verifierEmail" type="email" state={state} /></Field>
        <Field label="Purpose" name="purpose" state={state} required><TextInput name="purpose" state={state} required /></Field>
        <Field label="Share" name="scope" state={state} required><SelectInput name="scope" state={state} options={[{ value: "EMPLOYMENT", label: "Employment only" }, { value: "INCOME_BAND", label: "Employment + income band" }, { value: "INCOME_EXACT", label: "Employment + exact salary" }]} defaultValue="EMPLOYMENT" /></Field>
        <Field label="Valid for (days)" name="days" state={state} required><TextInput name="days" type="number" min={1} max={30} state={state} defaultValue={7} required /></Field>
      </div>
      <div><SubmitButton pending={pending} size="sm">Create link</SubmitButton></div>
    </form>
  );
}
export const VerificationRevoke = ({ id }: { id: string }) => <Inline action={revokeVerificationAction} hidden={{ id }} label="Withdraw" variant="danger" />;
