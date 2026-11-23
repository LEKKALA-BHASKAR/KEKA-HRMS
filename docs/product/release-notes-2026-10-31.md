# Release notes — 31 Oct 2026

**For:** customers, sales and the BOSS HR team.

This release adds the most distinctive features of three other HR products, rebuilt for Indian companies, so BOSS HR has them without needing a second tool:
- **Gusto**, a US payroll product for small businesses;
- **Bullhorn**, recruitment software for staffing agencies;
- **ADP**, an enterprise payroll and HR platform.

Every feature uses the existing BOSS HR roles, company separation and audit log, and has automated tests.

## Staffing (from Bullhorn), for firms that place temps, contractors and hires with clients

Menu: **Staffing**. New roles: *Staffing Recruiter* and *Staffing Manager*.

- **Clients and contacts.** Each client has hiring managers, timesheet approvers and billing contacts.
- **Job orders.** Temp, contract or permanent, with pay and bill rates (or salary and fee %), skills, and the credentials each worker must hold. A won sales opportunity can be turned into a job order in one click.
- **Recommended candidates.** Each candidate gets a 0–100 match score with reasons: skills 60, location 15, experience 15, availability 10. Candidates who match none of the skills are not shown.
- **Submissions to the client.** Stages: submitted, client review, interview, offered, rejected (a reason is required) or withdrawn.
- **Placements**, with the numbers shown on each:
  - mark-up and mark-up %;
  - cost after employer on-costs (PF, ESI, gratuity, insurance);
  - gross margin;
  - commission, split between recruiter and account manager;
  - fee for permanent placements.
- **Placement approval.** It is blocked until the worker's credentials are present, verified and in date. A margin below the company's minimum needs an explicit "accept low margin". Nobody approves their own placement, and a worker cannot be double-booked.
- **Rate and end-date changes.**
  - Each change applies from a chosen date and is approved by someone other than the requester.
  - It cannot reach back over weeks already submitted.
  - Draft weeks are re-priced; approved weeks keep their old rate.
- **Weekly timesheets.**
  - Hours over 48 a week count as overtime, which is paid and billed at its own rate.
  - The client's approver gets a **one-time email link to approve or reject without logging in**.
  - Temps also get their own link to enter their hours.
- **Client invoices.**
  - Built from approved weeks and permanent-placement fees, with GST.
  - Regular hours and overtime appear as separate lines.
  - A week can never be billed twice; voiding an invoice frees its weeks for re-billing.
- **Redeployment.**
  - Assignments ending within 42 days alert the recruiter once, with the open job orders that best fit the worker.
  - Placements start and end automatically each night.
- **Dashboard.** Amount billed, gross margin, permanent fees, fill rate, submission-to-placement rate, redeployment rate and commission by person.

## Pay features (from Gusto and ADP)

| Feature | What it does | Where |
|---|---|---|
| **Early pay** (earned wage access) | Employees draw up to a set share of the pay earned so far this month. It is recovered automatically from that month's salary. Limits: minimum amount, draws per month, closed in the last days of the month, not available during notice period. | My Finances › Early Pay · Payroll › Early Pay |
| **Pay splits and savings goals** | Part of each salary goes to other accounts, as a fixed amount or a %, with goal progress. A new account gets nothing until payroll verifies it. The bank file sends each part to its own account. | My Finances › Pay Splits |
| **Automatic re-send of failed salary** | When an employee's bank details change, any transfer that bounced in the last 12 months goes into a new bank batch for the new account, and payroll is told. | automatic |
| **Wage garnishments** | Court attachment, maintenance and tax-recovery orders, held within the Code of Civil Procedure s.60 protected amount (see below). Each month's instalment becomes a payroll deduction, can be paid over only after payroll deducts it, and the order closes when fully recovered. | Payroll › Garnishments |
| **Payroll giving** | Monthly gifts from salary to listed charities, an employer match with a monthly cap, a register of what to pay each charity, and an 80G statement for each employee. | My Finances › Giving · Payroll › Giving |
| **Cash check** ("safe to pay") | Compares cash in the bank (from the books, or entered by hand), less bills due, with the payroll's full cost (gross pay plus employer contributions). Result: High (at least 1.25× covered), Medium (at least 1×) or Low. | Payroll › Autopilot |
| **Payroll autopilot** | Prepares and calculates the month's run, tells payroll it will submit itself after a notice period (24 hours by default) during which anyone can cancel, then locks and finalises it. Like Gusto, it refuses to run when lock approvals are on, someone has no bank account, a blocking variance exists or cash is low. | Payroll › Autopilot |
| **Market pay benchmarks** | Paste a pay survey (job title, city, P25/P50/P75/P90). Each employee's CTC is compared with the market for their role and city (same city first, then all India), showing compa-ratio and band, with below-market people flagged. | Payroll › Benchmarks |
| **Employment and income verification** | An employee gives a lender or landlord a link plus a 6-digit PIN, sharing employment only, an income band, or the exact salary. Every view is logged. Five wrong PINs close the link, and the employee can withdraw it at any time. | Me › Verifications |
| **Action cards** | Fix-it tiles on Home for the employee's own problems: a missed clock-out, leave almost used up, no bank account, no PAN (tax at 20%), documents to sign, policies or announcements to acknowledge, a benefits window closing, a new payslip, an incomplete profile, early pay available. | Home |

