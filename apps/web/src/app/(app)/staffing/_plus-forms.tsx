"use client";

import { useState } from "react";
import { useForm, Field, TextInput, TextArea, FormBanner, SubmitButton } from "@/components/form";
import { parseCvAction, createCandidateFromCvAction, sendSmsAction } from "@/app/actions/staffing";

interface Parsed { firstName: string | null; lastName: string | null; email: string | null; phone: string | null; title: string | null; city: string | null; experienceYears: number | null; skills: string[]; duplicateOf: { id: string; name: string } | null }

/** Paste a CV, read it, check the fields, save the candidate. */
export function AddFromCv() {
  const [read, readAct, reading] = useForm(parseCvAction);
  const [saved, saveAct, saving] = useForm(createCandidateFromCvAction);
  const p = read.ok && typeof read.data?.parsed === "string" ? (JSON.parse(read.data.parsed) as Parsed) : null;
  const v = saved.values ?? {};
  const val = (k: keyof Parsed) => v[k] ?? (p && p[k] !== null && p[k] !== undefined ? String(Array.isArray(p[k]) ? (p[k] as string[]).join(", ") : p[k]) : "");
  return (
    <div className="grid grid-2" style={{ alignItems: "start" }}>
      <form action={readAct} className="stack gap-2">
        <Field label="CV text" name="cv" state={read} hint="Copy the text out of the PDF or Word file and paste it here"><TextArea name="cv" rows={18} state={read} defaultValue={read.values?.cv} /></Field>
        <div className="row gap-2"><SubmitButton pending={reading} size="sm" variant="default">Read CV</SubmitButton>{read.message ? <span className="text-sm" role="status" style={{ color: read.ok ? "var(--success)" : "var(--danger)" }}>{read.message}</span> : null}</div>
      </form>
      <form action={saveAct} className="stack gap-2" key={JSON.stringify(p)}>
        <FormBanner state={saved} />
        {p?.duplicateOf ? <div className="callout warning text-sm" role="alert">{p.duplicateOf.name} already has this email or phone. <a href={`/hiring/candidates/${p.duplicateOf.id}`}>Open their profile</a> instead of adding a duplicate.</div> : null}
        <div className="grid grid-2">
          <Field label="First name" name="firstName" state={saved} required><TextInput name="firstName" state={saved} defaultValue={val("firstName")} required /></Field>
          <Field label="Last name" name="lastName" state={saved} required><TextInput name="lastName" state={saved} defaultValue={val("lastName")} required /></Field>
          <Field label="Email" name="email" state={saved} required><TextInput name="email" type="email" state={saved} defaultValue={val("email")} required /></Field>
          <Field label="Mobile" name="phone" state={saved}><TextInput name="phone" state={saved} defaultValue={val("phone")} /></Field>
          <Field label="Current title" name="title" state={saved}><TextInput name="title" state={saved} defaultValue={val("title")} /></Field>
          <Field label="City" name="city" state={saved}><TextInput name="city" state={saved} defaultValue={val("city")} /></Field>
          <Field label="Years of experience" name="experienceYears" state={saved}><TextInput name="experienceYears" type="number" step="0.5" state={saved} defaultValue={val("experienceYears")} /></Field>
        </div>
        <Field label="Skills" name="skills" state={saved} hint="Comma separated; matched against your job orders' skills"><TextInput name="skills" state={saved} defaultValue={val("skills")} /></Field>
        <div><SubmitButton pending={saving} size="sm">Add candidate</SubmitButton></div>
      </form>
    </div>
  );
}

export interface SmsPerson { id: string; name: string; phone: string | null; optedOut: boolean; note?: string }

/** Choose people and write one text; {firstName}, {jobTitle}, {client} and {company} are filled in per person. */
export function SmsComposer({ people, jobTitle, client, preset }: { people: SmsPerson[]; jobTitle?: string; client?: string; preset?: string }) {
  const [state, act, pending] = useForm(sendSmsAction);
  const [body, setBody] = useState(state.values?.body ?? preset ?? "");
  const textable = people.filter((p) => p.phone && !p.optedOut);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const toggle = (id: string) => setChosen((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const parts = Math.max(1, Math.ceil(body.length / 160));
  return (
    <form action={act} className="stack gap-2">
      <FormBanner state={state} />
      {jobTitle ? <input type="hidden" name="jobTitle" value={jobTitle} /> : null}
      {client ? <input type="hidden" name="client" value={client} /> : null}
      <div className="row gap-2 wrap" style={{ alignItems: "center" }}>
        <span className="text-sm strong">{chosen.size} of {textable.length} chosen</span>
        <button type="button" className="btn sm" onClick={() => setChosen(new Set(textable.map((p) => p.id)))}>Choose all</button>
        <button type="button" className="btn sm" onClick={() => setChosen(new Set())}>Clear</button>
      </div>
      <div style={{ maxHeight: 260, overflow: "auto", border: "1px solid var(--border)", borderRadius: 6 }}>
        <table className="data"><tbody>
          {people.map((p) => (
            <tr key={p.id}>
              <td style={{ width: 32 }}><input type="checkbox" name="candidateId" value={p.id} aria-label={`Text ${p.name}`} disabled={!p.phone || p.optedOut} checked={chosen.has(p.id)} onChange={() => toggle(p.id)} /></td>
              <td>{p.name}{p.note ? <div className="text-xs muted">{p.note}</div> : null}</td>
              <td className="muted text-sm">{p.optedOut ? "Opted out" : p.phone ?? "No mobile"}</td>
            </tr>
          ))}
        </tbody></table>
      </div>
      <Field label="Message" name="body" state={state} hint={`${body.length}/640 · ${parts} SMS part${parts === 1 ? "" : "s"} · {firstName} {jobTitle} {client} {company}`}>
        <textarea id="body" name="body" className="textarea" rows={3} value={body} onChange={(e) => setBody(e.target.value)} maxLength={640} />
      </Field>
      <p className="text-xs muted">Every text ends the conversation if they reply STOP — they are not texted again unless they reply START.</p>
      <div><SubmitButton pending={pending} size="sm">Send text{chosen.size === 1 ? "" : "s"}</SubmitButton></div>
    </form>
  );
}
