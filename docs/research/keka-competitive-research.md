# KEKA competitive research for BOSS HR (HRMS + VMS)

Compiled 18 Oct 2026. This file is for BOSS HR product planning. It does not claim any KEKA capability without a source.

**Citation key**
- **[TD p.N]**: `/Users/bhaskarlekkala/KEKA/Keka-Platform-Teardown.pdf`, page N. The teardown was compiled on 18 Sep 2026 from more than 900 URLs. It marks each claim as KEKA DOCS, KEKA CLAIM, THIRD PARTY or UNVERIFIED. Where a claim was UNVERIFIED, this file keeps that label.
- **[CHP §x]**: `/Users/bhaskarlekkala/KEKA/02-corehr-payroll.md`, section x (help-centre research, Sep 2026).
- **[Wn]**: a web source from the list at the end, seen on 18 Oct 2026 unless another date is given.
- **(excerpt)**: the text came from a search-engine excerpt. G2, Capterra, Gartner and help.keka.com returned HTTP 403 when fetched directly, so their pages could not be read in full.
- **(claim)**: KEKA marketing copy that its help documentation does not confirm.
- **(competitor)**: published by a KEKA competitor (for example HROne). Treat these as leads, not facts.

**Company snapshot**
- Keka Technologies Pvt Ltd, incorporated in Hyderabad in 2014.
- FY25 revenue was ₹133.86 Cr, up 55%. The FY24 net loss was ₹80 Cr.
- It raised a $57M Series A from WestBridge in Nov 2022 and has raised nothing since [TD p.4, p.74].
- The website claims "Chosen by 12,500+ companies" [W3].
- G2 rates it 4.4/5 from 2,391 reviews, and 74% of reviewers are mid-market [TD p.4].
- KEKA calls its platform "PeopleOS" and sells four suites: Payroll, HR, Talent and Project Services (PSA) [W3, W11].

---

## A. Module-by-module capabilities

### A1. Core HR
- **Org structure.** The hierarchy is Legal Entity → Business Unit → Department, with Location as a parallel dimension. It also has cost centres, bands, grades, worker types (including contract workers), effective-dated job titles and several employee-number series [TD p.24].
- **Employee record.** Nine tabs: About, Profile, Job, Time, Documents, Assets, Finances, Expenses, Performance. It also has a profile-completion %, Indian ID fields, field-level permissions, custom fields that can become onboarding tasks, and a four-step add-employee wizard [TD p.24].
- **Reporting lines.** Dotted-line managers are not documented [TD p.24], although the PeopleOS page now claims "matrixed and dotted-line reporting" (claim) [W11].
- **Lifecycle** [TD p.25-26]:
  - **Preboarding** is non-linear, with a candidate portal and dependent tasks. The full version needs the **Keka Hire licence**.
  - **Background verification**: OnGrid, SpringVerify, custom vendors or a partner API.
  - **Probation** can auto-evaluate or auto-complete, with automatic confirmation letters.
  - **Transfers and promotions** have no module. They are effective-dated profile edits.
  - **Exit**: the last working day comes from the notice policy. It also has rehire eligibility, task lists, backfill requisitions, bulk exits and exit surveys.
- **Documents and letters** [TD p.26; W1]:
  - status tabs and expiry tracking;
  - enforced acknowledgement;
  - Word or web templates with placeholders;
  - acknowledge, approve and sign workflows;
  - DocuSign, emSigner and TRUESigner, plus "Keka Sign" in the Strength tier.
- **Assets.** Requests, acknowledgement, and damage charges deducted in full-and-final settlement [TD p.27].
- **Helpdesk.** Categories with business hours, an SLA per priority (first response and resolution), two escalation triggers, auto-assignment and canned responses [CHP §A7]. Marketing claims an "AI Helpdesk" that "responds using their actual data – leave balance, payslip, policy" (claim) [W6].

### A2. Payroll (India-first; separate US and UAE/GCC versions)
- **Payroll run.** A six-step wizard [TD p.28-29]:
  1. Leave, attendance and daily wages
  2. Joinees and exits, with a pay action per row
  3. Bonus, revisions and overtime
  4. Reimbursements, ad-hoc payments and deductions
  5. Holds and arrears
  6. Overrides and finalising
- **Around the run**: rollback, a configurable attendance cut-off (for example 21st to 20th), provisional payslips, and maker-checker on Lock Payroll and Compensation Change [TD p.20, p.29].
- **Pay groups** hold all statutory registrations. Moving an employee to another legal entity means changing their pay group [TD p.22].
- **Salary structures**: range-based, custom or daily-wage, with formula components including nested IFs, FBP, piece-rate and hourly pay, 192(1A) perks, and a separate payslip for reimbursements [TD p.29].
- **Statutory** [TD p.30-31]:
  - PF, EPS, VPF, ABRY and ECR;
  - ESI;
  - PT by state;
  - LWF;
  - TDS under the old and new regimes;
  - gratuity;
  - a guide to the 2025 Labour Codes;
  - Forms 16, 12BB, 24Q (generates the FVU file), 26Q and 27Q;
  - lockable windows for investment declarations and proofs;
  - payslips password-protected with the employee's PAN.
