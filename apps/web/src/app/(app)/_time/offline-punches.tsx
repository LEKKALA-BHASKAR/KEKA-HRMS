"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { syncOfflinePunchAction, type OfflinePunch } from "@/app/actions/time";
import { toast } from "@/components/toast";

/**
 * Clock-in without signal: a punch tapped while the phone is offline is
 * kept on the phone (with the moment it was tapped and the location then)
 * and sent as soon as the connection is back — on its own, or with "Send
 * now". The server checks it as of the moment it was recorded; one that
 * arrives late goes to the manager to confirm.
 */

const KEY = "boss:offline-punches";
const CHANGED = "boss:offline-punches-changed";

export function readQueue(): OfflinePunch[] {
  try {
    const raw = window.localStorage.getItem(KEY);
    const list = raw ? (JSON.parse(raw) as OfflinePunch[]) : [];
    return Array.isArray(list) ? list.filter((p) => p && (p.direction === "in" || p.direction === "out") && Number.isFinite(p.capturedAt)) : [];
  } catch {
    return [];
  }
}

function writeQueue(list: OfflinePunch[]) {
  try { window.localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* storage blocked: nothing to keep */ }
  window.dispatchEvent(new Event(CHANGED));
}

export function enqueuePunch(p: OfflinePunch): boolean {
  const list = readQueue();
  if (list.length >= 20) return false;
  writeQueue([...list, p]);
  return true;
}

export const isOffline = () => typeof navigator !== "undefined" && navigator.onLine === false;

/** The phone's queue: what is waiting, and sending it when the connection returns. */
export function OfflineSync() {
  const router = useRouter();
  const [queue, setQueue] = useState<OfflinePunch[]>([]);
  const [busy, setBusy] = useState(false);

  const flush = useCallback(async () => {
    if (busy || isOffline()) return;
    const pending = readQueue();
    if (!pending.length) return;
    setBusy(true);
    const kept: OfflinePunch[] = [];
    let sent = 0;
    for (const p of pending) {
      try {
        const res = await syncOfflinePunchAction(p);
        if (res.synced) {
          sent++;
          toast(res.message ?? "Sent.", res.ok ? "success" : "danger");
        } else kept.push(p);
      } catch {
        kept.push(p); // still no connection to the server
      }
    }
    writeQueue([...kept, ...readQueue().filter((q) => !pending.some((p) => p.capturedAt === q.capturedAt))]);
    setBusy(false);
    if (sent) router.refresh();
  }, [busy, router]);

  useEffect(() => {
    const sync = () => setQueue(readQueue());
    sync();
    void flush();
    const online = () => { void flush(); };
    window.addEventListener(CHANGED, sync);
    window.addEventListener("online", online);
    return () => { window.removeEventListener(CHANGED, sync); window.removeEventListener("online", online); };
  }, [flush]);

  if (!queue.length) return null;
  const t = (ms: number) => new Date(ms).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
  return (
    <div className="callout warning" role="status" style={{ display: "block", marginTop: 12 }}>
      <div className="callout-title">{queue.length === 1 ? "1 punch is saved on this phone" : `${queue.length} punches are saved on this phone`}</div>
      <div className="text-sm">{queue.map((p) => `${p.direction === "in" ? "In" : "Out"} at ${t(p.capturedAt)}`).join(" · ")}. They&apos;ll be sent as soon as you&apos;re online.</div>
      <button type="button" className="btn sm" style={{ marginTop: 8 }} onClick={() => void flush()} disabled={busy}>{busy ? "Sending…" : "Send now"}</button>
    </div>
  );
}
