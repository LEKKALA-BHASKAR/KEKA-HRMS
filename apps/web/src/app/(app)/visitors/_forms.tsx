"use client";

import { useState, type ReactNode } from "react";
import { useForm, Field, TextInput, SelectInput, TextArea, CheckboxInput, FormBanner, SubmitButton } from "@/components/form";
import type { ActionState } from "@/lib/forms";
import {
  inviteVisitorAction, checkInAction, checkOutAction, decideVisitAction, cancelVisitAction, saveVmsSettingsAction, kioskAction,
  saveWatchlistAction, toggleWatchlistAction, saveDeviceAction, deleteDeviceAction, acknowledgeEventAction,
} from "@/app/actions/visitors";
import s from "./visitors.module.css";

export interface Option { value: string; label: string }
type Act = (prev: ActionState, fd: FormData) => Promise<ActionState>;

/** A small form: hidden fields, optional inputs, one button, and its result inline. */
function Inline({ action, hidden, children, label, variant = "default", confirmText }: {
  action: Act; hidden: Record<string, string>; children?: (state: ActionState) => ReactNode; label: string;
  variant?: "primary" | "default" | "danger"; confirmText?: string;
}) {
  const [state, act, pending] = useForm(action);
  return (
    <form action={act} className={s.miniFields} onSubmit={(e) => { if (confirmText && !confirm(confirmText)) e.preventDefault(); }}>
      {Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      {children?.(state)}
      <button type="submit" className={`btn sm${variant === "primary" ? " primary" : variant === "danger" ? " danger" : ""}`} disabled={pending}>{pending ? "…" : label}</button>
      {state.message ? <span className={s.inlineMsg} data-ok={String(!!state.ok)} role={state.ok ? "status" : "alert"}>{state.message}</span> : null}
    </form>
  );
}

const ID_TYPES = ["Aadhaar", "PAN", "Driving licence", "Passport", "Voter ID", "Company ID", "Other"].map((v) => ({ value: v, label: v }));

/** Check in from a list row: asks only for what the company requires that is still missing. */
export function CheckInButton({ visitId, needsNda, needsId }: { visitId: string; needsNda: boolean; needsId: boolean }) {
  return (
    <Inline action={checkInAction} hidden={{ visitId }} label="Check in" variant="primary">
      {() => (
        <>
          {needsId ? (
            <>
              <select name="idType" className="select" aria-label="ID type" defaultValue="Aadhaar">{ID_TYPES.map((o) => <option key={o.value}>{o.label}</option>)}</select>
              <input name="idLast4" className="input" placeholder="Last 4" maxLength={4} aria-label="Last four characters of the ID" style={{ width: 72 }} required />
            </>
          ) : null}
          {needsNda ? <label className="text-xs row gap-1"><input type="checkbox" name="ndaAccepted" required /> Agreement read and accepted</label> : null}
        </>
      )}
    </Inline>
  );
}

export function CheckOutButton({ visitId }: { visitId: string }) {
  return <Inline action={checkOutAction} hidden={{ visitId }} label="Check out" />;
}

/** The front desk's pass box: type or scan a code, check in or out. */
export function PassBox({ needsNda }: { needsNda: boolean }) {
  const [state, act, pending] = useForm(checkInAction);
  const [outState, actOut, pendingOut] = useForm(checkOutAction);
  const [code, setCode] = useState("");
  return (
    <div className={s.passBar}>
      <div>
        <div className={s.passBarTitle}>Pass code</div>
        <div className={s.passBarHint}>Type the visitor&apos;s code or scan their QR with a barcode scanner.</div>
      </div>
      <form action={act}>
        <input name="passCode" className={`input ${s.passInput}`} value={code} onChange={(e) => setCode(e.target.value)} placeholder="ABCD-2345" aria-label="Pass code" autoComplete="off" autoFocus />
        {needsNda ? <label className="text-xs row gap-1"><input type="checkbox" name="ndaAccepted" /> Agreement accepted</label> : null}
        <button type="submit" className="btn primary" disabled={pending || !code.trim()}>{pending ? "Checking…" : "Check in"}</button>
        <button type="submit" formAction={actOut} className="btn" disabled={pendingOut || !code.trim()}>{pendingOut ? "…" : "Check out"}</button>
      </form>
      {state.message ? <div className={`callout ${state.ok ? "success" : "danger"}`} style={{ width: "100%", margin: 0 }} role={state.ok ? "status" : "alert"}>{state.message}</div> : null}
      {outState.message ? <div className={`callout ${outState.ok ? "success" : "danger"}`} style={{ width: "100%", margin: 0 }} role={outState.ok ? "status" : "alert"}>{outState.message}</div> : null}
    </div>
  );
}

export function DecideButtons({ visitId }: { visitId: string }) {
  const [deny, setDeny] = useState(false);
  if (deny) {
    return (
      <Inline action={decideVisitAction} hidden={{ visitId, decision: "DENY" }} label="Decline" variant="danger">
        {(st) => <input name="reason" className="input" placeholder="Reason (required)" required aria-label="Reason for declining" style={st.errors?.reason ? { borderColor: "var(--danger)" } : undefined} />}
      </Inline>
    );
  }
  return (
    <div className="row gap-1">
      <Inline action={decideVisitAction} hidden={{ visitId, decision: "APPROVE" }} label="Approve" variant="primary" />
      <button type="button" className="btn sm" onClick={() => setDeny(true)}>Decline…</button>
    </div>
  );
}

export function CancelButton({ visitId }: { visitId: string }) {
  return <Inline action={cancelVisitAction} hidden={{ visitId }} label="Cancel visit" confirmText="Cancel this visit? The visitor's pass will stop working." />;
}

export function InviteForm({ desk, hosts, sites, purposes, today, defaultSite, defaultDuration }: {
  desk: boolean; hosts: Option[]; sites: Option[]; purposes: Option[]; today: string; defaultSite: string | null; defaultDuration: number;
}) {
  const [state, act, pending] = useForm(inviteVisitorAction);
  const [arrived, setArrived] = useState(false);
  return (
    <form action={act} className="stack gap-3">
      <FormBanner state={state} />
      <div className="grid grid-2">
        <Field label="Visitor's full name" name="fullName" state={state} required><TextInput name="fullName" state={state} required maxLength={120} /></Field>
        <Field label="Company" name="company" state={state}><TextInput name="company" state={state} maxLength={120} /></Field>
        <Field label="Mobile" name="phone" state={state} hint="Recognises repeat visitors"><TextInput name="phone" type="tel" state={state} maxLength={20} placeholder="98450 12345" /></Field>
        <Field label="Email" name="email" state={state} hint="They get their pass by email"><TextInput name="email" type="email" state={state} maxLength={160} /></Field>
        {desk ? (
          <Field label="Host" name="hostEmployeeId" state={state} required><SelectInput name="hostEmployeeId" state={state} options={hosts} placeholder="Choose the person they are visiting" required /></Field>
        ) : null}
        <Field label="Site" name="locationId" state={state}><SelectInput name="locationId" state={state} options={sites} defaultValue={defaultSite} placeholder="—" /></Field>
        <Field label="Purpose" name="purpose" state={state} required><SelectInput name="purpose" state={state} options={purposes} defaultValue="MEETING" /></Field>
        <Field label="Note for the front desk" name="purposeNote" state={state}><TextInput name="purposeNote" state={state} maxLength={300} placeholder="e.g. Room 4B, bring them up" /></Field>
      </div>
      {desk ? <CheckboxInputControlled checked={arrived} onChange={setArrived} /> : null}
      {!arrived ? (
        <div className="grid grid-3">
          <Field label="Date" name="expectedDate" state={state} required><TextInput name="expectedDate" type="date" state={state} defaultValue={today} min={today} required /></Field>
          <Field label="Time" name="expectedTime" state={state} required><TextInput name="expectedTime" type="time" state={state} defaultValue="10:00" required /></Field>
          <Field label="Expected length (minutes)" name="durationMinutes" state={state}><TextInput name="durationMinutes" type="number" state={state} defaultValue={defaultDuration} min={15} max={10080} /></Field>
        </div>
      ) : (
        <>
          <input type="hidden" name="expectedDate" value={today} /><input type="hidden" name="expectedTime" value="00:00" />
          <div className="grid grid-3">
            <Field label="ID shown" name="idType" state={state}><SelectInput name="idType" state={state} options={ID_TYPES} defaultValue="Aadhaar" /></Field>
            <Field label="Last 4 of the ID" name="idLast4" state={state} hint="Never the full number"><TextInput name="idLast4" state={state} maxLength={4} /></Field>
            <Field label="Expected length (minutes)" name="durationMinutes" state={state}><TextInput name="durationMinutes" type="number" state={state} defaultValue={defaultDuration} min={15} max={10080} /></Field>
          </div>
        </>
      )}
      <div className="grid grid-3">
        <Field label="Guests with them" name="guests" state={state}><TextInput name="guests" type="number" state={state} defaultValue={0} min={0} max={50} /></Field>
        <Field label="Vehicle number" name="vehicleNumber" state={state}><TextInput name="vehicleNumber" state={state} maxLength={20} placeholder="KA01AB1234" /></Field>
      </div>
      <div className="row gap-2">
        <SubmitButton pending={pending}>{arrived ? "Register and check in" : desk ? "Register visit" : "Send invitation"}</SubmitButton>
      </div>
    </form>
  );
}

function CheckboxInputControlled({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="checkbox-row">
      <input type="checkbox" name="arrivedNow" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span><span className="text-sm">The visitor is here now (walk-in)</span><div className="hint" style={{ marginTop: 1 }}>Registers and checks them in at once; the host is told they have arrived.</div></span>
    </label>
  );
}

export function SettingsForm({ s: v }: { s: { requireNda: boolean; ndaText: string | null; requireIdProof: boolean; walkInNeedsApproval: boolean; defaultVisitMinutes: number; overstayGraceMinutes: number; badgePrefix: string; retentionDays: number } }) {
  const [state, act, pending] = useForm(saveVmsSettingsAction);
  return (
    <form action={act} className="stack gap-3">
      <FormBanner state={state} />
      <CheckboxInput name="walkInNeedsApproval" label="Walk-ins at the kiosk wait for their host to approve" defaultChecked={v.walkInNeedsApproval} hint="The host gets a notification and an email with Approve and Decline." />
      <CheckboxInput name="requireIdProof" label="Record a photo ID at check-in" defaultChecked={v.requireIdProof} hint="Only the ID type and its last four characters are kept." />
      <CheckboxInput name="requireNda" label="Visitors accept an agreement before entering" defaultChecked={v.requireNda} hint="They can accept from their pass page before they arrive, or at the kiosk." />
      <Field label="Visitor agreement" name="ndaText" state={state}><TextArea name="ndaText" state={state} rows={4} defaultValue={v.ndaText} /></Field>
      <div className="grid grid-4">
        <Field label="Default visit length (min)" name="defaultVisitMinutes" state={state}><TextInput name="defaultVisitMinutes" type="number" state={state} defaultValue={v.defaultVisitMinutes} min={15} max={1440} /></Field>
        <Field label="Overstay after (min past end)" name="overstayGraceMinutes" state={state}><TextInput name="overstayGraceMinutes" type="number" state={state} defaultValue={v.overstayGraceMinutes} min={0} max={480} /></Field>
        <Field label="Badge prefix" name="badgePrefix" state={state}><TextInput name="badgePrefix" state={state} defaultValue={v.badgePrefix} maxLength={6} /></Field>
        <Field label="Keep visit records (days)" name="retentionDays" state={state} hint="Then deleted, per DPDP"><TextInput name="retentionDays" type="number" state={state} defaultValue={v.retentionDays} min={30} max={3650} /></Field>
      </div>
      <div><SubmitButton pending={pending}>Save settings</SubmitButton></div>
    </form>
  );
}

export function KioskControls({ enabled }: { enabled: boolean }) {
  return enabled ? (
    <div className="row gap-2 wrap">
      <Inline action={kioskAction} hidden={{ op: "rotate" }} label="Issue a new address" confirmText="Issue a new kiosk address? The tablet must open the new one." />
      <Inline action={kioskAction} hidden={{ op: "disable" }} label="Switch off" variant="danger" confirmText="Switch the lobby kiosk off?" />
    </div>
  ) : <Inline action={kioskAction} hidden={{ op: "enable" }} label="Switch on the lobby kiosk" variant="primary" />;
}

export function WatchlistForm() {
  const [state, act, pending] = useForm(saveWatchlistAction);
  return (
    <form action={act} className="stack gap-3">
      <FormBanner state={state} />
      <div className="grid grid-3">
        <Field label="Full name" name="fullName" state={state} required><TextInput name="fullName" state={state} required /></Field>
        <Field label="Mobile" name="phone" state={state}><TextInput name="phone" state={state} /></Field>
        <Field label="Email" name="email" state={state}><TextInput name="email" type="email" state={state} /></Field>
        <Field label="Company" name="company" state={state}><TextInput name="company" state={state} /></Field>
        <Field label="ID last 4" name="idLast4" state={state} hint="Tells apart people who share a name"><TextInput name="idLast4" state={state} maxLength={4} /></Field>
        <Field label="When they match" name="action" state={state}><SelectInput name="action" state={state} options={[{ value: "BLOCK", label: "Refuse entry and alert security" }, { value: "ALERT", label: "Let in, but alert security" }]} defaultValue="BLOCK" /></Field>
      </div>
      <Field label="Reason" name="reason" state={state} required><TextInput name="reason" state={state} required maxLength={500} placeholder="e.g. Trespass incident, 12 Aug" /></Field>
      <div><SubmitButton pending={pending}>Add to watchlist</SubmitButton></div>
    </form>
  );
}

export function WatchToggle({ id, active }: { id: string; active: boolean }) {
  return <Inline action={toggleWatchlistAction} hidden={{ id }} label={active ? "Pause" : "Resume"} />;
}

export function DeviceForm({ sites }: { sites: Option[] }) {
  const [state, act, pending] = useForm(saveDeviceAction);
  return (
    <form action={act} className="stack gap-3">
      <FormBanner state={state} />
      <input type="hidden" name="active" value="on" />
      <div className="grid grid-3">
        <Field label="Name" name="name" state={state} required><TextInput name="name" state={state} required placeholder="Main gate camera" /></Field>
        <Field label="Serial" name="serial" state={state} required hint="As the device or NVR reports it"><TextInput name="serial" state={state} required placeholder="CAM-BLR-01" /></Field>
        <Field label="Kind" name="kind" state={state}><SelectInput name="kind" state={state} options={[{ value: "CAMERA", label: "Camera" }, { value: "ACCESS_CONTROL", label: "Door / turnstile controller" }, { value: "NVR", label: "NVR / video analytics server" }, { value: "KIOSK", label: "Kiosk" }, { value: "OTHER", label: "Other" }]} defaultValue="CAMERA" /></Field>
        <Field label="Site" name="locationId" state={state}><SelectInput name="locationId" state={state} options={sites} placeholder="—" /></Field>
        <Field label="Zone" name="zone" state={state}><TextInput name="zone" state={state} placeholder="Lobby, Loading bay…" /></Field>
      </div>
      <CheckboxInput name="punchesAttendance" label="A recognised employee's face here counts as an attendance punch" hint="Use at entrances. The punch goes through the same rules as a biometric device." />
      <div><SubmitButton pending={pending}>Register device</SubmitButton></div>
    </form>
  );
}

export function DeviceDelete({ id, name }: { id: string; name: string }) {
  return <Inline action={deleteDeviceAction} hidden={{ id }} label="Remove" confirmText={`Remove ${name}? It will no longer be able to send events.`} />;
}

export function AckButton({ id }: { id: string }) {
  return <Inline action={acknowledgeEventAction} hidden={{ id }} label="Acknowledge" />;
}
