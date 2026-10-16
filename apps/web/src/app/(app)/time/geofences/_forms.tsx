"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useForm, Field, TextInput, SelectInput, CheckboxInput, FormBanner, SubmitButton, DangerButton } from "@/components/form";
import { GeoMap } from "@/components/geo-map";
import {
  saveGeofenceAction, deleteGeofenceAction, addGeofenceAssignmentAction, removeGeofenceAssignmentAction,
} from "@/app/actions/geofence";
import s from "./geofences.module.css";

export interface Option { value: string; label: string }
export interface FenceValues {
  id?: string; name?: string; kind?: string; address?: string | null;
  latitude?: number | null; longitude?: number | null; radiusM?: number; isActive?: boolean;
}

const RADIUS_PRESETS = [100, 200, 500, 1000];

/**
 * Create or edit a workplace: its details on the left, the map on the right.
 * A click on the map, a dragged pin, "Use my current location" or typed
 * coordinates all set the same centre; the radius redraws as it is typed.
 */
export function GeofenceEditor({ fence, kinds }: { fence?: FenceValues; kinds: Option[] }) {
  const f = fence ?? {};
  const [state, action, pending] = useForm(saveGeofenceAction);
  const [name, setName] = useState(f.name ?? "");
  const [lat, setLat] = useState(f.latitude != null ? String(f.latitude) : "");
  const [lng, setLng] = useState(f.longitude != null ? String(f.longitude) : "");
  const [radius, setRadius] = useState(String(f.radiusM ?? 200));
  const [locating, setLocating] = useState<"idle" | "finding" | "error">("idle");
  const [locateNote, setLocateNote] = useState<string | null>(null);

  const la = Number(lat), lo = Number(lng), r = Number(radius);
  const placed = lat !== "" && lng !== "" && Number.isFinite(la) && Number.isFinite(lo) && Math.abs(la) <= 90 && Math.abs(lo) <= 180;
  const preview = useMemo(
    () => (placed ? [{ id: f.id ?? "draft", name: name || "New workplace", lat: la, lng: lo, radiusM: Number.isFinite(r) && r > 0 ? r : 0 }] : []),
    [placed, f.id, name, la, lo, r],
  );

  function useCurrentLocation() {
    if (!("geolocation" in navigator)) { setLocating("error"); setLocateNote("This browser cannot share its location."); return; }
    setLocating("finding");
    setLocateNote(null);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setLat(p.coords.latitude.toFixed(7));
        setLng(p.coords.longitude.toFixed(7));
        setLocating("idle");
        setLocateNote(`Set to where this device is, accurate to about ${Math.round(p.coords.accuracy)} m.`);
      },
      (e) => {
        setLocating("error");
        setLocateNote(e.code === e.PERMISSION_DENIED ? "Location access is blocked for this site." : "Your location is not available right now.");
      },
      { enableHighAccuracy: true, timeout: 15_000 },
    );
  }

  const errorOf = (k: string) => state.errors?.[k];
  return (
    <form action={action} className={s.editor}>
      {f.id ? <input type="hidden" name="id" value={f.id} /> : null}
      <div className={s.editorFields}>
        <FormBanner state={state} />
        <button type="button" className={`btn ghost sm ${s.locate}`} onClick={useCurrentLocation} disabled={locating === "finding"}>
          <span aria-hidden="true">◎</span> {locating === "finding" ? "Finding your location…" : "Use my current location"}
        </button>
        {locateNote ? <div className={`text-xs ${locating === "error" ? "neg" : "subtle"}`} role="status">{locateNote}</div> : null}
        <Field label="Name" name="name" state={state} required>
          <input className="input" name="name" value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} placeholder="Bengaluru HQ" />
        </Field>
        <div className="grid grid-2">
          <Field label="Type" name="kind" state={state} required>
            <SelectInput name="kind" state={state} options={kinds} defaultValue={f.kind ?? "OFFICE"} required />
          </Field>
          <Field label="Status" name="isActive" state={state}>
            <CheckboxInput name="isActive" label="Active — accepts clock-ins" defaultChecked={f.isActive ?? true} />
          </Field>
        </div>
        <Field label="Address" name="address" state={state} hint="For people reading the list; the map uses the coordinates">
          <TextInput name="address" state={state} defaultValue={f.address ?? ""} maxLength={300} placeholder="80 Feet Road, Koramangala" />
        </Field>
        <div className="grid grid-2">
          <Field label="Latitude" name="latitude" state={state} required>
            <input className="input num" name="latitude" inputMode="decimal" value={lat} onChange={(e) => setLat(e.target.value.trim())} required
              placeholder="12.9352" aria-invalid={!!errorOf("latitude")} />
          </Field>
          <Field label="Longitude" name="longitude" state={state} required>
            <input className="input num" name="longitude" inputMode="decimal" value={lng} onChange={(e) => setLng(e.target.value.trim())} required
              placeholder="77.6245" aria-invalid={!!errorOf("longitude")} />
          </Field>
        </div>
        <Field label="Radius (metres)" name="radiusM" state={state} required hint="Clock-in is allowed within this distance of the centre">
          <input className="input num" name="radiusM" type="number" min={25} max={10000} step={5} value={radius} onChange={(e) => setRadius(e.target.value)} required />
        </Field>
        <div className={s.presets} role="group" aria-label="Common radii">
          {RADIUS_PRESETS.map((p) => (
            <button key={p} type="button" className={`${s.chip}${Number(radius) === p ? ` ${s.chipOn}` : ""}`} onClick={() => setRadius(String(p))} aria-pressed={Number(radius) === p}>
              {p >= 1000 ? `${p / 1000} km` : `${p} m`}
            </button>
          ))}
        </div>
        <div className="row gap-2" style={{ marginTop: 6 }}>
          <Link href={f.id ? `/time/geofences/${f.id}` : "/time/geofences"} className="btn">Cancel</Link>
          <SubmitButton pending={pending}>{f.id ? "Save workplace" : "Create workplace"}</SubmitButton>
        </div>
      </div>
      <div className={s.editorMap}>
        <GeoMap
          fences={preview}
          onMove={(nLat, nLng) => { setLat(String(nLat)); setLng(String(nLng)); }}
          height={420}
          label="Map: click to place the workplace, or drag its pin"
        />
        <div className="text-xs subtle" style={{ marginTop: 6 }}>
          {placed
            ? <>Click the map or drag the pin to move the centre. <a href={`https://www.openstreetmap.org/?mlat=${la}&mlon=${lo}#map=17/${la}/${lo}`} target="_blank" rel="noreferrer">Check on OpenStreetMap ↗</a></>
            : "Click the map where the workplace is, or use your current location."}
        </div>
      </div>
    </form>
  );
}