- **Other payroll features** [TD p.31-33]:
  - loans;
  - earned-wage access through Fibe;
  - off-cycle runs;
  - full-and-final settlement across six groups;
  - journal vouchers for Zoho Books, Tally and QuickBooks.
- **Payout from Keka** is "in Beta and available only for select customers" [TD p.31].
- **Not documented**: Payment of Bonus Act calculation, Indian minimum-wage validation, POSH, bank-file templates, and mileage, per diem or GST on expenses [TD p.34].
- **AI anomaly detection** is marketed on the payroll page (claim) [W5]. The Keka AI page lists it as **COMING SOON** [W2].
- **Managed payroll** in India with "A named payroll team" [W12].
- **US and UAE/GCC**: all 50 US states. GCC covers end-of-service gratuity and WPS [TD p.32].

### A3. Expenses and travel
Policies and categories, with approval chains by category and by amount. Cash advances are settled against claims, and currency conversion is supported. Claims are paid in payroll step 4. Travel Desk is in the Strength tier [CHP §B8].

### A4. Time and attendance
- **Capture modes**, all under one Time Tracking Policy [TD p.35]:
  - web clock-in, with optional IP restriction;
  - mobile clock-in with geo-fencing and location capture at intervals;
  - On Duty and WFH requests;
  - **Keka Kiosk**, a shared device for frontline workers with **AI facial recognition**, a PIN fallback and offline mode [W41].
- **Unverified claims.** Marketing mentions RFID, NFC, Wi-Fi and "200+ biometric devices", but no help article confirms them (UNVERIFIED) [TD p.35].
- **Biometric devices** [TD p.36-37]:
  - methods are MS-SQL, vendor SDK, device push and a REST API;
  - the customer must run a Windows host and give KEKA AnyDesk access;
  - there is no FTP option;
  - the push API takes up to 1,000 logs per call, backdated no more than 30 days;
  - no device brands are named.
- **Shifts** [TD p.37]: automatic shift assignment from the first punch, shift boards that are staged then published, rotations, weekly-off instances, and allowance formulas.
- **Penalties** for lateness with grace periods, shortfall in hours, absence (with sandwich rules) and missing punches [TD p.38].
- **Regularisation and overtime** [TD p.38]:
  - three regularisation types;
  - bulk regularisation "will skip the usual approval chain";
  - overtime for working days, weekly offs and holidays, paid or as comp-off.
- **Gamified attendance** is, as far as the docs show, leaderboards only [TD p.39].
- **Not documented**: cross-midnight night shifts and split shifts [TD p.38].

### A5. Leave
- **Leave types**: Regular, Incident, Comp-off, Unpaid, hourly and floater [TD p.41-43].
- **Configuration**: about 70 settings, including:
  - uneven accrual;
  - rules for probation and notice period;
  - negative balances;
  - quarter-day leave;
  - forced order of consumption;
  - auto-approval when the approver is away.
- **Sandwich engine**: five conditions plus "Club Sandwich Policy Across Leave Types".
- **Year end and encashment**: five year-end outcomes and an encashment engine.
- **Gaps** (UNVERIFIED) [TD p.43]: no automatic leave-plan assignment by entity, location or grade; no gender eligibility; delegation is marketing-only.

### A6. PSA (cannot be bought on its own)
- **Billing**: time and material, milestone, retainer, non-billable [TD p.44].
- **Timesheets**: weekly, daily or timer, with lock rules. Reminders go by Email, Slack or webhooks, but not Teams [TD p.44-45].
- **Resources and margin**: a resource planner, rate cards with both bill rate and cost (so margin is native), **shadow resources**, invoicing, credit notes and 46 reports [TD p.45-46].
- **Tiers**: shown as Basic, Pro and Advanced on 18 Oct 2026 [W1]. The teardown recorded them as Basic, Advance and Scale [TD p.13].

### A7. Hiring (Keka Hire, priced per recruiter)
- **Flows and requisitions**: hiring flows per job, staggered multi-position requisitions with rule-based approval [TD p.47].
- **Career site**: a drag-and-drop builder that can be embedded [TD p.47].
- **Sourcing**: Naukri, LinkedIn, Indeed, Mettl, HackerEarth, a Chrome extension and an inbox per job that parses resumes [TD p.48].
- **Limits** [TD p.48]:
  - duplicates are detected only within the same job;
  - the "Profile Score" uses fixed rules and weights, not AI.
- **Recruiting tools** [TD p.18, p.48-49]:
  - candidate self-scheduling and scorecards;
  - a workflow rules engine;
  - offer approval chains (Advanced tier);
  - external recruiters;
  - an internal job board;
  - Hiring Manager and Interviewer seats are free.
- **Documented AI**: interview questions, feedback summaries and job descriptions (OpenAI) [TD p.50].
- **Marketed AI** (claim) [W1, W7]: "AI CV-JD match scoring" and "AI-enabled screening … transcripts and scores".