**Garnishment limits.** Under CPC s.60, the first ₹1,000 of net salary and two-thirds of the rest are protected; a maintenance order may take up to one-third. Maintenance orders are taken first, and other orders get only what the general limit still allows after that.

## Second batch: compliance, Ask BOSS actions, analytics, staffing extras, labour planning

| Feature | What it does | Where |
|---|---|---|
| **Compliance Hub** (from ADP) | Shows which labour laws apply as headcount grows (EPF at 20, ESI at 10, gratuity at 10, bonus at 20, POSH committee at 10 per workplace, standing orders at 300, crèche at 50, contract labour at 50 and others), counted per legal entity, workplace or contractor. Warns two people before each threshold and names the law. A statutory calendar (PF, ESI, TDS, 24Q, Form 16, Professional Tax by state, LWF, bonus) reads each item's status from filings already in BOSS HR or from HR's note. Final settlements are tracked against the two-working-day rule (Code on Wages s.17(2)). The nightly job alerts compliance managers. | Org › Compliance Hub |
| **Ask BOSS can act** (from Gusto's Gus and ADP's assistant) | "Apply casual leave on 12 Dec because family function", "approve Meera's leave", "reject Rohan's leave because deadline". BOSS previews the request with the real leave rules and runs nothing until the person confirms. A confirmation is signed, works once, expires in 10 minutes, works only for the person it was made for, and goes through the same permission checks as the screens. | Ask BOSS (top bar) |
| **Compare payslips** (from ADP) | Two months side by side: every pay line matched, the change in ₹ and %, new or dropped lines, and the biggest changes in plain words. | My Finances › Payslips › Compare months |
| **Pay-equity budget plan** (from ADP) | Enter a budget. In each group of comparable roles, people of the lower-paid gender who earn less than the other gender's median get a raise, widest gaps first, each raised at most to that median. One click creates the raises as **draft** salary revisions for normal approval. | Payroll › Compensation › Equity |
| **Turnover cost** (from ADP) | Expected cost of people leaving next year: each person's attrition risk × a replacement cost (50% of CTC by default). A what-if weighs retention raises for the high-risk group against the turnover cost they avoid. | Analytics › Attrition |
| **Staffing NPS** (from Bullhorn) | When an assignment ends, the temp and the client contact each get a one-question survey (0–10, one-click link, no login). Temp and client NPS for the last 90 days show on the staffing dashboard. | Staffing › Dashboard |
| **Credential expiry alerts** (from Bullhorn) | Recruiters are told once, 30 days ahead, when a working temp's licence or certificate is about to expire. | automatic |
| **Add candidate from a CV** (from Bullhorn) | Paste a CV. BOSS reads the name, email, mobile, title, city, years of experience and the skills your job orders use, and flags someone already on file. The recruiter checks every field before anything is saved. | Staffing › Add from CV |
| **Client relationship health** (from Bullhorn Pulse) | Each client gets a score from 0 to 100 (strong, steady or at risk), with the reasons. It is built from recent activity, how fast timesheets are approved, invoices paid or overdue, growth or shrinkage in temps on assignment, and fill rate. | Staffing › Clients & Contacts |
| **Text messages** (from Bullhorn) | Text one temp or a whole shortlist, with `{firstName}`, `{jobTitle}`, `{client}` and `{company}` filled in. From a job order, submitted and best-matching candidates are listed first. Replies arrive through `POST /api/v1/sms/inbound` (an API key with the `sms:inbound` scope). A reply of STOP opts the number out and blocks anything queued for it; START opts it back in. Texts wait in a queue until an SMS provider is connected. | Staffing › Messages |
| **Labour planner** (from ADP Workforce Manager) | Daily business volumes (orders, tickets, patients) forecast each shift's headcount, using the same weekday in recent weeks plus the last month's trend, with a range. The staffing rules' minimum and maximum always apply. The auto-schedule fills minimums first, then the forecast while the month's labour budget lasts. It spreads days fairly and honours approved leave, weekly offs, existing roster, shift preferences, one day off in seven, 48 hours a week, 11 hours' rest between shifts and night limits. The result is a **draft**. The manager sees new shifts highlighted, each gap with its reason (nobody available, or budget reached) and cost against budget, then applies it. Applying never overwrites a day rostered since the draft. | Time › Labour Planner |