export function AssignmentForm({ geofenceId, scopes, targets }: {
  geofenceId: string;
  scopes: Option[];
  targets: Record<string, Option[]>;
}) {
  const [state, action, pending] = useForm(addGeofenceAssignmentAction);
  const [scope, setScope] = useState(scopes[0]?.value ?? "DEPARTMENT");
  const options = targets[scope] ?? [];
  return (
    <form action={action} className={s.assignForm}>
      <input type="hidden" name="geofenceId" value={geofenceId} />
      <Field label="Assign to" name="scope" state={state}>
        <select className="select" name="scope" value={scope} onChange={(e) => setScope(e.target.value)}>
          {scopes.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </Field>
      {scope === "EVERYONE" ? <input type="hidden" name="targetId" value="*" /> : (
        <Field label={scopes.find((o) => o.value === scope)?.label ?? "Target"} name="targetId" state={state}>
          {/* Keyed by scope so switching scope resets the choice. */}
          <SelectInput key={scope} name="targetId" state={state} options={options} placeholder={options.length ? "Choose…" : "None available"} required />
        </Field>
      )}
      <div className={s.assignSubmit}>
        <SubmitButton pending={pending}>Add assignment</SubmitButton>
      </div>
      {state.message ? <div className={`text-xs ${state.ok ? "pos" : "neg"} ${s.assignMsg}`} role="status">{state.message}</div> : null}
    </form>
  );
}

export function RemoveAssignmentButton({ id, label }: { id: string; label: string }) {
  const [state, action, pending] = useForm(removeGeofenceAssignmentAction);
  return (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      <button className="btn ghost sm" type="submit" disabled={pending} aria-label={`Remove ${label}`}>{pending ? "…" : "Remove"}</button>
      {state.message && !state.ok ? <div className="text-xs neg">{state.message}</div> : null}
    </form>
  );
}

export function DeleteGeofenceButton({ id }: { id: string }) {
  return <DangerButton action={deleteGeofenceAction} hidden={{ id }} label="Delete workplace" confirmLabel="Yes, delete it" />;
}
