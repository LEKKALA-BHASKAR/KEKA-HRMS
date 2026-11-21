# BOSS HRMS mobile (Flutter)

The employee and manager app for BOSS HRMS, in the Cyber-Luxe Obsidian design
(`mobile_ui_document/`). It talks to the same server as the web app through
`/api/mobile/v1` (`apps/web/src/app/api/mobile/v1`).

| Tab | What it does |
|---|---|
| Home | Today's work session with check in / break / check out, quick actions, leave balance, punctuality, what is waiting on you, last payout, announcements, next holiday |
| Shift | Geo-fence status, hold-to-punch dial, shift, month calendar, today's punches, days that need a fix, regularization / WFH / on-duty requests |
| AI BOSS | Ask BOSS: answers from your own records, with links into the app |
| Inbox | Approve or reject leave and attendance requests, one at a time or in bulk |
| Portal | Profile, shortcuts (leave, payslips, holidays, notifications), app lock, sign out |

## Run it

Flutter 3.38.7 (pinned in `.fvmrc`).

```bash
cd apps/mobile
flutter pub get
flutter run --dart-define=BOSS_DEMO=true            # sample data, no server
flutter run --dart-define=BOSS_API_URL=https://hr.example.com
```

Without `BOSS_API_URL` the sign-in screen asks for the server address. A bare
`localhost` / `10.x` / `192.168.x` address is taken as `http://` (a dev server
on port 3100); anything else as `https://`. Debug Android builds allow plain
http for that; release builds do not.

Tests render every tab from the demo data and drive the main flows; each run
writes screenshots to `build/screenshots/`:

```bash
flutter analyze && flutter test
```

## What the app asks of the phone

| Permission | When | Why |
|---|---|---|
| Internet | always | the BOSS HRMS server |
| Location (while in use) | only at a punch, only if the attendance policy is geo-fenced | the server checks the punch is inside the workplace fence |
| Camera | only at a punch, only if the policy requires a selfie | the selfie is stored with the punch for reviewers |
| Face ID / fingerprint | only if the person turns on App lock or punch confirmation | unlock and confirm on this phone |

No background location, contacts, photos, microphone or notifications. The
sign-in token sits in the iOS Keychain / Android Keystore
(`flutter_secure_storage`); the password is never stored; Android backup is
off so the token is not copied to the cloud.

## How it signs in

The phone uses the web session itself. `POST /auth/sign-in` runs the same
checks as the web form (`apps/web/src/lib/sign-in-flow.ts`: rate limit, IP
allowlist, lockout, SSO-only companies, authenticator app or emailed code) and
returns the signed session token instead of setting a cookie. The app sends it
back as the `keka_session` cookie, so expiry, "Sign out everywhere", password
changes and disabled logins apply to the phone exactly as to a browser. Every
mobile call must carry `X-Boss-Client: boss-mobile/<version>`; a web page on
another site cannot add that header without a CORS preflight the API never
approves.

## The API

All under `/api/mobile/v1`. Writes go through the web's own server actions, so
validation, permissions, audit and notifications are the same.

| Method | Path | Uses |
|---|---|---|
| POST | `/auth/sign-in`, `/auth/verify`, `/auth/sign-out` | `lib/sign-in-flow`, `lib/totp-signin` |
| GET | `/me`, `/home` | home data helpers |
| GET | `/attendance/today`, `/attendance/month?year&month` | `resolveTimePolicy`, `loadDays` |
| POST | `/attendance/punch` (multipart), `/attendance/offline-punch`, `/attendance/requests` | `clockAction`, `syncOfflinePunchAction`, `raiseAttendanceRequestAction` |
| GET / POST | `/leave`, `/leave/requests` (preview / apply), `/leave/requests/:id/cancel` | `applyLeaveAction`, `cancelLeaveAction` |
| GET / POST | `/inbox`, `/inbox/decide` | `listApprovals`, `decideTimeRequest` |
| POST | `/assistant/ask` | `askBossAction` |
| GET | `/pay/payslips`, `/pay/payslips/:id` | released payslips only; honours "hide my pay" |
| GET | `/holidays?year` | `holidayYear` |
| POST | `/announcements/:id/acknowledge` | `acknowledgeAnnouncement` |
| GET / POST | `/notifications`, `/notifications/read` | |

The Inbox covers leave and attendance requests (leave, comp off, encashment,
WFH / on duty, regularization, remote clock-in, overtime, shift). Other
approvals (documents, exits, payroll) stay on the web.

## Logo and app icon

Everything comes from one file, `assets/brand/logo_master.png` (1024×1024).
To change the logo, replace that file and run:

```bash
dart run tool/make_brand_assets.dart   # crops off the white corners, writes app_icon.png, logo.png and the launch-screen images
dart run flutter_launcher_icons        # every Android and iOS icon size
```

The logo appears as the launcher icon (Android adaptive + legacy, iOS), on the
dark launch screen (Android, iOS), on the in-app splash and sign-in screen,
and in the header of every tab (`BrandMark` in `lib/core/widgets/chrome.dart`).

## Code map

```
lib/
  core/theme, core/widgets   design system: colours, type, glass cards, dial, dock
  data/models.dart           the wire contract
  data/api/                  HTTP client and the API-backed repository (+ offline punch queue)
  data/demo/                 sample data behind the same interface
  services/                  location, biometrics, selfie
  state/providers.dart       Riverpod: session, data, settings
  features/<tab>/            one folder per tab and its sheets
```
