"use client";

import { useEffect, useState } from "react";

/**
 * In-app notices for client components: `toast("Saved")` or
 * `toast("Couldn't delete", "danger")` from anywhere, shown by the one
 * <Toaster /> in the app shell, read out by screen readers, and gone after
 * a few seconds. Replaces the browser's alert() pop-ups.
 */

type Tone = "info" | "success" | "danger";
interface Toast { id: number; message: string; tone: Tone }
const EVENT = "boss:toast";
let seq = 0;

export function toast(message: string, tone: Tone = "info") {
  window.dispatchEvent(new CustomEvent<Toast>(EVENT, { detail: { id: ++seq, message, tone } }));
}

export function Toaster() {
  const [items, setItems] = useState<Toast[]>([]);
  useEffect(() => {
    const on = (e: Event) => {
      const t = (e as CustomEvent<Toast>).detail;
      setItems((xs) => [...xs.slice(-3), t]);
      window.setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== t.id)), t.tone === "danger" ? 7000 : 4000);
    };
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, []);
  return (
    <div className="b-toasts" aria-live="polite" aria-atomic="false">
      {items.map((t) => (
        <div key={t.id} className={`b-toast ${t.tone}`} role={t.tone === "danger" ? "alert" : "status"}>
          <span>{t.message}</span>
          <button type="button" aria-label="Dismiss" onClick={() => setItems((xs) => xs.filter((x) => x.id !== t.id))}>✕</button>
        </div>
      ))}
    </div>
  );
}
