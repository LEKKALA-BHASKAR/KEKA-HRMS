"use client";

import { useForm, Field, TextInput, SelectInput, TextArea, FormBanner, SubmitButton } from "@/components/form";
import type { ActionState } from "@/lib/forms";
import { saveDriverAction, importVolumesAction, saveBudgetAction, proposeScheduleAction, applyScheduleAction, discardScheduleAction } from "@/app/actions/labour-plan";

type Opt = { value: string; label: string };
type Act = (p: ActionState, fd: FormData) => Promise<ActionState>;

function Note({ state }: { state: ActionState }) {
  return state.message ? <span className="text-sm" role={state.ok ? "status" : "alert"} style={{ color: state.ok ? "var(--success)" : "var(--danger)" }}>{state.message}</span> : null;
}

export function GenerateForm({ departmentId, from, days }: { departmentId: string; from: string; days: number }) {
  const [state, act, pending] = useForm(proposeScheduleAction);
  return (
    <form action={act} className="row gap-2 wrap" style={{ alignItems: "center" }}>
      <input type="hidden" name="departmentId" value={departmentId} />
      <input type="hidden" name="from" value={from} />
      <input type="hidden" name="days" value={days} />
      <SubmitButton pending={pending} size="sm">Generate schedule</SubmitButton>
      <Note state={state} />
    </form>
  );
}

function RunButton({ action, runId, label, variant, confirmText }: { action: Act; runId: string; label: string; variant: "primary" | "default"; confirmText?: string }) {
  const [state, act, pending] = useForm(action);
  return (
    <form action={act} className="row gap-2" onSubmit={(e) => { if (confirmText && !confirm(confirmText)) e.preventDefault(); }}>
      <input type="hidden" name="runId" value={runId} />
      <SubmitButton pending={pending} size="sm" variant={variant}>{label}</SubmitButton>
      <Note state={state} />
    </form>
  );
}
export function ApplyRun({ runId, count }: { runId: string; count: number }) {
  return <RunButton action={applyScheduleAction} runId={runId} label={`Apply ${count} shift${count === 1 ? "" : "s"} to roster`} variant="primary" confirmText="Add these shifts to the roster? Days already rostered or on leave are left alone." />;
}
export function DiscardRun({ runId }: { runId: string }) {
  return <RunButton action={discardScheduleAction} runId={runId} label="Discard" variant="default" />;
}

export function BudgetForm({ departmentId, month }: { departmentId: string; month: string }) {
  const [state, act, pending] = useForm(saveBudgetAction);
  return (
    <form action={act} className="stack gap-2">
      <FormBanner state={state} />
      <input type="hidden" name="departmentId" value={departmentId} />
      <div className="grid grid-2">
        <Field label="Month" name="month" state={state} required><TextInput name="month" type="month" state={state} defaultValue={month} required /></Field>
        <Field label="Budget (₹)" name="amount" state={state} required hint="Wages for rostered hours"><TextInput name="amount" type="number" min={0} step="1" state={state} required /></Field>
      </div>
      <div><SubmitButton pending={pending} size="sm">Save budget</SubmitButton></div>
    </form>
  );
}

export function DriverForm({ shifts, departments, departmentId }: { shifts: Opt[]; departments: Opt[]; departmentId: string }) {
  const [state, act, pending] = useForm(saveDriverAction);
  return (
    <form action={act} className="stack gap-2">
      <FormBanner state={state} />
      <div className="grid grid-2">
        <Field label="Name" name="name" state={state} required hint="e.g. Orders picked"><TextInput name="name" state={state} required /></Field>
        <Field label="Unit" name="unit" state={state} required hint="e.g. orders"><TextInput name="unit" state={state} required /></Field>
        <Field label="Worked on shift" name="shiftId" state={state} required><SelectInput name="shiftId" options={shifts} state={state} required /></Field>
        <Field label="Department" name="departmentId" state={state}><SelectInput name="departmentId" options={departments} state={state} placeholder="Whole company" defaultValue={departmentId} /></Field>
        <Field label="Units per person-hour" name="unitsPerStaffHour" state={state} required hint="Your productivity standard"><TextInput name="unitsPerStaffHour" type="number" min={0.01} step="0.01" state={state} required /></Field>
      </div>
      <div><SubmitButton pending={pending} size="sm">Add driver</SubmitButton></div>
    </form>
  );
}

export function ImportVolumes({ drivers }: { drivers: Opt[] }) {
  const [state, act, pending] = useForm(importVolumesAction);
  return (
    <form action={act} className="stack gap-2">
      <Field label="Driver" name="driverId" state={state} required><SelectInput name="driverId" options={drivers} state={state} required /></Field>
      <Field label="Daily volumes" name="lines" state={state} hint="One day per line: 2026-10-01, 420 — paste from a spreadsheet; 8+ weeks gives the best forecast"><TextArea name="lines" rows={6} state={state} /></Field>
      <div className="row gap-2 wrap"><SubmitButton pending={pending} size="sm" variant="default">Import</SubmitButton><Note state={state} /></div>
    </form>
  );
}
