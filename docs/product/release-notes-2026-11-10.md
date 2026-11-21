# Release notes — 10 Nov 2026: the installed app opens offline and gets notifications

*Scope: the HRMS only. The visitor desk (BOSS VMS) is unchanged: none of its code was touched, the
service worker ignores its pages, and its notifications are not pushed.*

The two things `competitive-matrix.md` listed as missing from our phone experience, without a native
app: the web app added to a phone's home screen now **opens with no signal**, and it **receives push
notifications**.

## What changed

### 1. Opening the app with no signal
- A small service worker (`apps/web/public/sw.js`) is installed the first time someone uses the
  signed-in app on a device. From then on, asking for any page of the HR app with no connection shows
  an **offline page** instead of the browser's error.
- The offline page shows the time, who it is clocking for, and **Clock in / Clock out**. A punch is
  kept on the phone with the moment it was tapped (and the location, when the attendance policy needs
  one) and sent the next time the app is open with a connection, on whichever page that is. Before,
  it was only sent from the clock page.
- The page reloads into the app by itself when the connection comes back.
- It knows who it is for because the app leaves a small note on the phone: the person's name and what
  their attendance policy asks for. Logging out removes it. Each saved punch carries who recorded it
  and the server refuses to take it under anyone else's sign-in.
- A policy that needs a selfie still needs a connection; the page says so instead of offering buttons.
- **Nothing of the app is stored on the phone**: no pages, no data, no scripts, only the offline page
  and its icon. With a connection every request goes to the server exactly as before, so nothing can
  go stale and a shared phone keeps nothing of the last person's records.

### 2. Push notifications to phones and browsers
- **Me › Preferences › Notifications on this device**: one button, per device. The card explains
  itself in each state, including an iPhone that has not added the app to its home screen yet, and has
  **Send a test**. The Notifications inbox links to it ("Notify this device").
- From then on, whatever reaches the person in the app also arrives on that device with the app
  closed: approvals to make, leave and attendance decisions, payslips, announcements, praise.
  Tapping it opens the page the notification points to. Categories the person muted stay muted.
- **Timing.** Something a person just did in the app is pushed within a second or two. Something a
  scheduled job raises is pushed during the day; between 21:00 and 07:00 IST it waits for 07:00.
- **No third party in between.** Messages are encrypted to the device (RFC 8291) and signed by this
  server (VAPID, RFC 8292) with Node's own cryptography: no push vendor, no new dependency. The server
  posts only to the browsers' own push services (Google, Mozilla, Microsoft, Apple) and refuses any
  other address a browser might claim.
- **Whose device.** A device belongs to one person at a time. Logging out forgets it. Someone else
  signing in on it drops the previous person's subscription. Revoking a person's sessions (sign out
  everywhere, a password reset, a disabled login, an exit) stops notifications to all their devices.
- **Off until switched on** on the server: `npm run push:keys >> .env`. The server installer does it
  by itself. See `docs/OPERATIONS.md`.

### 3. A fix found on the way: Approve in the Inbox
Opening the Inbox directly (a refresh, a bookmark, or now a tapped notification) and pressing
**Approve** answered "Give a reason when rejecting" and approved nothing; it only worked after moving
around inside the app first. The two buttons carried their meaning in a way React replaces on a
freshly loaded page. They now carry it in a hidden field. This mattered more once notifications
started landing managers on exactly that page.

### 4. The home-screen icon
The app on the home screen is now named **BOSS-HR** (it was "Clock in"), since it now carries every
notification and not just clock-in; it still opens on the clock-in page. Phones want PNG icons, and
the app had only an SVG. The manifest now has 192 and 512 px icons and a
maskable one, drawn from the same logo, which are also what a notification shows.

## Test results (10 Nov 2026)

| Gate | Result |
|---|---|
| `tsc` (all packages and the web app) | Clean |
| Unit tests (`npm test`) | **1,184 pass, 0 fail**, including 17 new: the RFC 8291 test vector byte for byte, VAPID signature, the push-service allow-list, message size, quiet hours |
| Independent check of the encryption | The reference `http_ece` library decrypts our output and `jws` verifies our token (run outside the repository) |
| New end-to-end suite | `smoke-push` **48/48**, rerunnable: what is refused, what is pushed and when, delivery exactly once under three simultaneous sweeps, a device cannot read another's message, revoked sessions, a second person on the same device, offline punches |
| Real browser (Chrome, phone-sized), dev and production builds | Worker installs; offline page shown for HR pages and **not** for visitor, kiosk, careers or sign-in pages; a punch saved offline is sent on reconnect and appears on the day's record; turning notifications on subscribes with Google's push service; "Send a test" arrives and is shown |
| The real thing, end to end | A manager approved leave in one browser; the employee's phone browser showed "Your request for Casual Leave … was approved" **about 2.6 s later**, through Google's push service |
| Database | The migration applies to a fresh database with the 60 before it; no drift between migrations and schema |
| Production build (`next build`) | Success, types valid |
| Full smoke suite (all 88, fresh seeded DB) | **85 of 88 suites clean; 5,578 checks pass, 6 fail.** The 6 are in `smoke-probation` (4), `smoke-vms` (1, roll-call) and `smoke-ops-depth` (1, comp-off balance), and **fail identically on the code before this change**: date-dependent checks, not caused by this work |

## Known gaps (honest)

- **Offline is clock-in only.** Nothing else in the app works without a connection.
- **A saved punch waits for the app to be opened.** The phone does not send it in the background.
- **iPhone:** notifications only reach the app added to the home screen (iOS 16.4 or later). That is
  Apple's rule; the card explains it. Not tested on a physical iPhone or Android phone yet: the
  browser tests ran in desktop Chrome at phone size.
- **Lock screen.** A notification's title and text show on the lock screen, as with any app.
- **Scheduled-job notifications at night are held to 07:00 IST** for everyone. There is no per-person
  quiet time, and night-shift staff are treated the same.
- Still not in the app stores, and still English only. Both need the native shell on the roadmap.

## Next actions

1. Generate the push keys on the live server (or re-run the installer) and try it on two real phones,
   one Android and one iPhone.
2. The store app (Capacitor shell): native GPS with mock-location detection, biometric sign-in, camera.
