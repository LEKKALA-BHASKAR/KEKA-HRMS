"use server";

import { headers } from "next/headers";
import { claimPushDevice, pushPublicKey, removePushSubscription, savePushSubscription, sendTestPush } from "@keka/services";
import { requireViewer } from "@/lib/context";
import { writeAudit, type ActionState } from "@/lib/forms";
import { throttled } from "@/lib/throttle";
import { deviceLabel } from "@/lib/device-label";

/**
 * Notifications on a person's own phone or browser. Every action here is
 * about the signed-in person's own devices: there is no permission that
 * lets anyone register, see or message somebody else's.
 */

/** What `PushSubscription.toJSON()` gives in the browser. */
export interface BrowserSubscription {
  endpoint?: string;
  keys?: { p256dh?: string; auth?: string };
}

const OFF: ActionState = { ok: false, message: "Notifications to devices are not set up on this server yet." };

/** Turn notifications on for the device this request comes from. */
export async function subscribePushAction(sub: BrowserSubscription): Promise<ActionState> {
  const viewer = await requireViewer();
  if (!pushPublicKey()) return OFF;
  const userAgent = (await headers()).get("user-agent");
  const res = await savePushSubscription({
    tenantId: viewer.tenantId, userId: viewer.user.id,
    endpoint: String(sub?.endpoint ?? ""), p256dh: String(sub?.keys?.p256dh ?? ""), auth: String(sub?.keys?.auth ?? ""), userAgent,
  });
  if (!res.ok) return { ok: false, message: res.message };
  await writeAudit(viewer, {
    module: "AUTH", action: "CREATE", entityType: "PushSubscription", entityId: res.id,
    summary: `Turned on notifications on a device (${deviceLabel(userAgent)})`,
  });
  return { ok: true, message: "Notifications are on for this device." };
}

/** Turn them off for one device. Also called on the way out when signing out. */
export async function unsubscribePushAction(endpoint: string): Promise<ActionState> {
  const viewer = await requireViewer();
  const removed = await removePushSubscription(viewer.user.id, String(endpoint ?? ""));
  if (removed) {
    await writeAudit(viewer, {
      module: "AUTH", action: "DELETE", entityType: "PushSubscription",
      summary: `Turned off notifications on a device (${deviceLabel((await headers()).get("user-agent"))})`,
    });
  }
  return { ok: true, message: "Notifications are off for this device." };
}

/**
 * Asked by the app when it opens on a device that already has a browser
 * subscription: is it this person's? If not, the browser drops it.
 */
export async function checkPushDeviceAction(endpoint: string): Promise<{ mine: boolean }> {
  const viewer = await requireViewer();
  if (!pushPublicKey()) return { mine: false };
  return { mine: await claimPushDevice(viewer.user.id, String(endpoint ?? "")) };
}

/** "Send a test": one message to each of my own devices. */
export async function testPushAction(): Promise<ActionState> {
  const viewer = await requireViewer();
  if (!pushPublicKey()) return OFF;
  if (throttled(`push-test:${viewer.user.id}`, 5, 10 * 60_000)) return { ok: false, message: "That's enough tests for now. Try again in a few minutes." };
  const res = await sendTestPush(viewer.user.id, {
    title: "BOSS-HR notifications are working",
    body: "This is how approvals, leave updates and announcements will reach you here.",
    link: "/me/preferences",
  });
  if (!res.devices) return { ok: false, message: "Notifications are not turned on for any of your devices." };
  if (!res.sent) return { ok: false, message: "The notification service did not accept the test. Turn notifications off and on again on this device." };
  return { ok: true, message: res.devices === 1 ? "Sent. It should arrive in a moment." : `Sent to ${res.sent} of your ${res.devices} devices.` };
}
