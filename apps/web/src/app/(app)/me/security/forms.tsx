"use client";

import { useForm, Field, FormBanner, SubmitButton } from "@/components/form";
import { startTotpAction, confirmTotpAction, disableTotpAction, newRecoveryCodesAction } from "@/app/actions/account-security";
import type { ActionState } from "@/lib/forms";

function CodeInput({ state, label = "Code from the app" }: { state: ActionState; label?: string }) {
  return (
    <Field label={label} name="code" state={state} required>
      <input id="code" name="code" className="input mono" inputMode="numeric" autoComplete="one-time-code" maxLength={11} required
        style={{ fontSize: 20, letterSpacing: ".2em", width: 200, ...(state.errors?.code ? { borderColor: "var(--danger)" } : {}) }} />
    </Field>
  );
}

function RecoveryCodes({ state }: { state: ActionState }) {
  const codes = typeof state.data?.recovery === "string" ? state.data.recovery.split(" ") : [];
  if (!codes.length) return null;
  return (
    <div className="callout warning" style={{ display: "block" }}>
      <div className="callout-title">Save your recovery codes now</div>
      <div className="text-sm">Each works once if you lose your phone. They won&apos;t be shown again.</div>
      <div className="mono" style={{ display: "grid", gridTemplateColumns: "repeat(2, max-content)", gap: "4px 24px", marginTop: 10, fontSize: 15 }}>
        {codes.map((c) => <span key={c}>{c}</span>)}
      </div>
      <button type="button" className="btn sm" style={{ marginTop: 10 }} onClick={() => navigator.clipboard?.writeText(codes.join("\n"))}>Copy codes</button>
    </div>
  );
}

export function StartTotp() {
  const [state, act, pending] = useForm(startTotpAction);
  return (
    <form action={act}>
      <FormBanner state={state} />
      <SubmitButton pending={pending}>Set up authenticator app</SubmitButton>
    </form>
  );
}

export function ConfirmTotp() {
  const [state, act, pending] = useForm(confirmTotpAction);
  const [cancelState, cancel, cancelling] = useForm(disableTotpAction);
  return (
    <div className="stack gap-3">
      <ol className="text-sm" style={{ margin: 0, paddingLeft: 18, lineHeight: 1.7 }}>
        <li>Open your authenticator app and add an account.</li>
        <li>Scan the QR code (or type the key).</li>
        <li>Enter the six-digit code it shows.</li>
      </ol>
      <form action={act} className="stack gap-2">
        <FormBanner state={state} />
        <CodeInput state={state} />
        <div className="row gap-2">
          <SubmitButton pending={pending}>Turn on</SubmitButton>
          <button type="submit" formAction={cancel} className="btn ghost" disabled={cancelling} formNoValidate>Cancel set-up</button>
        </div>
        {cancelState.message ? <div className="text-xs muted">{cancelState.message}</div> : null}
      </form>
      <RecoveryCodes state={state} />
    </div>
  );
}

export function DisableTotp() {
  const [state, act, pending] = useForm(disableTotpAction);
  return (
    <form action={act} className="stack gap-2">
      <div className="strong text-sm">Turn off</div>
      <FormBanner state={state} />
      <CodeInput state={state} label="Current code or a recovery code" />
      <div><SubmitButton pending={pending} variant="danger">Turn off authenticator codes</SubmitButton></div>
    </form>
  );
}

export function NewRecoveryCodes() {
  const [state, act, pending] = useForm(newRecoveryCodesAction);
  return (
    <form action={act} className="stack gap-2">
      <div className="strong text-sm">New recovery codes</div>
      <FormBanner state={state} />
      <CodeInput state={state} />
      <div><SubmitButton pending={pending} variant="default">Replace recovery codes</SubmitButton></div>
      <RecoveryCodes state={state} />
    </form>
  );
}
