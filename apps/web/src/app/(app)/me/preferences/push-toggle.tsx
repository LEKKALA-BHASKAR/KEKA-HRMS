"use client";

import { useEffect, useState } from "react";
import { testPushAction } from "@/app/actions/push";
import { currentSubscription, disablePush, enablePush, pushSupport } from "@/lib/push-client";

type State = "checking" | "unsupported" | "ios-install" | "blocked" | "off" | "on";

/**
 * Notifications on this device: the switch, what state it is in and why,
 * and "Send a test". Each device is switched on its own, because the
 * browser asks for permission per device; the choice of what to be told
 * about is the form above and applies everywhere. What happened is said in
 * the card itself rather than in a toast, which on a phone would sit on top
 * of these very buttons.
 */
export function PushToggle({ serverKey }: { serverKey: string | null }) {
  const [state, setState] = useState<State>("checking");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ text: string; ok: boolean } | null>(null);

  useEffect(() => {
    let live = true;
    (async () => {
      const support = pushSupport();
      if (support !== "ok") { if (live) setState(support); return; }
      if (Notification.permission === "denied") { if (live) setState("blocked"); return; }
      const sub = await currentSubscription();
      if (live) setState(sub ? "on" : "off");
    })();
    return () => { live = false; };
  }, []);

  if (!serverKey) {
    return <p className="text-sm muted">Notifications to phones and browsers are not set up on this server yet. Your administrator can turn them on.</p>;
  }

  const turnOn = async () => {
    setBusy(true);
    const res = await enablePush(serverKey);
    setBusy(false);
    setSaid(res.ok ? null : { text: res.message, ok: false });
    setState(res.ok ? "on" : Notification.permission === "denied" ? "blocked" : "off");
  };
  const turnOff = async () => {
    setBusy(true);
    await disablePush();
    setBusy(false);
    setSaid(null);
    setState("off");
  };
  const test = async () => {
    setBusy(true);
    const res = await testPushAction().catch(() => ({ ok: false, message: "Could not send the test. Check your connection." }));
    setBusy(false);
    setSaid({ text: res.message ?? "", ok: !!res.ok });
  };

  const explain: Record<State, string> = {
    checking: "Checking this device…",
    unsupported: "This browser cannot show notifications. Try Chrome, Edge, Firefox or Safari.",
    "ios-install": "On an iPhone or iPad, add BOSS-HR to your home screen first (Share, then Add to Home Screen), open it from there, and turn this on.",
    blocked: "Notifications are blocked for this site on this device. Allow them in your browser's site settings, then reload this page.",
    off: "Off on this device. Turn it on to get approvals, leave and attendance updates, announcements and the rest here as they happen, even when BOSS-HR is closed.",
    on: "On for this device. You'll get the same notifications as in the app, as they happen.",
  };

  return (
    <div className="stack" style={{ gap: 10 }}>
      <p className="text-sm muted" role="status" style={{ margin: 0 }}>{explain[state]}</p>
      {state === "off" ? (
        <div><button type="button" className="btn primary" onClick={() => void turnOn()} disabled={busy}>{busy ? "Turning on…" : "Turn on notifications"}</button></div>
      ) : null}
      {state === "on" ? (
        <div className="row gap-2">
          <button type="button" className="btn" onClick={() => void test()} disabled={busy}>Send a test</button>
          <button type="button" className="btn ghost" onClick={() => void turnOff()} disabled={busy}>Turn off on this device</button>
        </div>
      ) : null}
      {said && state !== "blocked" ? (
        <p className="text-sm" role="status" style={{ margin: 0, color: said.ok ? "var(--success)" : "var(--danger)" }}>{said.text}</p>
      ) : null}
    </div>
  );
}
