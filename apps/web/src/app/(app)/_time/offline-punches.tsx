"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { syncOfflinePunchAction, type OfflinePunch } from "@/app/actions/time";
import { toast } from "@/components/toast";
import { OFFLINE_QUEUE_KEY as KEY, OFFLINE_QUEUE_EVENT as CHANGED, OFFLINE_QUEUE_MAX } from "@/lib/offline-queue";

/**
 * Clock-in without signal: a punch tapped while the phone is offline is
 * kept on the phone (with the moment it was tapped and the location then)
 * and sent as soon as the connection is back — on its own, or with "Send
 * now". The server checks it as of the moment it was recorded; one that
 * arrives late goes to the manager to confirm.
 *
 * Punches can be queued from the clock page while it is open, or from the
 * offline page the service worker shows when the app is opened with no
 * connection at all. Either way each one carries who recorded it, and is
 * only ever sent while that same person is signed in.
 */

/** The signed-in person's user id, provided by the app shell. */
export const OfflineOwner = createContext<string | null>(null);

const DAY = 86_400_000;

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
  if (list.length >= OFFLINE_QUEUE_MAX) return false;
  writeQueue([...list, p]);
  return true;
}

export const isOffline = () => typeof navigator !== "undefined" && navigator.onLine === false;

/** A punch recorded before punches carried an owner counts as the current person's, as it always did. */
const isMine = (p: OfflinePunch, userId: string | null) => !p.userId || !userId || p.userId === userId;

/** What is waiting on this phone for this person. */
export const readMine = (userId: string | null) => readQueue().filter((p) => isMine(p, userId));

let flushing: Promise<number> | null = null;

/**
 * Send this person's waiting punches; resolves to how many the server took.
 * One run at a time, however many parts of the page ask. Somebody else's
 * punches are left for them, until they are too old for the server to accept.
 */
export function flushQueue(userId: string | null): Promise<number> {
  if (flushing) return flushing;
  flushing = (async () => {
    if (isOffline()) return 0;
    const pending = readMine(userId);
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
    const now = Date.now();
    const rest = readQueue().filter((q) => !pending.some((p) => p.capturedAt === q.capturedAt && p.direction === q.direction))
      .filter((q) => isMine(q, userId) || now - q.capturedAt <= DAY);
    if (pending.length || rest.length !== readQueue().length) writeQueue([...kept, ...rest]);
    return sent;
  })().finally(() => { flushing = null; });
  return flushing;
}

/**
 * Sends the queue whenever the app is open and online, whichever page it
 * is on. Mounted once, in the app shell.
 */
export function OfflineFlusher() {
  const router = useRouter();
  const userId = useContext(OfflineOwner);
  useEffect(() => {
    const run = () => { void flushQueue(userId).then((sent) => { if (sent) router.refresh(); }); };
    run();
    window.addEventListener("online", run);
    return () => window.removeEventListener("online", run);
  }, [userId, router]);
  return null;
}

/** The phone's queue on the clock page: what is waiting, and "Send now". */
export function OfflineSync() {
  const router = useRouter();
  const userId = useContext(OfflineOwner);
  const [queue, setQueue] = useState<OfflinePunch[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const sync = () => setQueue(readMine(userId));
    sync();
    window.addEventListener(CHANGED, sync);
    return () => window.removeEventListener(CHANGED, sync);
  }, [userId]);

  if (!queue.length) return null;
  const send = async () => {
    setBusy(true);
    const sent = await flushQueue(userId);
    setBusy(false);
    if (sent) router.refresh();
  };
  const t = (ms: number) => new Date(ms).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
  return (
    <div className="callout warning" role="status" style={{ display: "block", marginTop: 12 }}>
      <div className="callout-title">{queue.length === 1 ? "1 punch is saved on this phone" : `${queue.length} punches are saved on this phone`}</div>
      <div className="text-sm">{queue.map((p) => `${p.direction === "in" ? "In" : "Out"} at ${t(p.capturedAt)}`).join(" · ")}. They&apos;ll be sent as soon as you&apos;re online.</div>
      <button type="button" className="btn sm" style={{ marginTop: 8 }} onClick={() => void send()} disabled={busy}>{busy ? "Sending…" : "Send now"}</button>
    </div>
  );
}
