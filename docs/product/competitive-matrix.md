# BOSS HR vs KEKA — capability comparison

*18 Oct 2026. KEKA column from public sources only (see `docs/research/keka-competitive-research.md`, R§).
BOSS HR column from this repository; "tested" means an automated check exists.*

**Key:** ✅ yes · ◐ partial or claimed · ❌ no · — not applicable

| Area | Capability | KEKA | BOSS HR | Evidence / test |
|---|---|---|---|---|
| **Visitors** | Visitor invitations with an emailed QR pass | ❌ (R§F) | ✅ tested | `smoke-vms`: invite, email, pass |
| | Front desk check-in and out, badges, overstay flags | ❌ | ✅ tested | `/visitors` |
| | Lobby self-service kiosk (QR scan, walk-in, check-out) | ❌ (attendance kiosk only) | ✅ tested | `/visitor-kiosk/[token]` |
| | Walk-in approval by the host (notification and email) | ❌ | ✅ tested | `decideWalkIn` |
| | Watchlist: block or alert at invitation and check-in | ❌ | ✅ tested | `smoke-vms` watchlist section |
| | Visitor agreement (NDA) and ID capture (last 4 only) | ❌ | ✅ tested | settings and pass page |
| | Camera and door events → check-in/out, alerts | ❌ | ✅ tested | `/api/v1/vms/events` |
| | Emergency roll-call: visitors and employees on site | ❌ | ✅ tested | `rollCall()` |
| | Visitor log with safe CSV export and retention purge | ❌ | ✅ tested | formula-injection test, purge test |
| **Attendance** | Web and mobile clock-in, geofencing | ✅ (Strength tier) | ✅ tested | `smoke-geofence` |
| | Face recognition at a shared device | ✅ Keka Kiosk tablet | ◐ via the customer's camera or NVR, through the events API | `FACE_MATCH` → punch, tested |
| | Biometric device integration | ◐ Windows host and AnyDesk (R§D6) | ✅ REST push API, no on-site host | `/api/v1/attendance/punches` |
| | Every geofence attempt audited, exceptions for approval | ◐ | ✅ tested | `smoke-geofence` |
| | Offline punching (field staff) | ◐ kiosk only | ✅ phone keeps the punch and sends it when back online; late arrivals go to the manager | `smoke-offline-punch`, browser test |
| **Payroll** | Indian statutory (PF, ESI, PT, LWF, TDS, 24Q) | ✅ | ✅ | payroll smoke suites |
| | Variance review before finalising | ◐ AI "coming soon" (R§A12) | ✅ | `/payroll/variance`, `/payroll/controls` |
| | Payment of Bonus Act, minimum-wage checks | ❌ not documented (R§A2) | ✅ | `/payroll/compliance` |
| | Pay "why did it change" explanation | ❌ | ✅ | `services/explain.ts` |
| **Experience** | Navigation | Icon rail + rows of up to 20+ tabs | Grouped sidebar, breadcrumbs, search for any page | `lib/nav.ts`, `components/shell.tsx` |
| | Act from Home | Widgets | One-click approve, your requests, balances, pay, coming up | `app/(app)/page.tsx` |
| | Phone experience | Native apps (4.7★) | Responsive web with a bottom bar and centre clock-in; add-to-home-screen web app that opens without signal and receives push notifications | 390 px screenshots, `smoke-push`, browser test |
| | Search | People and actions | People, actions and every page ("Go to"), `/` or ⌘K | `search-palette.tsx` |
| **AI** | Assistant | Keka Copilot (waitlist, R§A12) | Ask BOSS: live, works without a key, Hinglish, numbers checked | `smoke-assistant` |
| | AI writing help (goals, job descriptions, helpdesk replies) | ✅ | ✅ when a key is configured | `lib/ai.ts` |
| **Governance** | Audit log coverage | 4 modules (R§A13) | Every module, including visitors and exports | `writeAudit` |
| | Webhooks | Unsigned (R§A13) | Signed (`X-Keka-Signature`) | `smoke-webhooks` |
| | Workflow builder (any approval chain) | Growth tier | ✅ `/admin/workflows` | `smoke-governance` |
| | Report builder | Growth tier | ✅ `/reports` | `smoke-report-builder` |
| | 2FA | SMS or email OTP | Email OTP **and authenticator app** (TOTP, encrypted secret, replay protection, single-use recovery codes) | `smoke-totp`, RFC 6238 vectors |
| | SAML SSO and SCIM | ❌ (OIDC only) | ❌ next | roadmap |
| | Built-in roles kept in step with the product | — | ✅ `roles-sync` job | `smoke-vms` final check |
| **Commercial** | Published prices | ❌ (R§C) | ✅ proposed | `strategy.md` §4 |
| | Small-team cost (25 people) | about ₹9,999 a month | ₹2,499 a month proposed | `strategy.md` §4 |