### A8. Performance (Growth tier)
- **Goals**: OKRs at company, department and individual level, with weightages, Jira and Sheets sync, and AI-generated goals [TD p.51].
- **Reviews**: an eight-phase cycle setup with a 360° reviewer list. **Launched reviews cannot be edited** [TD p.51-52].
- **Calibration** [TD p.52]: bell curve with overlays, 9-box, bands, several calibrators, mandatory reasons, and an irreversible finalise.
- **Other** [TD p.53-54]:
  - 1:1s with AI agendas (transcription is alpha only);
  - PIP;
  - skills matrix;
  - career paths;
  - increment workflow.
- **Succession**: no module.

### A9. Engagement and learning
- **Pulse 2.0**: five questions a week across 10 metrics. Results show only when 3 or more employees respond [TD p.54].
- **Surveys** (with NPS) and polls with deep targeting [TD p.54-55].
- **Awards** pay out as cash, Xoxoday points or vouchers [TD p.55].
- **Keka Learn**: courses and quizzes, with skills assigned automatically on completion. Learning paths and SCORM are not documented [TD p.55]. Marketing claims AI course creation and learning paths (claim) [W10].

### A10. Analytics and reporting
- **Built in**: growth, attrition and retention metrics; PNG and PDF export; scheduled report emails; 12 families of payroll reports [TD p.27, p.33].
- **Custom Reports Builder** is now in the Growth tier [W1].
- **Keka AI** claims plain-English questions on "headcount, attrition, compensation, compliance", with citations (claim) [W2].
- **No BI connector** and no full-tenant export [TD p.59, p.62].

### A11. Mobile apps
- **Ratings and size**: iOS 4.7 from 7.6K ratings, version 3.3.17, 285.7 MB, 15 languages. Android 4.7 from 37.1K reviews [W14; TD p.60].
- **Features**:
  - clock-in with location and selfie or face verification;
  - auto clock-out from the geofence;
  - leave and WFH requests;
  - approvals;
  - payslips;
  - directory;
  - digital ID card;
  - helpdesk;
  - dark mode.
- **Offline use** of the main app is undocumented. Admin functions are likely web-only (UNVERIFIED) [TD p.60].

### A12. AI ("Keka AI"; no assistant called "Kia" was found)
- **Three ways to use it** [W2]:
  1. **Embedded AI**, inside workflows.
  2. **Keka Copilot**, a chat assistant in the web app.
  3. **Keka MCP Server**, for Claude, ChatGPT and other AI tools.
- **Marketed as live**: candidate screening, HRIS questions, an onboarding assistant, an AI Helpdesk that applies leave and fetches documents, and attendance flags before payroll.
- **COMING SOON**: payroll anomaly checks, goal-drift alerts and attrition signals.
- **Claims**: "No silent writes" and "Your data never trains external models".
- **Pricing**: undisclosed; waitlist only.
- **Gaps**: the help centre documents no AI governance and no opt-out [TD p.63].

### A13. Platform and security
- **Login** [TD p.15-17]:
  - each tenant has its own subdomain;
  - SSO is **OIDC only; SAML and SCIM were not found**;
  - 2FA is SMS or email OTP only.
- **Roles and audit** [TD p.18-20]:
  - 11 built-in roles plus implicit roles from the org chart;
  - visibility uses a rule KEKA documents as "privilege UNION visibility", which is not real data separation;
  - audit logs cover only four modules;
  - there is no generic workflow builder, although "Workflow Automation" now appears in the Growth tier [W1].
- **API and integrations** [TD p.56-58]:
  - custom `kekaapi` grant;
  - 50 requests per minute;
  - unsigned webhooks;
  - a marketplace claiming "100+ integrations";
  - Slack commands `/clock-in` and `/apply-leave`.
- **Certification and hosting** [TD p.61-62]:
  - ISO 27001 per the Data Protection Addendum;
  - SOC 2 Type II described only as "assessed";
  - hosted on Azure;
  - **no India data-residency commitment**.

---

## B. Navigation, information architecture and UI patterns

**Web shell**
- **Left side panel.** A persistent menu on the left holds the top-level areas.
  - A 2020 customer handbook says "Navigate to the Me tab present on the left side panel → Select Leave from the dropdown menu" [W19].
  - So the menu works as an icon or label rail, and each entry opens a submenu.
- **Top-level areas found in sources** [W19, W16, W17, W18, W44; TD pp.15-70]:

| Area | Sub-pages found in sources |
|---|---|
| **Home** | dashboard; Product Updates feed |
| **Me** | Attendance, Leave, Timesheet, Performance, Expenses & Travel, Helpdesk, Apps Centre |
| **Inbox** | "Take Action" tab |
| **My Team** | Summary, Attendance approvals |
| **My Finances** | My Pay (Salary, Pay Slips, Income Tax); Manage Tax (Declaration, Previous Income, Form 12BB); Preferences; Loans |
| **To Do** | task lists |
| **Org** | Employees (directory, Organization Tree); Documents; Org Structure → Legal Entities; Dashboard → Audit Logs; Exits; Assets |
| **Engage** | Announcements, Polls, Articles (now in the left menu itself) |
| **Admin modules** | Payroll (Payroll Admin, Settings → Pay Groups); Time Attend (Attendance Tracking, Scheduler); Performance (Reviews, Salary and Promotion); Hire; PSA |
| **Global Settings** | Roles & Permissions, Integration and Automation → Authentication, Communications → Event Triggers, Data Import, Kiosk Management, Keka account & Billing |

