"use client";

import { useEffect, useState } from "react";

export interface ClockFence { name: string; lat: number; lng: number; radiusM: number }

/** Great-circle metres — the same sum the server makes, for the hint only. */
function metres(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6_371_000, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
const far = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`);

/**
 * What a clock-in form needs beyond the button when the attendance policy
 * asks for it: the device's location (hidden fields, filled from the
 * browser's geolocation once the person allows it) and a selfie taken with
 * the front camera. With the employee's workplaces, it also says whether
 * they look inside one — a hint only: the server makes the actual decision.
 */
export function ClockCapture({ locate, selfie, fences, maxAccuracyM = 100, compact = false }: {
  locate: boolean;
  selfie: boolean;
  /** The workplaces the employee may clock in at, for the hint. */
  fences?: ClockFence[] | null;
  maxAccuracyM?: number;
  compact?: boolean;
}) {
  const [pos, setPos] = useState<{ lat: number; lng: number; acc: number } | null>(null);
  const [status, setStatus] = useState<"idle" | "finding" | "found" | "denied" | "unavailable">("idle");
  const [attempt, setAttempt] = useState(0);
  const [preview, setPreview] = useState<string | null>(null);

  useEffect(() => {
    if (!locate) return;
    if (!("geolocation" in navigator)) { setStatus("unavailable"); return; }
    setStatus("finding");
    const id = navigator.geolocation.watchPosition(
      (p) => { setPos({ lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy }); setStatus("found"); },
      (e) => setStatus(e.code === e.PERMISSION_DENIED ? "denied" : "unavailable"),
      { enableHighAccuracy: true, maximumAge: 30_000, timeout: 20_000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [locate, attempt]);

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  // Where the fix stands against the workplaces, judged as the server will:
  // accuracy is tolerance at the edge, but a vague fix is refused outright.
  let hint: { tone: "ok" | "warn"; text: string } | null = null;
  if (locate && status === "found" && pos && fences) {
    if (fences.length === 0) {
      hint = { tone: "warn", text: "No workplace is assigned to you yet, so clock-in will be refused. Ask HR to assign one." };
    } else if (pos.acc > maxAccuracyM) {
      hint = { tone: "warn", text: `Your location is accurate only to about ${far(pos.acc)}; clock-in needs ${maxAccuracyM} m or better. Move near a window or outdoors.` };
    } else {
      const ranked = fences.map((f) => ({ f, d: metres(pos, f) })).sort((a, b) => a.d - b.d);
      const inside = ranked.find((x) => x.d - pos.acc <= x.f.radiusM);
      hint = inside
        ? { tone: "ok", text: `You are at ${inside.f.name}.` }
        : { tone: "warn", text: `About ${far(ranked[0].d)} from ${ranked[0].f.name}. Clock-in works within ${far(ranked[0].f.radiusM)} of it.` };
    }
  }

  const statusText = status === "finding" ? "Finding your location…"
    : status === "found" ? `Location found (within ${Math.round(pos!.acc)} m)`
    : status === "denied" ? "Location access is blocked. Allow it for this site in your browser's settings, then try again."
    : status === "unavailable" ? "Your location is not available right now. Turn on location services and try again."
    : null;

  return (
    <>
      {locate ? (
        <>
          <input type="hidden" name="latitude" value={pos?.lat ?? ""} />
          <input type="hidden" name="longitude" value={pos?.lng ?? ""} />
          <input type="hidden" name="accuracy" value={pos ? Math.round(pos.acc) : ""} />
          <div className="text-xs subtle" role="status" style={{ marginBottom: compact ? 2 : 6, flexBasis: "100%" }}>
            {statusText}
            {status === "denied" || status === "unavailable" ? (
              <> <button type="button" className="btn ghost sm" onClick={() => setAttempt((n) => n + 1)}>Try again</button></>
            ) : null}
            {hint ? <div style={{ color: hint.tone === "ok" ? "var(--success)" : "var(--warning)", marginTop: 2 }}>{hint.tone === "ok" ? "✓ " : ""}{hint.text}</div> : null}
            {!compact ? <div style={{ marginTop: 2 }}>Your location is checked only when you clock in or out, to confirm you are at an assigned workplace.</div> : null}
          </div>
        </>
      ) : null}
      {selfie ? (
        <label className="stack text-xs" style={{ marginBottom: 8, gap: 4 }}>
          <span>Selfie</span>
          <input className="input" type="file" name="selfie" accept="image/jpeg,image/png" capture="user" required
            onChange={(e) => { const f = e.target.files?.[0]; setPreview(f ? URL.createObjectURL(f) : null); }} />
          {preview ? <img src={preview} alt="Your selfie" style={{ width: 72, height: 72, objectFit: "cover", borderRadius: 8 }} /> : null}
        </label>
      ) : null}
    </>
  );
}

/**
 * After the geo-fence refused a punch, and the policy allows it: send the
 * same punch for approval with a reason. It sits inside the clock form, so
 * the location and selfie go with it; only this button sends `exception=1`.
 */
export function GeoException({ direction }: { direction: "in" | "out" }) {
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <button type="button" className="btn sm" style={{ marginTop: 6 }} onClick={() => setOpen(true)}>
        Clock {direction} anyway — send for approval
      </button>
    );
  }
  return (
    <div className="stack" style={{ gap: 6, marginTop: 8, flexBasis: "100%" }}>
      <label className="stack text-xs" style={{ gap: 4 }}>
        <span>Why are you clocking {direction} outside your workplace?</span>
        <textarea className="input" name="exceptionReason" maxLength={500} rows={2} placeholder="Client visit, field work, GPS not working inside the building…" />
      </label>
      <div className="row gap-2">
        <button type="submit" name="exception" value="1" className="btn primary sm">Send for approval</button>
        <button type="button" className="btn ghost sm" onClick={() => setOpen(false)}>Cancel</button>
      </div>
      <div className="text-xs subtle">Your manager decides; the punch counts only once approved.</div>
    </div>
  );
}
