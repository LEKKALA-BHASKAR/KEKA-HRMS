"use client";

import { useEffect } from "react";
import { OfflineFlusher, OfflineOwner } from "@/app/(app)/_time/offline-punches";
import { OFFLINE_PROFILE_KEY, type OfflineProfile } from "@/lib/offline-queue";
import { syncPushDevice } from "@/lib/push-client";

/** How long the phone's copy of the profile is trusted before it is fetched again. */
const PROFILE_FRESH_MS = 6 * 3_600_000;

function storedProfile(): OfflineProfile | null {
  try { return JSON.parse(window.localStorage.getItem(OFFLINE_PROFILE_KEY) ?? "null") as OfflineProfile | null; } catch { return null; }
}

/**
 * What makes the signed-in app behave like an installed one. Mounted once,
 * in the app shell, and renders nothing:
 *
 * - registers the service worker (public/sw.js), which shows the offline
 *   clock-in page when the app is opened with no signal and displays push
 *   notifications;
 * - keeps this phone's offline profile current: who clocks in here and what
 *   their attendance policy asks for, which the offline page cannot ask the
 *   server for;
 * - sends punches recorded offline as soon as any page of the app is open
 *   with a connection;
 * - makes sure a push subscription this browser holds belongs to the person
 *   now signed in.
 */
export function Pwa({ userId, pushKey }: { userId: string; pushKey: string | null }) {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => undefined);
  }, []);

  useEffect(() => {
    const have = storedProfile();
    if (have?.userId === userId && Date.now() - have.savedAt < PROFILE_FRESH_MS) return;
    // Somebody else's profile must not outlive their session on this phone.
    if (have && have.userId !== userId) { try { window.localStorage.removeItem(OFFLINE_PROFILE_KEY); } catch { /* storage blocked */ } }
    const ctl = new AbortController();
    fetch("/api/me/offline-profile", { signal: ctl.signal })
      .then((r) => (r.ok ? (r.json() as Promise<Omit<OfflineProfile, "savedAt">>) : null))
      .then((p) => { if (p?.userId === userId) window.localStorage.setItem(OFFLINE_PROFILE_KEY, JSON.stringify({ ...p, savedAt: Date.now() })); })
      .catch(() => undefined);
    return () => ctl.abort();
  }, [userId]);

  useEffect(() => { void syncPushDevice(pushKey); }, [userId, pushKey]);

  return <OfflineOwner.Provider value={userId}><OfflineFlusher /></OfflineOwner.Provider>;
}