- **Top bar.** A global employee search sits at the top. The user's name in the top-right corner opens a menu with Profile, a colour palette and a dark/light toggle [W19]. Keka Copilot runs as a chat assistant in the web app [W2].
- **Tabs inside pages.**
  - The employee profile has nine tabs [TD p.24].
  - Employee documents use status tabs [TD p.26].
  - 1:1 meetings have six tabs (Summary, My Meetings, Team Meetings, Action Items, Agenda Templates, Meeting Logs) [TD p.53].
  - On Me → Leave there is an "Apply Leave" button on the right, pending requests at the top and a "Leave Policy Explanation" link [W19].

**Home dashboard**
- The layout has two columns [W15]:
  - On the **left, "Quick Access" widgets**: pending Inbox count, Holidays, On Leave Today, Working Remotely, "Time Today" (clock in/out), Leave Balances and Quick Links [W19, W15].
  - On the **right, a social "Wall"**: posts, announcements, polls, praise, birthdays, work anniversaries and new joinees, with comments and reactions [W19, W15].
- Admins can rearrange the widgets and add quick links [CHP §A6].
- A daily email digest summarises activity [TD p.27].
- The Home page has a Product Updates feed that shows **upcoming** items as well as released ones [TD p.70].

**Recurring UI patterns**
- **Guided wizards**:
  - payroll runs in six steps, with per-row status chips such as "Hold salary processing", "Void payout" and "Pay outside Keka payroll" [TD p.28];
  - adding an employee takes four steps [TD p.24];
  - review-cycle setup has eight phases [TD p.51];
  - imports go Upload → Match Columns → Preview, and there are **no in-app error fixes**. The user edits the spreadsheet and uploads it again [TD p.66].
- **Policies as objects**: capture scheme, tracking policy, penalisation policy, leave plan, expense policy and shift are each created once and assigned to employees in bulk [TD p.35-38; CHP §B8].
- **Staged then published**: shift boards [TD p.37]; "Lock & Send for Approval" buttons for maker-checker [TD p.20].
- **One inbox for approvals**: the Inbox, plus email and Slack actions [W18; TD p.58].
- **Dashboards** export to PNG and PDF and include leaderboards [TD p.39].
- **Mobile**: the app opens on a Home screen and has a **Me** tab with Attendance under it [W17]. Requests and approvals go through the mobile Inbox [W18].

**What users say about navigation**
- "The interface feels a bit too cluttered with elements that obstruct navigation" (Maruti D., 1,001-5,000 employees, Mar 2025) [W20].
- "The PMS section can be improved with clearer guidance and easier navigation" [W20].
- "Interface takes time to understand" (Gartner, excerpt) [W23].
- "Dashboard feels a bit busy … couple of weeks to get comfortable" (G2, excerpt) [W42].

---

## C. Pricing (prices seen 18 Oct 2026 unless dated)

keka.com/pricing renders **no amounts** [W1]. All figures below come from third parties.

| Plan (India, before GST) | Base price per month (covers up to 100 employees) | Each extra employee per month | Tagline on keka.com [W1] |
|---|---|---|---|
| Foundation | ₹9,999 | ₹90 | "For companies that are just getting started with automation" |
| Strength | ₹12,999 | ₹120 | "Scaling with advanced automation & employee engagement" |
| Growth | ₹15,999 | ₹150 | "With in-built performance management capabilities and business reviews" |

Sources: TD p.6 (five listings agree); hr.software, 15 Sep 2026 [W24]; SoftwareSuggest, base prices, seen 18 Oct 2026 [W20].

**Effective cost per employee**
- A 25-person company pays **₹400 per employee per month** on Foundation. A 1,000-person company pays ₹91 [TD p.7].
- Below about 75 employees, Keka costs 2-4× the market rate. For a 25-person company, Keka Foundation is ₹9,999 a month, while greytHR Essential is ₹2,495 [TD p.7].
- At 100 employees, competitors cost [TD p.10]:
  - greytHR Essential ₹4,745;
  - Zoho Payroll ₹5,000;
  - HROne Basic ₹9,900.

**Other markets**
- **US**: $9 / $16 / $22 per employee per month, with no base block (selectsoftwarereviews, 27 Jan 2026) [W25; W24].
- **UAE**: the same three tiers, no published prices. Discounts are offered for startups and for "employees who do not need login access" (blue-collar workers) [TD p.7-8].

**Add-ons**
- **Keka Hire**: Pro ₹1,500 and Advanced ₹2,500 per recruiter per month (SaaSworthy, Mar 2025) [TD p.8].
- **PSA**: quote only [W1].
- **Keka Learn**: ₹60 per employee per month, minimum 50 employees, from a single source [TD p.8; W24].
- **Rewards & Recognition**: not priced [W1].
- **Managed payroll**: not priced [W12].
- **Support plans** (Standard, Premium, Enterprise; SLA documents dated Nov 2025): not priced [TD p.69].

