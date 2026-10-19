# Release notes — 18 Oct 2026: "Better than KEKA", pass 1

Covers the BOSS HR web app (`apps/web`), services, database and tests. Nothing in this pass is committed;
review with `git diff`.

## What changed

### 1. A frame that is clearly BOSS HR, and easier
- **Sidebar instead of KEKA's icon rail and long tab rows.** Sections sit in three zones: *You*, *Company*
  and *Workspaces*. Each opens in place into its pages, grouped under short headings. Payroll's 22 tabs
  now sit under Run / Pay / Tax & statutory / Setup. The sidebar collapses to icons, with fly-out pages,
  and remembers your choice.
- **Top bar:** breadcrumbs (Section / Group / Page), search, **Ask BOSS**, **+ New** (things you can
  start, filtered by role), notifications and the account menu.
- **Phone:** a bottom bar with Home, Inbox, a centre clock-in button, Me and Menu; the sidebar becomes
  a drawer.
- **Search finds pages too** ("Go to Payroll › Tax proofs"). Press `/` or ⌘K.
- **Ask BOSS:** ⌘J, or the button in the top bar.
- **In-app notices** replace the browser's `alert()` pop-ups.
- Sentence-case labels throughout.

### 2. Home is your day, not a widget board
- Greeting and a one-line summary ("5 approvals waiting on you · 4 requests in progress · Dussehra in
  2 days"), with clock-in beside it.
- **Needs you:** the newest items across every Inbox category. Time requests can be **approved in one
  click**; rejecting still asks for a reason in the Inbox.
- **Your requests**, with where each one stands.
- **Leave balance**, **Coming up** (your approved leave and holidays), **Company** (announcements and
  celebrations). Pay is deliberately *not* on Home: it is confidential and stays in My Finances (changed
  19 Oct at the founder's request).
- Managers see **Your team today**; HR sees **Across the organisation**.
- The company wall moved to **Engage › Wall** (`/wall`). Old `/?compose=…` and `/?holidays=…` links
  redirect there.

### 3. BOSS VMS — visitor management, built into HR (new module)
- **Invite a visitor** (Me › Visitors or + New). The visitor is emailed a pass with a code and QR.
- **Front desk** (`/visitors`):
  - one box to check a pass in or out;
  - walk-ins waiting for their host;
  - who is expected, on site (overstays flagged) and has left;
  - device alerts.
- **Lobby kiosk** (`/visitor-kiosk/<token>`). Visitors:
  - scan their QR (camera) or type the code;
  - register as a walk-in and wait while the host approves from a notification;
  - check out.
- **Visitor's own pass page** (`/visit/<token>`): QR, when and where, and accepting the visitor agreement
  before arriving.
- **Watchlist:** block or alert, matched on mobile, email or name (told apart by the ID's last four),
  at invitation and at check-in.
- **Devices & events:** register cameras, NVRs and door controllers, then post events to
  `/api/v1/vms/events` (API key scope `vms:events`).
  - ENTRY/EXIT with a pass checks the visitor in or out.
  - A recognised employee's face can record an attendance punch.
  - Watchlist matches, tailgating, loitering and forced doors alert the front desk.
  - Resends are ignored.
- **Emergency roll-call** (`/visitors/roll-call`): visitors on site plus employees whose last punch today
  is an office clock-in, per site, printable.
- **Visitor log** with filters and a CSV export (formula-safe, audited). **Retention:** closed visits are
  deleted after N days (DPDP).
- **Permissions:**
  - everyone may invite their own guests;
  - the new **Front Desk & Security** role runs the desk;
  - HR Manager has full access;
  - Visitors is a module the platform admin can switch off.

### 4. Ask BOSS — an assistant that is live today
- Plain English or Hinglish ("chutti kitni bachi hai", "salary kab aayegi"). Answers from your own
  records: leave balance and rules, holidays, payday (pay *amounts* are never shown in the chat — it links
  to My Finances), attendance this month, shift and grace,
  manager, HR contacts, your requests, approvals waiting, visitors, who is out, headcount (HR only),
  probation, notice; and help articles and policies.
- Every answer links to the place to act.
- **Works without any AI key.** With `ANTHROPIC_API_KEY` set, it only rewords the facts. An answer that
  contains a number the facts don't have is thrown away.
- Respects permissions: an employee asking for headcount is told it is for HR.

### 5. Security
- **Authenticator-app 2FA** (Me › Sign-in & security):
  - TOTP to RFC 6238;
  - the secret is encrypted at rest (AES-256-GCM);
  - a code can't be reused;
  - 10 single-use recovery codes;
  - it satisfies the company's 2FA policy;
  - changes are audited.
- **Recent sign-ins** list for each user.
- **Built-in roles stay in step with the code:** the `roles-sync` job (nightly and after deploys) adds
  new built-in roles and permissions to existing companies. Its first run granted 39 missing permissions.

### 6. Clock-in without signal
- On the phone clock-in page, a punch tapped while offline is kept on the phone, with the moment it was
  tapped and the location then. It is sent automatically when the connection returns, or with
  "Send now".
- The server checks it as of the moment it was recorded: policy, geo-fence at that location, duplicates.
  - Sent within **15 minutes**, it counts at once.
  - Sent later, it waits for the manager (`OFFLINE_PUNCH` in the Inbox), because a phone's clock alone
    is not proof.
  - Refused: future times, punches more than a day old (raise a correction instead), and selfie punches
    without signal.

### 7. Fixes
- **Engage › Wall** was a 404 → it is now a real page.
- **8 of 11 Projects links** were 404s (`/projects/dashboard`, `/list`, `/clients`…) → they now point
  to real pages, and the sidebar highlights the right tab for `?tab=` pages.
- **Six Time tabs** redirected elsewhere and lit up the wrong tab → they link straight to their
  destinations.
- **Inbox badge** counted 9 of 24 approval types → it now counts exactly what Take Action lists.
- A **holiday tile** showed the previous day (timezone) → fixed.
- **2FA:** the "return to the page you were going to" target was lost after the second step → kept.
- **`smoke-time-ui`** hard-coded 12 Oct 2026 as "the future" and failed from that date → it now uses
  relative dates and passes. It also left corrected punches behind after each run → it now removes them.

## Test results (18 Oct 2026, 23:00–00:30 IST)

| Gate | Result |
|---|---|
| `tsc` (web, services, rbac) | Clean |
| Unit tests (`npm test`) | **1,146 pass, 0 fail**, including new: 18 visitor, 39 assistant, 10 TOTP (RFC vectors) |
| New end-to-end suites | `smoke-vms` **64/64**, `smoke-assistant` **17/17**, `smoke-totp` **15/15**, `smoke-offline-punch` **9/9** (plus a real-browser offline → online test) |
| Full smoke suite on the working DB | 78/84 at first run. All 6 failures explained: 3 need seed rows this DB lacks, 1 broke when a user approved a demo claim live, 1 was a test-only midnight bug (fixed), 1 was the known date bug (fixed) |
| Same suites on a **fresh, freshly seeded DB** | probation, engage-learn, core2-coverage, expenses, vms, assistant, totp **all pass**; time-ui passes after its fix |
| Production build (`next build`) | **Success**: 393 pages, types valid |
| Navigation integrity | 202 links (admin) + 79 (employee) from the sidebar, search and New menu: **0 broken** |
| Visual review | Home, payroll, visitors (desk, kiosk, pass, roll-call), Ask BOSS, security, at 1440 px; Home, payroll and pass at 390 px |

## Known gaps (honest)

- **Offline start-up:** the phone page can't yet *open* without signal (no service worker); punches tapped while it is open are queued.
- **No SAML SSO or SCIM.** OIDC SSO exists.
- **Face recognition is not built in.** It runs on the customer's camera or NVR and reaches us as events.
  This is deliberate: no biometric templates are stored in BOSS HR.
- **Visitor photos** are not captured at the kiosk yet.
- **Inner pages** still use the older in-page tab style in places; the frame, Home, Visitors and Security
  use the new design.
- The demo DB (`keka_dev`) lacks some newer seed rows; a reseed fixes 3 suites but resets your sessions
  and live test data.

## Next actions (in order)

1. A service worker so `/me/clock` opens without signal.
2. Let admins require the authenticator app; then SAML SSO and SCIM provisioning.
3. A parallel-run reconciliation pack for payroll go-live.
4. Bring the new design into module inner pages (tabs, tables, filters); visitor photos at the kiosk.
5. Re-capture `BOSS-HR-SNAPSHOTS` in the new design.


---

## Update — 19 Oct 2026: simpler navigation, your own colours, faster pages

The feedback after pass 1: the sidebar didn't feel structured (UI/UX 30/100), pages felt slow to switch,
and people should choose their own colours.

### Navigation: simple and familiar, not a copy
- **Left rail of modules** (icon and short label): *You* (Home, Me, Inbox, My Team, Finances),
  *Company* (People, Engage, Learn) and *Workspaces* (Hiring, Perform, Projects, Time, Visitors, Payroll),
  with Settings at the foot. All 14 fit at 900 px; shorter screens show icons only.
- **The module's pages as tabs** across the top. Whatever doesn't fit goes under **More**, grouped
  (e.g. Payroll › More › *Tax & statutory*, *Setup*). The open page is always visible. This replaces
  the long nested sidebar.
- The top bar shows the module and company, search, Ask BOSS, + New, **Colours**, notifications and the
  account menu.
- **Phone:** a drawer listing the modules (the current one expanded) and the bottom bar.

### Colours: everyone picks their own
- The palette button in the top bar offers 10 themes (Espresso, Ocean, Forest, Plum, Teal, Crimson,
  Sunrise, Slate, Graphite, Ivory with a light rail) and **any colour of your own**.
- It applies instantly and is saved to the account, so it follows the person to every device.
- From one colour the app builds the whole palette: rail, buttons, tabs, links and warm, cool or
  neutral backgrounds to match.
- Every text-on-colour pair is checked to stay readable (WCAG 4.5:1), even for pure yellow or white
  (21 unit tests).
- Only presets or `#rrggbb` are stored, so nothing can inject CSS (end-to-end test).

### Speed
| Measure (Chrome, admin user) | Before | After |
|---|---|---|
| Server time per page | ~0.30 s | **0.13–0.18 s**: the ~40 badge counts now load after the page (`/api/me/nav-counts`) |
| Click to page, dev server (`npm run dev`) | — | ~0.33 s (first visit to a page 0.4–1.3 s, while dev compiles it) |
| Click to page, production build | — | **~0.04–0.08 s** |
| Click feedback | none until the page arrived | the clicked tab or module highlights at once |

**Most of the slowness felt is the development server**, which compiles each page on first visit and
never prefetches. `npm run fast` builds and runs production mode locally on port 3101. Pages are also
prefetched on hover (kept for 30 s).

### Checks
- `tsc` clean;
- **1,167 unit tests pass**;
- `smoke-nav-theme` 14/14;
- `smoke-platform`, `smoke-workforce`, `smoke-vms` and `smoke-assistant` pass;
- production build succeeds;
- screenshots reviewed: desktop in Espresso, Ocean, Plum and Ivory; phone with the drawer.
