# Operations runbook

## Requirements
- Node 20+, PostgreSQL 14+, `pg_dump`/`pg_restore` on the host that runs backups.
- One writable directory for stored files (`STORAGE_DIR`, default `.storage/`). With more
  than one app instance, point every instance at the same shared volume.

## Configuration
| Variable | Required | Notes |
|---|---|---|
| `DATABASE_URL` | yes | PostgreSQL URL. Prisma's `?schema=` suffix is fine; the backup scripts strip it. |
| `AUTH_SECRET` | yes | ≥ 32 random characters: `openssl rand -base64 48`. Changing it signs everyone out. |
| `APP_URL` (or `AUTH_URL`) | for email links | Public base URL used in password-reset links. |
| `STORAGE_DIR`, `MAIL_DIR` | no | Defaults `.storage/` and `.mail/` at the repository root. |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | for push notifications | This server's key pair for notifications to phones and browsers: `npm run push:keys >> .env`. Unset means the feature is off. See *Push notifications* below. |
| `VAPID_SUBJECT` | no | A `mailto:` or `https://` contact for the push services. Defaults to `APP_URL` when that is https. |

The server validates these at start-up (`src/instrumentation.ts`) and refuses to start in
production if any is missing or `AUTH_SECRET` looks like a placeholder.

## Deploying
```bash
npm ci
npx prisma migrate deploy --schema packages/db/prisma/schema   # before the new code starts
npm run build --workspace apps/web
npm run start --workspace apps/web                             # behind TLS
```
Migrations are forward-only and must run before the new build serves traffic. **Restart
every instance after a migration** — the generated database client is loaded once per
process.

`Dockerfile` and `docker-compose.yml` describe the same steps in containers. They were
written alongside this runbook but **have not been built in this environment** (no Docker
available); treat them as a starting point and build them in CI first.

## Scheduled jobs
All jobs are idempotent; a missed or repeated run is safe.
```cron
*/5 * * * *  cd /srv/keka && npm run jobs -- deliver-mail
30 1 * * *   cd /srv/keka && npm run jobs -- nightly        # attendance, journeys, overdue invoices, ledger check, mail; leave accrual on the 1st
```
Each run is recorded in `job_runs`. **Settings → Scheduled jobs** flags any job that has
failed or not run on time.

## Push notifications and the offline app
People turn notifications on per device under **Me → Preferences → Notifications on this
device**. From then on, whatever reaches them in the app also arrives on that phone or
browser, even with BOSS-HR closed. Visitor-desk notifications are not pushed.

- **Switching it on:** `npm run push:keys >> .env`, then restart. `install-server.sh` does
  this by itself on first install and keeps the keys in `/etc/keka/vapid_env`. Keep the pair:
  a new one makes every device subscribe again (each does so by itself the next time the app
  is opened on it).
- **Needs HTTPS** (browsers allow it on `localhost` too), and **outbound HTTPS from the
  server** to the browsers' push services: `fcm.googleapis.com`, `*.push.services.mozilla.com`,
  `*.notify.windows.com`, `*.push.apple.com`. The server sends to no other host, whatever a
  browser claims its address is.
- **iPhone and iPad** deliver notifications only to the app added to the home screen
  (Share → Add to Home Screen), iOS 16.4 or later. The Preferences card says so.
- **When they are sent:** a notification caused by someone acting in the app goes within a
  second or two. One raised by a scheduled job goes during the day; between 21:00 and 07:00
  IST it is held until 07:00, so the nightly run does not buzz phones at 1:30. Every job run
  ends by sending whatever is due, so the `deliver-mail` schedule above is all it needs;
  `npm run jobs -- deliver-push` does the same on demand.
- **Messages are end-to-end encrypted** to the browser; the push service cannot read them.
  A notification's title and text do appear on the phone's lock screen, as on any app.
- **Stopping them:** logging out or "Turn off on this device" forgets that device. Revoking a
  person's sessions (*Sign out everywhere*, a password reset, a disabled login, an exit) stops
  notifications to every device they had, on the next send.

The same installed app opens with no signal: the phone shows a small offline page where a
punch can still be recorded (`public/sw.js`, `public/offline.html`). The punch is kept on the
phone and sent the next time the app is open with a connection. Nothing of the app's pages or
data is stored on the device.

## Backups
```bash
npm run backup -- /var/backups/keka        # db.dump + storage.tgz + SHA256SUMS
npm run restore -- /var/backups/keka/keka-<timestamp>
```
- Run the backup daily; keep 30 daily and 12 monthly copies off the host.
- **Drill a restore monthly** into a scratch database without touching production:
  `RESTORE_DATABASE_URL=postgresql://…/keka_drill npm run restore -- <dir> --yes`
  then compare row counts. (This drill was run during development: every table matched.)

## Monitoring
- `GET /api/health` → `200 {"status":"ok"}` when the database answers; `503` otherwise.
  It is unauthenticated and reveals nothing else.
- Logs from jobs and start-up checks are single-line JSON.
- **Settings → Sign-in log** shows failed sign-ins and the noisiest addresses.

## Security operations
| Situation | Action |
|---|---|
| Someone is locked out | Settings → Security → *Unlock*. Locks also clear by themselves after the lockout window. |
| A laptop or phone is lost | Settings → Security → *Sign out everywhere* for that user. Their sessions die on the next request, and no more notifications are pushed to their devices. |
| Suspected credential leak | Settings → Security → *Reset everyone*: signs out all users and requires a new password. |
| `AUTH_SECRET` exposed | Replace it and restart. Every session becomes invalid immediately. |
| An employee leaves | Finalising their settlement disables their login automatically. |

## Known gaps before a public launch
- Email is written to `.eml` files; plug a provider into `apps/web/src/lib/mail.ts`.
- The Content-Security-Policy allows inline scripts because Next inlines its bootstrap;
  moving to per-request nonces would tighten it.
- Form 24Q is produced as the deductee CSV; the FVU file is still made with the RPU utility.

## The books
- Payroll months, salary payments, settlements, loans, advances, invoices and receipts post
  to the ledger on their own. **Accounting → Overview** lists any finalised month whose
  accrual or salary payment is missing, with a button to post it.
- Close a month under **Accounting → Periods** once its figures are agreed with the auditor.
  Nothing dated inside a closed month can post; a payroll rollback afterwards reverses its
  entries in the current month instead.
- The nightly `ledger-check` job fails, and Settings → Scheduled jobs shows it, if debits
  stop equalling credits or a stored balance drifts from its lines. Investigate before
  repairing: `rebuildAccountBalances(tenantId)` in `@keka/services` recomputes the stored
  balances from the lines, which are the record.