**What each tier includes on 18 Oct 2026 (verbatim from keka.com/pricing)** [W1]
- **Foundation**:
  - Core HR: org structure, Documents & Letters, Onboarding (Basic), Dynamic Profiles, Standard Access Roles, Employee Exit, Notification Engine (Basic), Reports (Basic).
  - Time: leave, gamified attendance, overtime, Shift Management (Basic).
  - Payroll: payroll automation, statutory compliance, accounting integration, loans and salary advances, perks and benefits, expenses, employee tax, gratuity.
  - Self-service and experience: email signup, mobile app, Inbox, Social Wall, Polls and Announcements, Public Praise.
- **Strength** adds:
  - Onboarding (Advanced), Keka Sign, Travel Desk, Asset Tracking, **People Analytics**, Employee Timeline, Custom Roles & Privileges, Exit Survey, Notification Engine and Reports (Advanced);
  - **Selfie clock-in, Continuous Location Punching, Geo Fencing**;
  - **SSO**, mobile OTP login;
  - Employee Pulse, Surveys.
- **Growth** adds:
  - **Workflow Automation, Custom Reports Builder**, Headcount Planning, Pre-boarding;
  - OKRs and goals, Core Values;
  - reviews, calibration, promotions, PIP, Basic Compensation Plans, skills and skill analytics.
- **Add-ons available on all plans**:
  - **Multiple Legal Entities (Pay Groups)**, **Shift Management – Advanced**, **API & Webhooks**, **Helpdesk**;
  - integrations: Azure AD & SSO, BGV, Digital Signature, Slack/MS Teams.

**Packaging has changed recently.** The teardown's matrix from Sep 2026 put several items in different tiers [TD p.12-13]:
- Multi-entity payroll, API & webhooks, Helpdesk and the advanced shift scheduler were in **Foundation**.
- The custom report builder was in **Strength**.
- Pulse and people analytics were in **Growth**.

Either KEKA repackaged between mid-September and 18 October 2026, or the two snapshots differ. Either way, the tiers keep moving, and this confuses buyers. The teardown also found that KEKA's own Helpdesk article calls Helpdesk "an add-on" [TD p.14].

**Commercial terms** [TD p.9]
- A setup fee applies: "a nominal setup fee", with no amount published [W1].
- A competitor rumours the fee at about 2× the monthly subscription (UNVERIFIED).
- The free trial is 7 days, and editorial reviewers say it is gated behind a sales demo [W25].
- There is no lock-in, but there are **no prorated refunds**.
- Annual discounts exist, but the amount is not published.

---

## D. Customer complaints and weaknesses (our opportunities)

**Headline counts**
- **G2 complaint mentions** [TD p.72]:
  - limited customisation: **224**;
  - support reachability: **145**;
  - reporting depth: **143 + 119**;
  - performance with large datasets: **143 + 89 + 73**.
- **Capterra / GetApp / Software Advice** share one 91-review pool. Its customer-service score is **3.9/5**, KEKA's weakest published metric [TD p.70].
- **Gartner** lists these dislikes: "Customization, Execution speed of requests, and Interface takes time to understand" (excerpt) [W23].

