/**
 * Clock-in without signal: what is kept on the phone, and under which names.
 *
 * Two things live in the browser's storage. The queue holds punches tapped
 * while offline until they can be sent. The profile is what the offline
 * page (public/offline.html, shown by the service worker when the app is
 * opened with no connection) needs to know without asking the server: who
 * was last signed in on this phone and what their attendance policy asks
 * for. public/offline.js reads and writes the same two keys; a smoke check
 * keeps the names in step.
 */

export const OFFLINE_QUEUE_KEY = "boss:offline-punches";
export const OFFLINE_QUEUE_EVENT = "boss:offline-punches-changed";
export const OFFLINE_QUEUE_MAX = 20;
export const OFFLINE_PROFILE_KEY = "boss:offline-profile";

export interface OfflineProfile {
  /** Whose punches this phone records while offline. */
  userId: string;
  name: string;
  /** False when they have no employee record or their policy turns phone clock-in off. */
  allowed: boolean;
  requireLocation: boolean;
  requireSelfie: boolean;
  requireComment: boolean;
  savedAt: number;
}
