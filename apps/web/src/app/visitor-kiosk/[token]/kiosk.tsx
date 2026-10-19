"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  kioskCheckInAction, kioskCheckOutAction, kioskHostSearchAction, kioskWalkInAction, kioskStatusAction,
  type KioskResult, type HostHit,
} from "./actions";
import s from "./kiosk.module.css";

type Mode = "home" | "pass" | "walkin" | "out" | "nda" | "waiting" | "result";
interface Option { value: string; label: string }

/** BarcodeDetector is in Chromium (the usual Android kiosk tablet); elsewhere the visitor types the code. */
type Detector = { detect: (src: CanvasImageSource) => Promise<Array<{ rawValue: string }>> };
const detectorFor = (): Detector | null => {
  const BD = (globalThis as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => Detector }).BarcodeDetector;
  return BD ? new BD({ formats: ["qr_code"] }) : null;
};

export function KioskApp({ token, company, nda, purposes }: { token: string; company: string; nda: string | null; purposes: Option[] }) {
  const [mode, setMode] = useState<Mode>("home");
  const [code, setCode] = useState("");
  const [result, setResult] = useState<KioskResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reset = useCallback(() => { setMode("home"); setCode(""); setResult(null); setError(null); setBusy(false); }, []);

  // Back to the welcome screen after a while, so the next visitor starts fresh.
  useEffect(() => {
    if (mode === "home" || mode === "waiting") return;
    const t = window.setTimeout(reset, mode === "result" ? 15_000 : 90_000);
    return () => window.clearTimeout(t);
  }, [mode, result, reset]);

  const checkIn = useCallback(async (raw: string, accepted = false) => {
    setBusy(true); setError(null);
    const r = await kioskCheckInAction(token, raw, accepted);
    setBusy(false);
    if (r.kind === "nda" && nda) { setCode(raw); setMode("nda"); return; }
    if (r.ok) { setResult(r); setMode("result"); } else setError(r.message);
  }, [token, nda]);

  // After a walk-in, wait for the host's decision.
  useEffect(() => {
    if (mode !== "waiting" || !code) return;
    let stop = false;
    const tick = async () => {
      const st = await kioskStatusAction(token, code);
      if (stop) return;
      if (st === "approved") { if (nda) setMode("nda"); else await checkIn(code, true); }
      else if (st === "declined") { setResult({ ok: false, message: "Your host can't see you right now. Please speak to reception." }); setMode("result"); }
    };
    const t = window.setInterval(tick, 4000);
    return () => { stop = true; window.clearInterval(t); };
  }, [mode, code, token, nda, checkIn]);

  return (
    <main className={s.page}>
      <header className={s.top}>
        <span className={s.brand}><span className={s.mark}>B</span>{company}</span>
        {mode !== "home" ? <button type="button" className={s.back} onClick={reset}>Start over</button> : null}
      </header>

      {mode === "home" ? (
        <section className={s.home}>
          <h1>Welcome</h1>
          <p>Please check in for your visit.</p>
          <div className={s.choices}>
            <button type="button" className={s.choice} onClick={() => setMode("pass")}><strong>I have a pass</strong><span>Scan the QR or type the code from your invitation</span></button>
            <button type="button" className={s.choice} onClick={() => setMode("walkin")}><strong>I don&apos;t have a pass</strong><span>Tell us who you&apos;re here to see</span></button>
            <button type="button" className={`${s.choice} ${s.quiet}`} onClick={() => setMode("out")}><strong>I&apos;m leaving</strong><span>Check out</span></button>
          </div>
        </section>
      ) : null}

      {mode === "pass" ? <PassEntry busy={busy} error={error} onSubmit={(c) => checkIn(c)} label="Check in" /> : null}
      {mode === "out" ? (
        <PassEntry busy={busy} error={error} label="Check out" scan={false} onSubmit={async (c) => {
          setBusy(true); setError(null);
          const r = await kioskCheckOutAction(token, c);
          setBusy(false);
          if (r.ok) { setResult(r); setMode("result"); } else setError(r.message);
        }} />
      ) : null}

      {mode === "nda" && nda ? (
        <section className={s.panel}>
          <h2>Visitor agreement</h2>
          <p className={s.nda}>{nda}</p>
          {error ? <p className={s.error} role="alert">{error}</p> : null}
          <button type="button" className={s.primary} disabled={busy} onClick={() => checkIn(code, true)}>{busy ? "Checking in…" : "I agree — check me in"}</button>
        </section>
      ) : null}

      {mode === "walkin" ? (
        <WalkIn token={token} purposes={purposes} onDone={(r) => {
          if (r.kind === "waiting" && r.code) { setCode(r.code); setResult(r); setMode("waiting"); }
          else { setResult(r); setMode("result"); }
        }} />
      ) : null}

      {mode === "waiting" && result ? (
        <section className={s.panel}>
          <div className={s.spinner} aria-hidden="true" />
          <h2>Waiting for your host</h2>
          <p className={s.big}>{result.message}</p>
        </section>
      ) : null}

      {mode === "result" && result ? (
        <section className={s.panel} role="status">
          <h2>{result.ok ? (result.kind === "bye" ? "Goodbye" : "You're checked in") : "Please see reception"}</h2>
          {result.badge ? <p className={s.badge}>{result.badge}</p> : null}
          <p className={s.big}>{result.message}</p>
          <button type="button" className={s.primary} onClick={reset}>Done</button>
        </section>
      ) : null}
    </main>
  );
}