| Theme | Evidence (quotes and counts) | Sources |
|---|---|---|
| **1. Rigid customisation** | 224 G2 mentions. "a lot of the functionality is hard wired and impossible to make any changes, requiring you to wire your process to fit Keka" (Capterra, excerpt). "A more flexible cross-module report builder with drag-and-drop fields needed" (Haley W., HR Manager, 201-500 employees, Aug 2026). "If anybody forget to claim comp off after 3 days they cannot do so" (Aug 2023). No generic workflow builder and no approval delegation. | TD p.72, p.20; W22; W20; W21 |
| **2. Support reachability** | 145 negative vs 410 positive G2 mentions; Capterra-pool customer service 3.9/5. "calls are often not answered, and even after raising tickets, there is no proper follow-up" (Capterra, excerpt). "No one from the team responded properly their service is very bad" (Aug 2024). Published hours are Mon-Fri 10:00-18:00, and phone support is for urgent issues only, "max 30 minute call per customer". Reviewers also cite unresolved refund commitments. | TD p.69-70; W22; W21 |
| **3. Reporting and analytics depth** | 143 + 119 G2 mentions. "Little Real-Time Analytics & Reporting" (Jul 2025). "shallow analytics that push every report back to Excel" (G2, excerpt). Two claims to verify: custom fields cannot be used in custom reports (competitor claim), and Total CTC in payroll reports leaves out PF. No BI connector. | W21; W42; TD p.72, p.59 |
| **4. Speed and stability at scale** | "Web-based application has suboptimal loading times" (1,001-5,000 employees, Mar 2025). "it can get a bit slow around payroll time" (G2, excerpt). Users are logged out automatically and must sign in again. This complaint grows with headcount, and fit weakens above about 2,000 employees. Editorial reviewers saw "Slow load times in the demo". | W20; W42; TD p.72-74; W25 |
| **5. Field attendance: GPS, geofence, mobile** | The teardown calls this "the single most consistently criticised feature". Complaints include iOS OTP login loops and battery drain. "The geofencing service doesn't work sometimes" (May 2025). "Location detection for attendance punching could be faster and more accurate". The app records a punch 100-200 m before the site, and logs users out even inside the geofence (app-store excerpts). "The mobile app lacks some functionality available on the web version" (Jan 2026). "compared to web, it's more complicated" (May 2025). | TD p.40, p.72; W21; W20; W43 |
| **6. Biometric integration** | "Biometric log lags, updated in 2-3 days sometimes" (Manager, 201-500 employees, Feb 2025). "Integration with biometrics is limited and doesn't work properly sometimes" (IT Manager, Jun 2025). The architecture needs a Windows host, AnyDesk access and MS-SQL, has no FTP and names no devices. It is a common point where go-lives stall. | W20; TD p.36-37, p.64 |
| **7. Slow implementation** | The G2 average time to implement is **2 months**, against a marketed best case of "within two weeks". KEKA's own flagship case study took 30 days. KEKA's published process has no parallel run and no UAT phase. "we have been unable to implement the tool in our company due to their consistently delayed responses and poor coordination" (G2 review cited by a competitor). "key software limitations were not clearly communicated" during the demo (excerpt). | TD p.64-65; W28 (competitor); W42 |
| **8. Payroll edge cases** | "the tax computation was wrong when we counted for the financial year" (Capterra, Feb 2025; mid-year go-live). KEKA has no cutover-month setting and no reconciliation procedure. Payouts are still in beta. Payment of Bonus Act and minimum-wage validation are not documented. | TD p.67, p.31, p.34 |
| **9. Price and feature gating** | Small teams pay ₹200-400 per employee per month. "Can be costly for smaller businesses" (Oct 2024). "Complex modules for small business needs" (editorial). "Some reporting and performance features available only under higher plans" (Aug 2026). SSO, geofencing and all performance features are locked to higher tiers. | TD p.7, p.13, p.74; W20; W21 |
| **10. Learning curve and clutter** | "Initially seem overwhelming" (Nov 2024). "too cluttered" (Mar 2025). "Interface takes time to understand" (Gartner). KEKA offers no payroll-admin or Core HR-admin certification. | W21; W20; W23; TD p.68 |
| **11. Reliability** | On 10 Jul 2026 the India Central 02 cluster had outages: Attendance 32 min, Payroll 14 min. On 2 Aug 2026 the Mobile API was down for 29 min. A third-party tracker counts **20 outages in 2 years, 21 h 25 m in total**. On 15 Apr 2026 an incident titled "KEKA Application is Slow" hit Payroll, Attendance, Leave, Core HR, the Mobile API and ATS. | TD p.62; W27 (excerpt) |
| **12. IT and security gaps (documented absences)** | No SAML or SCIM. Two-factor login offers SMS or email OTP only, and org-wide enforcement is unconfirmed. Audit logs cover only four modules. Webhooks are unsigned. No Indian data-residency commitment. The security page states "TLS 1.0 or above". One reviewer: "The software has some security issues which need fixing" (Sep 2023). | TD p.16-20, p.58, p.61-62; W21 |
| **13. Data portability** | No one-click export of the whole tenant. The API is limited to 50 requests per minute. Historical punches, leave transactions and closed review cycles are hard to export and cannot be imported. | TD p.57, p.62-63, p.67 |

---

## E. What customers praise (BOSS HR must match these)

| Theme | Evidence | Sources |
|---|---|---|
| **Ease of use** | **805** G2 mentions, the top theme. G2 scores Ease of Use 9.1 and Ease of Admin 9.0 (Darwinbox scores 8.0). SoftwareSuggest ease of use is 4.8 (174 reviews). "Platform is really simple to use and intuitive". | TD p.72-73; W20; W21 |
| **Payroll and Indian statutory accuracy** | **343** G2 payroll mentions, against 112 for greytHR. "Payroll accuracy, compliance handling, and performance management tools work smoothly" (Jan 2026). "Automation features are revolutionary; no manual calculations needed". | TD p.28, p.72; W20; W21 |
| **All-in-one breadth** | **318** G2 mentions; it replaces 3-5 point tools. "attendance, leave, payroll, onboarding, documents, and performance workflows are connected well" (HR Manager, Aug 2026). | TD p.72; W20 |
| **Employee self-service and mobile** | Rated 4.7 on both app stores. Gartner reviewers like easy access to payslips, salary and leave, with all documents in one place and the tax section. | W14; TD p.60; W23 |
| **Support, once reached** | **410** positive G2 mentions; Quality of Support 8.7. Reviewers praise the live training sessions (Keka Classroom). | TD p.70, p.68 |
| **Product momentum** | G2 Product Direction 9.6, above greytHR (9.3) and Darwinbox (9.5). The in-app feed shows upcoming features. | TD p.70-71 |
| **Configuration depth where it matters** | About 70 leave settings and a sandwich engine "more granular than most enterprise HCM suites". Calibration with bell curve and 9-box. PSA margin tracking and shadow resources. Consent-gated, audited support access. Slack slash commands. | TD p.41-42, p.52, p.45, p.17, p.58 |

---

## F. Visitor management (VMS) and CCTV/video analytics

