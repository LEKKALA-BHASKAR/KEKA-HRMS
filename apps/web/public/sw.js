/*
 * BOSS-HR service worker. Two jobs, and nothing else:
 *
 * 1. Opening the app with no signal. When a page of the signed-in HR app is
 *    requested and the network cannot be reached, the phone gets the small
 *    offline page instead of the browser's error, where a punch can still be
 *    recorded (it is kept on the phone and sent later). With a connection
 *    every request goes to the server exactly as before: no page, data or
 *    script of the app is ever stored or served from here.
 *
 * 2. Push notifications: showing one when it arrives, and opening the app at
 *    the right place when it is tapped.
 *
 * The browser fetches this file afresh to look for changes, so editing it is
 * all a new version needs.
 */

const CACHE = "boss-offline-v1";
const OFFLINE_PAGE = "/offline.html";
// Everything the offline page needs, so it works with no network at all.
const OFFLINE_FILES = [OFFLINE_PAGE, "/offline.js", "/pwa/icon-192.png"];

// Parts of the site that are not the signed-in HR app: the visitor desk and
// its kiosk and passes, the attendance kiosk, the public careers and
// candidate pages, the platform panel, sign-in, APIs and files. The worker
// leaves every request for them alone.
const HANDS_OFF = [
  "/visitors", "/visitor-kiosk", "/visit", "/kiosk",
  "/careers", "/offer", "/schedule", "/embed", "/platform",
  "/signin", "/auth", "/account", "/api", "/files", "/_next",
];

const under = (path, prefix) => path === prefix || path.startsWith(prefix + "/");

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE)
      // "reload" skips the browser's own cache, so a new worker always stores the current files.
      .then((cache) => cache.addAll(OFFLINE_FILES.map((url) => new Request(url, { cache: "reload" }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((names) => Promise.all(names.filter((n) => n.startsWith("boss-offline-") && n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // The offline page's own files: the network's copy when there is one, the stored copy when there is not.
  if (OFFLINE_FILES.includes(url.pathname)) {
    event.respondWith(fetch(request).catch(() => caches.match(url.pathname, { ignoreSearch: true })));
    return;
  }

  if (request.mode !== "navigate") return;
  if (HANDS_OFF.some((prefix) => under(url.pathname, prefix))) return;
  event.respondWith(
    fetch(request).catch(async () => (await caches.match(OFFLINE_PAGE)) || Response.error()),
  );
});

// ---------------------------------------------------------------------------
//  Push notifications
// ---------------------------------------------------------------------------

/** Only ever a path inside this site. */
function inAppLink(link) {
  return typeof link === "string" && /^\/(?!\/)/.test(link) ? link : "/inbox/notifications";
}

self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch (e) { data = {}; }
  const title = typeof data.title === "string" && data.title ? data.title : "BOSS-HR";
  event.waitUntil(
    self.registration.showNotification(title, {
      body: typeof data.body === "string" ? data.body : "",
      icon: "/pwa/icon-192.png",
      badge: "/pwa/badge-96.png",
      // One notification per item: a resend replaces rather than stacks.
      tag: typeof data.id === "string" ? data.id : undefined,
      data: { link: inAppLink(data.link) },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(inAppLink(event.notification.data && event.notification.data.link), self.location.origin).href;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    // Already open at that page: bring it forward. Otherwise open it, without
    // steering a tab someone may be half-way through a form in.
    const open = windows.find((w) => w.url === target);
    if (open && "focus" in open) { await open.focus(); return; }
    await self.clients.openWindow(target);
  })());
});