## Where KEKA is still ahead (be honest in sales)

- **Native mobile apps** (4.7★, 15 languages, in the app stores). Ours is a responsive web app added to
  the home screen. It opens without signal to record a punch and receives push notifications, but it is not
  in the stores, is English only, and on iPhone gets notifications only once added to the home screen.
- **Ecosystem:** a marketplace of 100+ integrations (claimed), Slack commands, an MCP server.
- **Scale proof:** a large installed base and published case studies.
- **US and GCC payroll.**

## Added 31 Oct 2026: features from Gusto, Bullhorn and ADP

Full details: `release-notes-2026-10-31.md`.

| Area | Capability | Origin | KEKA | BOSS HR | Evidence / test |
|---|---|---|---|---|---|
| **Staffing** | Job orders, client submissions, placements with pay/bill rates and margin | Bullhorn | ❌ | ✅ tested | `smoke-staffing` |
| | Client approves timesheets from an email link (no login) | Bullhorn | ❌ | ✅ tested | `/timesheet-approval/[token]` |
| | Credential checks block placement approval; expiry tracking | Bullhorn | ❌ | ✅ tested | `checkCredentials` |
| | Dated rate-change requests; re-prices open weeks only | Bullhorn | ❌ | ✅ tested | `decideChange` |
| | Client invoices from approved time, overtime on its own line, no double billing | Bullhorn | ❌ | ✅ tested | `createInvoice` |
| | Redeployment alerts with the best-fitting open job orders | Bullhorn | ❌ | ✅ tested | `runStaffingDaily` |
| | Candidate-to-job match score with reasons | Bullhorn | ◐ hiring score only | ✅ tested | `matchScore` |
| **Pay** | Earned wage access, recovered in the month's payroll | Gusto, ADP | ❌ | ✅ tested | `smoke-pay-plus` |
| | Pay splits and savings goals | Gusto | ❌ | ✅ tested | bank file split test |
| | Automatic re-send of failed salary after a bank change | Gusto | ❌ | ✅ tested | `rerouteFailedPayments` |
| | Wage garnishments within CPC s.60 limits | ADP | ❌ | ✅ tested | payslip shows the deductions |
| | Payroll giving with employer match and 80G statement | Gusto | ❌ | ✅ tested | `givingStatement` |
| | "Safe to pay" cash check | Gusto | ❌ | ✅ tested | `cashCheck` |
| | Payroll on autopilot with notice and cancel | Gusto | ❌ | ✅ tested (full cycle) | `runAutopilot` |
| | Market pay benchmarks (uploaded survey) | ADP | ❌ | ✅ tested | `/payroll/benchmarks` |
| **Self-service** | Employment and income verification with PIN and consent | ADP | ❌ | ✅ tested | `/verify-employment/[token]` |
| | Proactive action cards on Home | ADP | ❌ | ✅ tested | `smoke-action-cards` |
| **Partners** | Accountant portal across client companies, scoped and audited | Gusto Pro | ❌ | ✅ tested | `smoke-partners` |
| **Staffing (2nd batch)** | NPS from temps and clients after assignments | Bullhorn | ❌ | ✅ tested | `smoke-staffing-plus` |
| | CV parsing into a checked candidate record, duplicate flag | Bullhorn | ◐ resume upload | ✅ tested | `parseCv` |
| | Client relationship health score with reasons | Bullhorn Pulse | ❌ | ✅ tested | `clientHealth` |
| | Two-way texting with STOP/START opt-out and inbound webhook | Bullhorn | ❌ | ✅ tested (provider not connected) | `/api/v1/sms/inbound` |
| **Compliance** | Labour-law thresholds by headcount and statutory calendar | ADP | ◐ filings only | ✅ tested | `smoke-compliance-hub` |
| **Assistant** | Ask BOSS carries out leave requests and approvals after confirmation | Gusto, ADP | ❌ | ✅ tested | `smoke-ask-actions` |
| **Pay & analytics** | Payslip comparison between months | ADP | ❌ | ✅ tested | `smoke-payslip-compare` |
| | Pay-equity budget plan into draft revisions | ADP | ❌ | ✅ tested | `smoke-pay-equity-plan` |
| | Turnover cost and retention what-if | ADP | ❌ | ✅ tested | `smoke-turnover-cost` |
| **Workforce management** | Demand forecast → headcount → auto-schedule within labour budget and labour law | ADP Workforce Manager | ◐ manual roster | ✅ tested | `smoke-labour-planner` |