**KEKA has no visitor management, access-control or CCTV/video-analytics product, as of 18 Oct 2026.** Evidence:
1. The site navigation lists only the Payroll, HR, Talent and PSA suites plus PeopleOS, Keka AI and Marketplace. There is no VMS entry [W3].
2. A site-restricted search of keka.com for "visitor", CCTV and "video analytics" returned no KEKA pages (18 Oct 2026).
3. The marketplace categories (payroll, BGV, recruitment, LMS, benefits, communication, identity, time & attendance, e-sign, EOR) contain no visitor-management or access-control app [W13; TD p.58]. The fetched marketplace page did include one listing, "Mindbox Analytics", described as a video-management/PSIM developer. What that listing integrates with is unverified.
4. The teardown, built from more than 900 sources, never mentions VMS.

**The nearest KEKA features:**
- Keka Kiosk (facial-recognition attendance for employees only) [TD p.35].
- The attendance-push API, which can take punches from "a turnstile" [TD p.36].

**How customers join a VMS to KEKA today:**
- Through an iPaaS: viaSocket offers Envoy↔Keka and VisualVisitor↔Keka connectors [W30].
- Third-party face-attendance tools such as Truein also sync punches into Keka [W37].

**Leading Indian VMS products**

| Product (HQ) | Key features | Sources |
|---|---|---|
| **Veris** (Digicred Technologies, Gurgaon) | Pre-registration and branded invites; face and QR check-in; government-ID checks; host approval hierarchies; watchlist; safety video; delivery management. Add-ons: employee and contractor attendance, mobile and face access control, IP-camera security monitoring. Integrations: HID Global, parking, elevators, SSO. Customers have included EY, Mercedes-Benz and DLF. | W31, W32 |
| **Vizmo** (Smartice LLP, Bengaluru) | Kiosk self-check-in; host alerts; badge printing; blocklist; analytics. Also desks, rooms, meals, tenants, attendance ("Engage") and digital registers. Integrations: Google Workspace, Slack, Azure AD, WhatsApp, SAML. 130+ clients, 400+ locations, 5M+ check-ins. | W33 |
| **VAMS Global** (Mumbai) | Visitor and contractor management; turnstile integration; two-factor authentication; expiring passes; material movement with AI capture of invoices and delivery challans; parcels; emergency notifications; tenant onboarding. 400+ customers, 1,330+ sites, 14+ countries (Tata Motors, ICICI, Axis). | W34 |
| **Matrix COSEC VMS** (Vadodara) | Pre-registration from employee self-service; camera capture at entry; ID verification; time-based zone access; host and security clearance; live dashboard; recurring visits and bulk invites. Desktop, web and mobile, on-premises or cloud. Matrix also makes **SATATYA** cameras, NVRs and video-management software. | W35 |
| **Spintly** (Goa) | Smartphone BLE and NFC access, remote unlock, visitor management, time and attendance, fire-alarm unlock, and an API/SDK for HRMS integration. Raised $8M. | W36 |

**The gap.** None of these VMS pages mentions payroll or statutory HR, and KEKA has no VMS. In the sources reviewed, no vendor unifies HRMS, VMS and camera analytics.

---

## G. 15 highest-value opportunities for BOSS HR

1. **One platform for HRMS, VMS and access control.**
   - Employees, contractors and visitors share one identity, one face template and one audit trail.
   - KEKA has no VMS, and none of the five Indian VMS vendors reviewed shows payroll or statutory HR (F).
2. **Camera-based attendance and site analytics.**
   - Use existing CCTV for face-verified punches, headcount and occupancy, and contractor man-days that feed payroll.
   - KEKA covers this only with a tablet Kiosk and offers no video analytics (F; TD p.35).
3. **Field attendance that works.**
   - Accurate geofencing, an offline punch queue with signed timestamps, low battery drain and spoof detection.
   - This is KEKA's most criticised feature (D5).
4. **Biometric and CCTV integration without an on-site Windows box.**
   - Provide a cloud agent or SFTP route, a certified device list and near-real-time sync.
   - Users report biometric lag of 2-3 days, and KEKA requires AnyDesk access to an on-site Windows host (D6).
5. **A general workflow and rules builder.**
   - Any approval chain, conditional routing, delegation while the approver is on leave, and editable time windows (for example for comp-off).
   - Customisation is complaint #1, with 224 mentions (D1).
6. **Cross-module report builder plus open data.**
   - Custom fields usable in reports, a drag-and-drop builder, a BI connector and a full-tenant export in every tier (D3, D13).
7. **Simple, fair pricing for small teams.**
   - Small-team pricing, a published setup fee, a self-serve trial, prorated refunds, and no tier gate on SSO, geofencing or basic performance.
   - Today a 25-person team pays ₹400 per employee per month, and KEKA's packaging changes month to month (C; D9).
8. **Reachable support during the payroll window.**
   - Extended hours at month-end, phone calls without a cap, and tickets whose SLA the customer can see (D2).
9. **Guaranteed go-live.**
   - A parallel payroll run, mid-year migration for year-to-date tax, an interactive import that fixes errors in-app, and a dedicated implementation owner.
   - Target fewer than 30 days, against KEKA's 2-month G2 average (D7, D8).