function PassEntry({ busy, error, onSubmit, label, scan = true }: { busy: boolean; error: string | null; onSubmit: (code: string) => void; label: string; scan?: boolean }) {
  const [value, setValue] = useState("");
  const [scanning, setScanning] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const canScan = scan && typeof window !== "undefined" && !!detectorFor() && !!navigator.mediaDevices?.getUserMedia;

  useEffect(() => {
    if (!scanning) return;
    let stream: MediaStream | null = null;
    let timer = 0;
    let stopped = false;
    const detector = detectorFor();
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" } });
        if (stopped || !video.current) return;
        video.current.srcObject = stream;
        await video.current.play();
        timer = window.setInterval(async () => {
          if (!video.current || !detector) return;
          const hits = await detector.detect(video.current).catch(() => []);
          const raw = hits[0]?.rawValue;
          if (raw) { setScanning(false); setValue(raw); onSubmit(raw); }
        }, 350);
      } catch { setScanning(false); }
    })();
    return () => { stopped = true; window.clearInterval(timer); stream?.getTracks().forEach((t) => t.stop()); };
  }, [scanning, onSubmit]);

  return (
    <section className={s.panel}>
      <h2>{label}</h2>
      {scanning ? (
        <div className={s.camera}>
          <video ref={video} playsInline muted />
          <p>Hold the QR on your phone up to the camera.</p>
          <button type="button" className={s.secondary} onClick={() => setScanning(false)}>Type the code instead</button>
        </div>
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); if (value.trim()) onSubmit(value); }}>
          <input className={s.codeInput} value={value} onChange={(e) => setValue(e.target.value.toUpperCase())} placeholder="ABCD-2345" aria-label="Pass code"
            autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={20} autoFocus />
          {error ? <p className={s.error} role="alert">{error}</p> : null}
          <button type="submit" className={s.primary} disabled={busy || !value.trim()}>{busy ? "One moment…" : label}</button>
          {canScan ? <button type="button" className={s.secondary} onClick={() => setScanning(true)}>Scan my QR instead</button> : null}
        </form>
      )}
    </section>
  );
}

function WalkIn({ token, purposes, onDone }: { token: string; purposes: Option[]; onDone: (r: KioskResult) => void }) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<HostHit[]>([]);
  const [host, setHost] = useState<HostHit | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (host || q.trim().length < 2) { setHits([]); return; }
    let live = true;
    const t = window.setTimeout(async () => { const r = await kioskHostSearchAction(token, q); if (live) setHits(r); }, 220);
    return () => { live = false; window.clearTimeout(t); };
  }, [q, host, token]);

  return (
    <section className={s.panel}>
      <h2>Who are you here to see?</h2>
      {host ? (
        <div className={s.chosen}><span><strong>{host.name}</strong>{host.department ? ` · ${host.department}` : ""}</span><button type="button" className={s.link} onClick={() => { setHost(null); setQ(""); }}>Change</button></div>
      ) : (
        <>
          <input className={s.input} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Start typing their name" aria-label="Host name" autoFocus />
          {hits.length ? (
            <ul className={s.hits}>
              {hits.map((h) => <li key={h.id}><button type="button" onClick={() => setHost(h)}><strong>{h.name}</strong>{h.department ? <span>{h.department}</span> : null}</button></li>)}
            </ul>
          ) : q.trim().length >= 2 ? <p className={s.hint}>No one by that name. Try their first name, or ask at reception.</p> : null}
        </>
      )}
      {host ? (
        <form className={s.form} onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          setBusy(true); setError(null);
          const r = await kioskWalkInAction(token, {
            fullName: String(f.get("fullName") ?? ""), phone: String(f.get("phone") ?? ""), company: String(f.get("company") ?? ""),
            hostId: host.id, purpose: String(f.get("purpose") ?? "MEETING"), guests: Number(f.get("guests") ?? 0),
          });
          setBusy(false);
          if (r.ok || r.kind) onDone(r); else setError(r.message);
        }}>
          <input className={s.input} name="fullName" placeholder="Your full name" aria-label="Your full name" required minLength={2} maxLength={120} />
          <input className={s.input} name="phone" type="tel" inputMode="tel" placeholder="Mobile number" aria-label="Mobile number" maxLength={20} />
          <input className={s.input} name="company" placeholder="Company (optional)" aria-label="Company" maxLength={120} />
          <div className={s.row}>
            <select className={s.input} name="purpose" defaultValue="MEETING" aria-label="Purpose">{purposes.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}</select>
            <input className={s.input} name="guests" type="number" min={0} max={20} defaultValue={0} aria-label="People with you" />
          </div>
          {error ? <p className={s.error} role="alert">{error}</p> : null}
          <button type="submit" className={s.primary} disabled={busy}>{busy ? "Sending…" : `Ask ${host.name.split(" ")[0]} to let me in`}</button>
        </form>
      ) : null}
    </section>
  );
}