## Accountant portal (from Gusto Pro)

- **Company side (Settings › Accountant access).** A company gives an outside CA firm read-only access, choosing what it can see (payroll summaries, statutory filings, headcount) and for how long. Access can be revoked at any time, and the page shows every time the accountants looked.
- **Accountant side (`/partner`).**
  - Accountants sign in with their own login, separate from company and platform logins, with lockout after five failed tries.
  - They see **all their client companies in one list**: last payroll, runs in progress, approvals waiting, filings not filed.
  - Viewing a client is recorded in that client's audit log.

## Behind the scenes

- **Database.** Six additive migrations add 39 tables and two optional columns. Nothing existing is changed or dropped. The migrations are `20261031100000_staffing`, `20261031130000_pay_plus`, `20261031150000_partner_access`, `20261101090000_compliance_hub`, `20261101120000_staffing_plus` and `20261101150000_labour_planning`.
- **Nightly jobs.**
  - `staffing`: starts and ends placements, sends redeployment alerts, credential expiry alerts and NPS surveys.
  - `compliance-hub`: alerts compliance managers about thresholds and deadlines.
  - `pay-plus`: applies the month's garnishments and gifts to payroll, and runs autopilot.
- **Tests.**
  - New unit tests for the calculations: `staffing-math`, `pay-plus-math`, `compliance-hub-math`, `assistant-commands`, `payslip-compare`, `pay-equity-plan`, `turnover-projection`, `staffing-plus-math` and `labour-plan-math`. All 1,263 unit tests pass.
  - New end-to-end suites, all passing: `smoke-staffing`, `smoke-pay-plus`, `smoke-action-cards`, `smoke-partners`, `smoke-compliance-hub`, `smoke-ask-actions`, `smoke-payslip-compare`, `smoke-pay-equity-plan`, `smoke-turnover-cost`, `smoke-staffing-plus` and `smoke-labour-planner`.
  - Demo data: `scripts/seed-demo-staffing.ts` and `scripts/seed-demo-labour.ts`.

## Not built, and why

- **US-only items**, which do not apply in India: state tax registration, 401(k) and 529 plans, US workers' comp insurance, the S-Corp election, the WOTC/R&D tax credits and ACA reporting.
- **Items that depend on outside data networks**:
  - ADP's 39-million-employee benchmark dataset: companies upload their own survey instead.
  - Bullhorn's VMS integrations (Fieldglass, Beeline).
  - The email-reading part of Bullhorn Pulse. Client health is scored from activity in BOSS HR instead.
  - Sending texts needs an SMS provider account (for example MSG91 or Twilio) connected to the queue.
- **Items that need a licensed financial partner**: a pay card, and Gusto's own wallet and bank account.
