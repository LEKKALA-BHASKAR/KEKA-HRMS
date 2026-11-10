# BOSS HR — product strategy

*Founder working document, 18 Oct 2026. Evidence for every claim about KEKA is in
[`docs/research/keka-competitive-research.md`](../research/keka-competitive-research.md) (cited below as R§).*

## 1. What we sell

**BOSS HR is the HRMS that also runs the front gate.**

Indian companies pay KEKA (or greytHR, Zoho, HROne) for HR and payroll. They also pay a separate
visitor-management vendor (Veris, Vizmo, VAMS, Matrix COSEC). Separately again, they run CCTV and
biometric devices that report to neither. BOSS HR puts all three in one product:

- **HR and payroll:** core HR, leave, attendance, Indian statutory payroll, hiring, performance and
  learning.
- **Visitors (BOSS VMS):** invitations with QR passes, a lobby kiosk, walk-ins approved by their host,
  a watchlist, and events from cameras and door controllers.
- **One identity and one audit trail** across both. The emergency roll-call counts the visitors on
  site and the employees clocked in at the office together. No single-purpose HRMS or VMS can do that
  (R§F: KEKA has no VMS; none of the five VMS vendors reviewed does payroll).

## 2. Who we sell to (ideal customer profiles)

| ICP | Profile | Why they switch to us | What they need on day one |
|---|---|---|---|
| **A. Multi-site Indian SME** (primary) | 50–1,000 people; offices, plants, warehouses or branches; a reception or security gate | They buy HRMS and VMS separately today; KEKA's geofencing and biometric sync are its most-criticised features (R§D5–6) | Payroll, geofenced attendance, the visitor desk and kiosk, the roll-call |
| **B. Small teams priced out of KEKA** | 15–75 people | KEKA costs about ₹400 per employee per month at 25 people, 2–4× the market (R§C) | Payroll, leave, attendance and self-service at a fair small-team price |
| **C. Compliance-heavy sites** | Factories, labs, data centres, pharma, BFSI branches | Need visitor agreements, ID logs, watchlists, evacuation roll-calls and audit; KEKA has none | VMS with NDA and ID capture, watchlist, device events, audit log and retention |

**Not yet:** US/GCC payroll, enterprises over 5,000 people, and staffing agencies with PSA-first needs.

## 3. Value proposition and differentiators