10. **A payroll trust layer available now.**
    - Variance checks before a run, explanations for each employee's changes, Payment of Bonus Act and minimum-wage checks, POSH, named bank-file templates and a payout feature that is generally available.
    - KEKA's payroll AI is "coming soon" and its payouts are in beta (D8; A2; W2).
11. **Enterprise identity and security.**
    - SAML and SCIM; authenticator-app and hardware-key 2FA that can be enforced org-wide; audit of role, SSO and API-key changes; signed webhooks; India data residency (D12).
12. **Fast at scale.**
    - Published performance budgets, no forced logouts, and status shown per tenant (D4, D11).
13. **A full-parity mobile app.**
    - Manager and light admin actions, a smaller app (KEKA's iOS app is 285.7 MB) and offline use (D5; A11).
14. **Multi-entity done properly.**
    - Hard data separation between entities, audit and reports filtered by entity, group-level consolidation, and leave plans assigned automatically by entity, location or grade (TD p.19, p.23, p.43).
15. **AI that is live and governed.**
    - Copilot actions with user confirmation, a documented AI opt-out and data-processing disclosure, anomaly flags in payroll and attendance from day one, and AI for VMS such as watchlist and occupancy.
    - KEKA's AI governance is undocumented in its help centre, and most of its payroll and engagement AI is marked "coming soon" (A12; TD p.63; W2).

**What BOSS HR must also match (E):**
- KEKA-level ease of use (G2 9.1).
- Indian statutory payroll depth (PF, ESI, PT, LWF, TDS forms).
- A 4.7-rated self-service mobile app.
- Leave and calibration configuration depth.

---

## Web sources (seen 18 Oct 2026 unless dated)
- W1 https://www.keka.com/pricing
- W2 https://www.keka.com/keka-ai
- W3 https://www.keka.com/
- W4 https://www.keka.com/workforce-management-software
- W5 https://www.keka.com/payroll-software
- W6 https://www.keka.com/helpdesk
- W7 https://www.keka.com/hiring-software
- W10 https://www.keka.com/learning-management-system
- W11 https://www.keka.com/people-os
- W12 https://www.keka.com/managed-services
- W13 https://www.keka.com/marketplace
- W14 https://apps.apple.com/in/app/keka-hr/id1448024119
- W15 https://help.keka.com/hc/en-us/articles/39946758284689-Using-the-dashboard-Widgets-Posts-and-Interaction-Made-Simple (excerpt)
- W16 https://help.keka.com/hc/en-us/articles/39946818139025-Managing-Your-Leave ; https://help.keka.com/hc/en-us/articles/39946848733329--Managing-your-expenses-on-Keka (excerpt)
- W17 https://docs.keka.com/faq/time-attendance/ (excerpt: "Me → Attendance", "My Team >> Attendance", mobile "Home screen … Me tab")
- W18 https://help.keka.com/hc/en-us/sections/39012855174417-Inbox ; https://help.keka.com/admin/knowledge/managing-requests-and-notifications-using-inbox-in-keka-mobile-app (excerpt)
- W19 Customer's Keka employee handbook, created Dec 2020: https://www.mrdcw.edu.in/NAACDocument/20240603113552-20240528182545-KEKA%20ERP%20document.pdf
- W20 https://www.softwaresuggest.com/keka ; https://www.softwaresuggest.com/keka/reviews
- W21 https://www.techjockey.com/reviews/keka-hris
- W22 https://www.capterra.com/p/149253/Keka/reviews/ (excerpt)
- W23 https://www.gartner.com/reviews/market/cloud-hcm-suites-for-regional-and-or-sub-1000-employee-enterprises/vendor/keka (excerpt)
- W24 https://www.hr.software/reviews/keka (updated 15 Sep 2026)
- W25 https://www.selectsoftwarereviews.com/reviews/keka (published 27 Jan 2026)
- W27 https://pingoru.io/providers/keka/outage-history (excerpt)
- W28 https://hrone.cloud/blog/switching-from-keka-hrms/ (competitor)
- W30 https://viasocket.com/integrations/keka/envoy ; https://viasocket.com/integrations/keka/visualvisitor
- W31 https://www.getveris.com/visitor-management-system
- W32 https://www.businesstoday.in/amp/magazine/the-buzz/story/veris-visitor-management-on-the-cloud-103948-2018-04-30
- W33 https://www.vizmo.in/
- W34 https://www.vamsglobal.com/
- W35 https://www.matrixcomsec.com/solution/visitor-management-solution/
- W36 https://spintly.com/software-product/ ; https://inc42.com/buzz/spintly-raises-8-mn-to-scale-keyless-entry-offerings
- W37 https://itforsme.in/best/biometric-attendance-system-india (excerpt: Truein–Keka integration)
- W41 https://play.google.com/store/apps/details?id=com.keka.kiosk (excerpt)
- W42 https://www.g2.com/products/keka/reviews (excerpt)
- W43 https://apps.apple.com/in/app/keka-hr/id1448024119?see-all=reviews ; https://play.google.com/store/apps/details?id=com.keka.xhr (excerpts)
- W44 https://help.keka.com/hc/en-us/articles/39946767085329-Using-Announcements-to-Engage-Your-Employees (excerpt: "Engage section from the left menu")