| # | Differentiator | Status in the product | Evidence that it matters |
|---|---|---|---|
| 1 | **HRMS + VMS in one** — one identity, one audit, one roll-call | Shipped and tested (`scripts/smoke-vms.ts`, 64 checks) | R§F, R§G1 |
| 2 | **Camera and door events become actions** — check-in and check-out, attendance from a recognised face, watchlist alerts | Shipped (events API, device registry); recognition runs on the customer's NVR | R§G2, R§D6 (biometric lag) |
| 3 | **Easier to use** — grouped sidebar instead of 20+ tabs, a Home that lets you act (approve in place), Ask BOSS, a phone bottom bar | Shipped | R§D10 ("too cluttered", "interface takes time to understand") |
| 4 | **Ask BOSS, live today** — answers from your own records in plain English or Hinglish, with links to act; it works without an AI key and only rewords with one; numbers are checked against the records | Shipped and tested (`scripts/smoke-assistant.ts`) | R§A12 (Keka AI: payroll and engagement AI are "coming soon", with a waitlist) |
| 5 | **Trustworthy permissions** — the Inbox badge counts exactly what you can act on; built-in roles stay in step with the code (`roles-sync`) | Shipped | Removes stale-permission 403s; supports R§D1 |
| 6 | **Security that is ahead of KEKA** — audit across every module (KEKA covers four), signed webhooks (KEKA's are unsigned), authenticator-app 2FA with recovery codes (KEKA: SMS or email only), data-retention controls (visits, geofence attempts) | Shipped; SAML and SCIM are next | R§A13 |
| 7 | **Field attendance that works** — server-enforced geofence, accuracy tolerance, exceptions for approval, an audit row for every attempt | Shipped earlier (geofencing module) | R§D5 (KEKA's most-criticised feature) |

## 4. Pricing hypothesis (to validate with 10 design-partner calls)

| Plan | Per employee per month | Minimum | Includes |
|---|---|---|---|
| **Essentials** | ₹99 | ₹2,499 / month | Core HR, leave, attendance with geofence, payroll and statutory, self-service, Ask BOSS |
| **Business** | ₹149 | ₹4,999 / month | + performance, hiring, helpdesk, assets, expenses, analytics, SSO |
| **Business + VMS** | + ₹2,999 per site per month | — | Visitor desk, kiosk, watchlist, roll-call, device events (unlimited visitors) |

Principles:
- publish every price;
- no setup fee under 100 employees;
- prorated refunds;
- never gate geofencing, SSO or basic performance behind a top tier (R§C, R§D9).

At 25 people Essentials costs ₹2,499, against KEKA Foundation's ₹9,999. Margin comes from VMS sites and
the Business tier.

## 5. Onboarding promise: live in under 30 days

KEKA's G2 average is about 2 months (R§D7). Ours:
1. **Week 1:** company setup checklist (`/admin/setup`), import employees and salaries (`/admin/import`).
2. **Week 2:** leave and attendance policies, geofences, holiday calendar; the employee app goes live.
3. **Weeks 3–4:** a parallel payroll run against the outgoing system, reconciled line by line
   (`/payroll/variance`), then cut over. The visitor desk and kiosk go live on the same day.

## 6. Roadmap

**Now (shipped in this pass):**
- the new navigation and Home;
- BOSS VMS (desk, kiosk, pass, watchlist, devices and events, roll-call, log);
- Ask BOSS;
- authenticator-app 2FA with recovery codes;
- clock-in without signal (offline queue);
- built-in role sync;
- Inbox counts that match;
- fixed broken navigation (Wall, Projects, Time).

**Next (4–6 weeks):**
1. SAML SSO and SCIM provisioning; let admins require the authenticator app (not just any second step) (R§A13).
2. ~~A service worker so the phone clock-in opens without signal~~ — shipped 10 Nov 2026, with push
   notifications to phones and browsers (see `release-notes-2026-11-10.md`) (R§D5).
3. A parallel-run reconciliation pack for payroll cutover (R§D7–8).
4. Contractor man-days: VMS contractor visits feed contingent-workforce billing.
5. Global toast notifications and consistent empty, loading and error states everywhere.

**Later:**
- a native mobile shell;
- WhatsApp invitations and host alerts;
- an MCP server for Ask BOSS;
- multi-site visitor occupancy dashboards;
- BI connector and full-tenant export (R§A10).

## 7. Quality gates (a change ships only when all pass)

| Gate | Command / method | Current result |
|---|---|---|
| Types | `npm run typecheck` | Clean |
| Unit tests | `npm test` | 1,136 pass, 0 fail |
| End-to-end smoke | `npm run test:smoke` | See the release notes for the latest run |
| Navigation integrity | Every sidebar, quick-action and "New" link answers 200 for admin and employee | 202 + 79 links, 0 broken |
| Security | Tenant-isolation and permission checks in the smoke suites (VMS: cross-company pass, page, device and API key; Ask BOSS: no company data to employees) | Pass |
| Visual | Screenshots of key screens at 1440 px and 390 px | Reviewed |

## 8. Metrics we will run the company on

- **Activation:** % of employees who clock in or apply leave in week 1.
- **Time to value:** days from contract to first payroll run.
- **Front desk:** median check-in time (target under 20 s with a pass).
- **Assistant:** % of Ask BOSS questions answered without a ticket.
- **Support:** first response under 2 business hours during the payroll window (R§D2).
