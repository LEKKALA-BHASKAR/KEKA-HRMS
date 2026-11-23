/**
 * Staffing end to end, through the real actions, pages and public links:
 * - who may do what: an employee sees nothing, a recruiter recruits but
 *   cannot approve or invoice, a manager approves; nobody approves their own
 *   placement or rate change;
 * - client contacts, job orders (and their checks), recommendations ranked
 *   by fit, submissions and their stage rules;
 * - placements: approver contact required, no double-booking, credentials
 *   (missing, unverified, expired) block approval, a low margin needs an
 *   explicit yes, the job order fills when its openings are met;
 * - weekly time: validation, overtime maths, the client's one-time approval
 *   link (works once, rejects need a reason), the temp's own link;
 * - rate changes: not over submitted weeks, decided by someone else, the new
 *   rate applies from its date and re-prices open weeks;
 * - invoices: regular and overtime lines that add up, GST, no double
 *   billing, void and re-bill, paid; permanent fees billed once;
 * - the daily job: start, end, one "ending soon" alert; the desk's metrics;
 * - nothing crosses from one company to another.
 * Everything created is removed at the end.
 */
import { signInAs, formData as fd, check, section, report } from "./_test-bootstrap";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const TAG = "Smoke Staffing";
const CAND = "@smoke-staffing.example";
const DAY = 86_400_000;

async function denied(fn: () => Promise<unknown>) {
  try { await fn(); return false; } catch (e) { return /HTTP_ERROR_FALLBACK;40[34]/.test((e as { digest?: string }).digest ?? ""); }
}
async function redirected(fn: () => Promise<unknown>): Promise<string | null> {
  try { await fn(); return null; } catch (e) {
    const d = (e as { digest?: string }).digest ?? "";
    if (!d.startsWith("NEXT_REDIRECT")) throw e;
    return d.split(";")[2] ?? null;
  }
}
const ymd = (d: Date) => d.toISOString().slice(0, 10);
/** Does a rendered server-component tree mention this text anywhere? */
function mentions(tree: unknown, text: string): boolean {
  const seen = new Set<unknown>();
  const walk = (n: unknown): boolean => {
    if (n === null || n === undefined || seen.has(n)) return false;
    if (typeof n === "string" || typeof n === "number") return String(n).includes(text);
    if (typeof n !== "object") return false;
    seen.add(n);
    if (Array.isArray(n)) return n.some(walk);
    const o = n as { props?: unknown };
    return o.props !== undefined ? walk(o.props) : Object.values(n as Record<string, unknown>).some(walk);
  };
  return walk(tree);
}

async function main() {
  (globalThis as { React?: unknown }).React = await import("react");
  const act = await import("../apps/web/src/app/actions/staffing");
  const linkAct = await import("../apps/web/src/app/timesheet-approval/[token]/actions");
  const tempAct = await import("../apps/web/src/app/temp-time/[token]/actions");
  const pages = {
    dash: await import("../apps/web/src/app/(app)/staffing/page"),
    jobs: await import("../apps/web/src/app/(app)/staffing/job-orders/page"),
    job: await import("../apps/web/src/app/(app)/staffing/job-orders/[id]/page"),
    newJob: await import("../apps/web/src/app/(app)/staffing/job-orders/new/page"),
    placements: await import("../apps/web/src/app/(app)/staffing/placements/page"),
    placement: await import("../apps/web/src/app/(app)/staffing/placements/[id]/page"),
    sheets: await import("../apps/web/src/app/(app)/staffing/timesheets/page"),
    invoices: await import("../apps/web/src/app/(app)/staffing/invoices/page"),
    invoice: await import("../apps/web/src/app/(app)/staffing/invoices/[id]/page"),
    clients: await import("../apps/web/src/app/(app)/staffing/clients/page"),
    redeploy: await import("../apps/web/src/app/(app)/staffing/redeployment/page"),
    settings: await import("../apps/web/src/app/(app)/staffing/settings/page"),
    approval: await import("../apps/web/src/app/timesheet-approval/[token]/page"),
    temp: await import("../apps/web/src/app/temp-time/[token]/page"),
  };
  const svc = await import("@keka/services");
  const { buildNav } = await import("../apps/web/src/lib/nav");
  const { viewerForUser } = await import("../apps/web/src/lib/context");

  const tenant = await prisma.tenant.findUniqueOrThrow({ where: { subdomain: "acme" } });
  const tenantId = tenant.id;
  const user = (email: string) => prisma.user.findFirstOrThrow({ where: { tenantId, email } });
  const [vikram, meera, arjun, ananya] = await Promise.all([user("vikram.menon@acme.test"), user("meera.krishnan@acme.test"), user("arjun.nair@acme.test"), user("ananya.ghosh@acme.test")]);
  const role = (key: string) => prisma.role.findFirstOrThrow({ where: { tenantId, key } });
  const [managerRole, recruiterRole] = await Promise.all([role("STAFFING_MANAGER"), role("STAFFING_RECRUITER")]);
  const settingsBefore = await svc.staffingSettings(tenantId);
  const since = new Date();

  // Clean any earlier run, then the cast: a client, its contacts, candidates.
  const cleanup = async () => {
    const clients = await prisma.client.findMany({ where: { name: { startsWith: TAG } }, select: { id: true } });
    await prisma.staffingInvoice.deleteMany({ where: { clientId: { in: clients.map((c) => c.id) } } });
    await prisma.client.deleteMany({ where: { id: { in: clients.map((c) => c.id) } } });
    await prisma.candidate.deleteMany({ where: { email: { endsWith: CAND } } });
    await prisma.userRoleAssignment.deleteMany({ where: { grantNote: TAG } });
    await prisma.tenant.deleteMany({ where: { subdomain: "staffing-rival-smoke" } });
  };
  await cleanup();
  const grants = await prisma.userRoleAssignment.createMany({ data: [
    { userId: arjun.id, roleId: managerRole.id, grantNote: TAG },
    { userId: ananya.id, roleId: recruiterRole.id, grantNote: TAG },
  ] });
  const client = await prisma.client.create({ data: { tenantId, name: `${TAG} Client`, city: "Chennai", gstin: "33ABCDE1234F1Z5" } });
  const client2 = await prisma.client.create({ data: { tenantId, name: `${TAG} Other Client` } });
  const cand = (first: string, extra: { skills: string[]; city: string; exp: number }) => prisma.candidate.create({ data: { tenantId, firstName: first, lastName: "Smoke", email: `${first.toLowerCase()}${CAND}`, skills: extra.skills, city: extra.city, totalExperienceYears: extra.exp, source: "AGENCY" } });
  const ravi = await cand("Ravi", { skills: ["Forklift", "Inventory", "Picking"], city: "Chennai", exp: 4 });
  const sita = await cand("Sita", { skills: ["Packing"], city: "Delhi", exp: 1 });
  const hari = await cand("Hari", { skills: ["IFRS", "SAP FICO"], city: "Chennai", exp: 10 });

  const rival = await prisma.tenant.create({ data: { subdomain: "staffing-rival-smoke", name: "Staffing Rival" } });
  const rivalClient = await prisma.client.create({ data: { tenantId: rival.id, name: "Rival client" } });
  const rivalJob = await svc.createJobOrder(rival.id, { clientId: rivalClient.id, title: "Rival job", type: "TEMP", openings: 1, isRemote: false, skills: [], rateUnit: "HOUR", requiredCredentials: [] }, { userId: null });

  console.log("\nStaffing\n" + "=".repeat(72));
  try {
    // -------------------------------------------------------------------------------------
    section("Who may do what");
    await signInAs("meera.krishnan@acme.test");
    check("An employee cannot open the staffing desk", await denied(() => pages.dash.default()));
    check("…or create a job order", (await act.createJobOrderAction({}, fd({ clientId: client.id, title: "x", type: "TEMP", openings: 1, rateUnit: "HOUR" }))).ok === false);
    const meeraNav = buildNav((await viewerForUser(meera.id))!, { approvals: 0, leave: 0, attendance: 0, exits: 0, runs: 0, documents: 0, acks: 0, sheets: 0, notifications: 0 }, { hasExit: false, managesProject: false });
    check("…and has no Staffing menu", !meeraNav.some((s) => s.key === "staffing"));
    const vikNav = buildNav((await viewerForUser(vikram.id))!, { approvals: 0, leave: 0, attendance: 0, exits: 0, runs: 0, documents: 0, acks: 0, sheets: 0, notifications: 0 }, { hasExit: false, managesProject: false });
    const staffingTabs = vikNav.find((s) => s.key === "staffing")?.tabs.map((t) => t.label) ?? [];
    check("An admin has the Staffing menu with its pages", ["Dashboard", "Job Orders", "Placements", "Timesheets", "Redeployment", "Clients & Contacts", "Client Invoices", "Settings"].every((l) => staffingTabs.includes(l)), staffingTabs.join(", "));
    await signInAs("ananya.ghosh@acme.test");
    const recNav = buildNav((await viewerForUser(ananya.id))!, { approvals: 0, leave: 0, attendance: 0, exits: 0, runs: 0, documents: 0, acks: 0, sheets: 0, notifications: 0 }, { hasExit: false, managesProject: false });
    const recTabs = recNav.find((s) => s.key === "staffing")?.tabs.map((t) => t.label) ?? [];
    check("A recruiter sees the desk but not invoices or settings", recTabs.includes("Job Orders") && !recTabs.includes("Client Invoices") && !recTabs.includes("Settings"), recTabs.join(", "));
    check("A recruiter cannot open client invoices", await denied(() => pages.invoices.default()));

    // -------------------------------------------------------------------------------------
    section("Client contacts");
    const noEmail = await act.saveContactAction({}, fd({ clientId: client.id, name: "Approver", isTimesheetApprover: true }));
    check("A timesheet approver needs an email", noEmail.ok === false && /email/i.test(noEmail.message ?? ""), noEmail.message);
    check("A bad email is refused", (await act.saveContactAction({}, fd({ clientId: client.id, name: "X", email: "not-an-email" }))).ok === false);
    check("A recruiter adds a hiring manager", (await act.saveContactAction({}, fd({ clientId: client.id, name: "Hema Manager", email: "hema@smoke-client.example", isHiringManager: true }))).ok === true);
    check("…and a timesheet approver", (await act.saveContactAction({}, fd({ clientId: client.id, name: "Tarun Approver", email: "tarun@smoke-client.example", isTimesheetApprover: true }))).ok === true);
    const approverContact = await prisma.clientContact.findFirstOrThrow({ where: { clientId: client.id, name: "Tarun Approver" } });
    const hm = await prisma.clientContact.findFirstOrThrow({ where: { clientId: client.id, name: "Hema Manager" } });
    const otherContact = await prisma.clientContact.create({ data: { tenantId, clientId: client2.id, name: "Other approver", email: "o@smoke-client.example", isTimesheetApprover: true } });

    // -------------------------------------------------------------------------------------
    section("Job orders and matching");
    const permNoSalary = await act.createJobOrderAction({}, fd({ clientId: client.id, title: "Finance head", type: "PERMANENT", openings: 1, rateUnit: "HOUR" }));
    check("A permanent order needs salary and fee", permNoSalary.ok === false && /salary/i.test(permNoSalary.message ?? ""), permNoSalary.message);
    check("Experience range must make sense", (await act.createJobOrderAction({}, fd({ clientId: client.id, title: "x", type: "TEMP", openings: 1, rateUnit: "HOUR", minExperience: 5, maxExperience: 2 }))).ok === false);
    check("A contact from another client is refused", (await act.createJobOrderAction({}, fd({ clientId: client.id, contactId: otherContact.id, title: "x", type: "TEMP", openings: 1, rateUnit: "HOUR" }))).ok === false);
    const start = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate()) - 21 * DAY);
    const startMonday = svc.staffWeekStart(start);
    const to = await redirected(() => act.createJobOrderAction({}, fd({
      clientId: client.id, contactId: hm.id, title: `${TAG} warehouse temps`, description: "smoke", type: "TEMP", openings: 2, city: "Chennai",
      skills: "Forklift, Inventory, Picking", requiredCredentials: "Police verification", minExperience: 1, maxExperience: 6, rateUnit: "HOUR",
      payRate: 200, billRate: 300, startDate: ymd(start), endDate: ymd(new Date(start.getTime() + 60 * DAY)),
    })));
    const jobId = to?.match(/job-orders\/([^?]+)/)?.[1] ?? "";
    const job = await prisma.staffingJobOrder.findFirstOrThrow({ where: { id: jobId, tenantId } });
    check("A job order is created with a number and opened", /^JO-\d{4}$/.test(job.number) && job.status === "OPEN", `${to} ${job.number}`);
    const recs = await svc.recommendCandidates(tenantId, job.id, 50);
    const rRavi = recs.find((r) => r.candidateId === ravi.id), rSita = recs.find((r) => r.candidateId === sita.id);
    check("The best-fitting candidate is recommended above a weak fit", !!rRavi && (!rSita || rRavi.score > rSita.score) && rRavi.score >= 90, `${rRavi?.score} vs ${rSita?.score}`);
    check("…with reasons and missing skills", (rRavi?.reasons.length ?? 0) > 0 && (rSita?.missingSkills.length ?? 1) > 0);
    const jobPage = await pages.job.default({ params: Promise.resolve({ id: job.id }), searchParams: Promise.resolve({}) });
    check("The job order page shows recommendations", mentions(jobPage, "Recommended candidates") && mentions(jobPage, "Ravi"));

    // -------------------------------------------------------------------------------------
    section("Submissions");
    check("A recruiter submits a candidate (scored)", /match \d+/.test((await act.submitCandidateAction({}, fd({ jobOrderId: job.id, candidateId: ravi.id }))).message ?? ""));
    const dup = await act.submitCandidateAction({}, fd({ jobOrderId: job.id, candidateId: ravi.id }));
    check("The same candidate cannot be submitted twice", dup.ok === false && /already/.test(dup.message ?? ""), dup.message);
    await act.submitCandidateAction({}, fd({ jobOrderId: job.id, candidateId: sita.id }));
    const subRavi = await prisma.staffingSubmission.findFirstOrThrow({ where: { jobOrderId: job.id, candidateId: ravi.id } });
    const subSita = await prisma.staffingSubmission.findFirstOrThrow({ where: { jobOrderId: job.id, candidateId: sita.id } });
    check("Rejecting needs a reason", (await act.moveSubmissionAction({}, fd({ id: subSita.id, status: "REJECTED" }))).ok === false);
    check("…and with one it is recorded", (await act.moveSubmissionAction({}, fd({ id: subSita.id, status: "REJECTED", reason: "Not enough experience" }))).ok === true);
    check("A rejected submission cannot move on", (await act.moveSubmissionAction({}, fd({ id: subSita.id, status: "OFFERED" }))).ok === false);
    check("A submission moves to interview, then offer", (await act.moveSubmissionAction({}, fd({ id: subRavi.id, status: "INTERVIEW" }))).ok && (await act.moveSubmissionAction({}, fd({ id: subRavi.id, status: "OFFERED" }))).ok);

    // -------------------------------------------------------------------------------------
    section("Placements, credentials and margin");
    const noApprover = await act.createPlacementAction({}, fd({ submissionId: subRavi.id, startDate: ymd(start), payRate: 200, billRate: 300 }));
    check("A temp placement needs a timesheet approver", noApprover.ok === false && /approv/i.test(noApprover.message ?? ""), noApprover.message);
    check("The approver must be at this client", (await act.createPlacementAction({}, fd({ submissionId: subRavi.id, startDate: ymd(start), payRate: 200, billRate: 300, approverContactId: otherContact.id }))).ok === false);
    check("A rejected submission cannot be placed", (await act.createPlacementAction({}, fd({ submissionId: subSita.id, startDate: ymd(start), payRate: 200, billRate: 300, approverContactId: approverContact.id }))).ok === false);
    // Low margin on purpose: pay 200, bill 240, burden 18% → cost 236, margin 1.67%.
    const pTo = await redirected(() => act.createPlacementAction({}, fd({ submissionId: subRavi.id, startDate: ymd(start), endDate: ymd(new Date(start.getTime() + 60 * DAY)), payRate: 200, billRate: 240, burdenPct: 18, approverContactId: approverContact.id, poNumber: "PO-SMOKE-1" })));
    const placementId = pTo?.match(/placements\/([^?]+)/)?.[1] ?? "";
    let pl = await prisma.staffingPlacement.findFirstOrThrow({ where: { id: placementId, tenantId } });
    check("A placement is created, pending, with its first rate", pl.status === "PENDING" && /^PL-\d{4}$/.test(pl.number) && (await prisma.staffingPlacementRate.count({ where: { placementId } })) === 1);
    check("The submission is marked placed", (await prisma.staffingSubmission.findUniqueOrThrow({ where: { id: subRavi.id } })).status === "PLACED");
    const sub2 = await svc.submitCandidate(tenantId, job.id, hari.id, null, { userId: vikram.id });
    if (sub2.ok) {
      const overlap = await svc.createPlacement(tenantId, { submissionId: sub2.id, startDate: start, endDate: new Date(start.getTime() + 10 * DAY), payRate: 200, billRate: 300, approverContactId: approverContact.id }, { userId: vikram.id });
      check("A second, separate placement is allowed for another temp", overlap.ok === true, overlap.ok ? "" : overlap.message);
      if (overlap.ok) await prisma.staffingPlacement.delete({ where: { id: overlap.id } });
      await prisma.staffingSubmission.update({ where: { id: sub2.id }, data: { status: "WITHDRAWN" } });
    }
    const sub3 = await svc.submitCandidate(tenantId, (await svc.createJobOrder(tenantId, { clientId: client.id, title: `${TAG} second order`, type: "TEMP", openings: 1, isRemote: false, skills: [], rateUnit: "HOUR", requiredCredentials: [] }, { userId: vikram.id }) as { id: string }).id, ravi.id, null, { userId: vikram.id });
    const doubleBook = sub3.ok ? await svc.createPlacement(tenantId, { submissionId: sub3.id, startDate: new Date(start.getTime() + 5 * DAY), payRate: 200, billRate: 300, approverContactId: approverContact.id }, { userId: vikram.id }) : { ok: false as const, message: "" };
    check("The same temp cannot be double-booked over the same dates", doubleBook.ok === false && /already on/.test(doubleBook.message), doubleBook.ok ? "" : doubleBook.message);

    await signInAs("ananya.ghosh@acme.test");
    check("A recruiter cannot approve a placement", (await act.approvePlacementAction({}, fd({ id: placementId }))).ok === false);
    const creator = (await prisma.staffingPlacement.findUniqueOrThrow({ where: { id: placementId } })).createdById;
    const own = await svc.approvePlacement(tenantId, placementId, { acceptLowMargin: true }, { userId: creator });
    check("Nobody approves a placement they created", creator === ananya.id && own.ok === false && /Someone else/.test(own.message), own.ok ? "" : own.message);
    await signInAs("arjun.nair@acme.test");
    const missing = await act.approvePlacementAction({}, fd({ id: placementId }));
    check("A missing credential blocks approval", missing.ok === false && /Police verification \(missing\)/.test(missing.message ?? ""), missing.message);
    await signInAs("ananya.ghosh@acme.test");
    check("A recruiter records the credential", (await act.addCredentialAction({}, fd({ candidateId: ravi.id, name: "police verification", expiresOn: ymd(new Date(Date.now() - 2 * DAY)) }))).ok === true);
    await signInAs("arjun.nair@acme.test");
    const unverified = await act.approvePlacementAction({}, fd({ id: placementId }));
    check("An unverified credential still blocks", /unverified/.test(unverified.message ?? ""), unverified.message);
    const credId = (await prisma.candidateCredential.findFirstOrThrow({ where: { candidateId: ravi.id } })).id;
    await act.verifyCredentialAction({}, fd({ id: credId }));
    const expired = await act.approvePlacementAction({}, fd({ id: placementId }));
    check("An expired credential blocks", /expired/.test(expired.message ?? ""), expired.message);
    await act.removeCredentialAction({}, fd({ id: credId }));
    await act.addCredentialAction({}, fd({ candidateId: ravi.id, name: "Police verification", expiresOn: ymd(new Date(Date.now() + 400 * DAY)) }));
    await act.verifyCredentialAction({}, fd({ id: (await prisma.candidateCredential.findFirstOrThrow({ where: { candidateId: ravi.id } })).id }));
    const low = await act.approvePlacementAction({}, fd({ id: placementId }));
    check("A margin under the floor needs an explicit yes", low.ok === false && /floor/.test(low.message ?? ""), low.message);
    check("…and with it the placement is approved (and active, as it has started)", (await act.approvePlacementAction({}, fd({ id: placementId, acceptLowMargin: true }))).ok === true);
    pl = await prisma.staffingPlacement.findFirstOrThrow({ where: { id: placementId } });
    check("…recorded as a low-margin acceptance", pl.status === "ACTIVE" && pl.lowMarginAccepted && !!pl.approvedAt);
    const view = await svc.placementView(tenantId, placementId);
    check("Economics: mark-up 40 (20%), cost 236, margin 4 (1.67%)", view?.economics?.markup === 40 && view.economics.markupPct === 20 && view.economics.costPerUnit === 236 && view.economics.marginPerUnit === 4 && view.economics.marginPct === 1.67, JSON.stringify(view?.economics));

    // -------------------------------------------------------------------------------------
    section("Weekly time and the client's approval");
    await signInAs("ananya.ghosh@acme.test");
    const w1 = ymd(startMonday);
    const daysOf = (arr: number[]) => Object.fromEntries(arr.map((v, i) => [`d${i}`, v]));
    check("More than 24 hours in a day is refused", (await act.saveTimesheetAction({}, fd({ placementId, weekStart: w1, ...daysOf([25, 0, 0, 0, 0, 0, 0]) }))).ok === false);
    const beforeStart = new Date(startMonday.getTime() - 7 * DAY);
    check("Time before the placement starts is refused", (await act.saveTimesheetAction({}, fd({ placementId, weekStart: ymd(beforeStart), ...daysOf([8, 0, 0, 0, 0, 0, 0]) }))).ok === false);
    // Week 1: days before the start (if any) must be zero; 52 hours inside the dates → 4 overtime.
    const firstDays = [0, 1, 2, 3, 4, 5, 6].map((i) => (new Date(startMonday.getTime() + i * DAY) < start ? 0 : 1));
    const plan = [12, 12, 12, 12, 4, 0, 0];
    const inside = firstDays.map((ok, i) => (ok ? plan[i] : 0));
    const week2 = ymd(new Date(startMonday.getTime() + 7 * DAY));
    const save = await act.saveTimesheetAction({}, fd({ placementId, weekStart: week2, ...daysOf([12, 12, 12, 12, 4, 0, 0]) }));
    const ts2 = await prisma.staffingTimesheet.findFirstOrThrow({ where: { placementId, weekStart: new Date(`${week2}T00:00:00Z`) } });
    check("A 52-hour week saves with 4 hours of overtime", save.ok === true && Number(ts2.units) === 52 && Number(ts2.overtimeUnits) === 4, save.message);
    // pay 48×200 + 4×400 = 11,200; bill 48×240 + 4×480 = 13,440; cost 11,200×1.18 = 13,216; spread 224
    check("…priced: pay ₹11,200, bill ₹13,440, spread ₹224", Number(ts2.payAmount) === 11200 && Number(ts2.billAmount) === 13440 && Number(ts2.spread) === 224, `${ts2.payAmount} ${ts2.billAmount} ${ts2.spread}`);
    const outboxBefore = await prisma.emailOutbox.count({ where: { tenantId, relatedType: "StaffingTimesheet" } });
    check("A recruiter sends it for the client's approval", (await act.submitTimesheetAction({}, fd({ id: ts2.id }))).ok === true);
    const sent = await prisma.staffingTimesheet.findUniqueOrThrow({ where: { id: ts2.id } });
    const mail = await prisma.emailOutbox.findFirst({ where: { tenantId, relatedType: "StaffingTimesheet", relatedId: ts2.id }, orderBy: { createdAt: "desc" } });
    check("The approver is emailed a one-time link", (await prisma.emailOutbox.count({ where: { tenantId, relatedType: "StaffingTimesheet" } })) === outboxBefore + 1 && mail?.toAddress === "tarun@smoke-client.example" && !!sent.approvalToken && mail.textBody.includes(sent.approvalToken!));
    check("A submitted week cannot be edited", (await act.saveTimesheetAction({}, fd({ placementId, weekStart: week2, ...daysOf([1, 0, 0, 0, 0, 0, 0]) }))).ok === false);
    const approvalPage = await pages.approval.default({ params: Promise.resolve({ token: sent.approvalToken! }) });
    check("The client's page shows the temp, the hours and the amount", mentions(approvalPage, "Ravi") && mentions(approvalPage, "₹13,440"));
    const bogus = await pages.approval.default({ params: Promise.resolve({ token: "x".repeat(32) }) });
    check("An unknown link shows nothing about anyone", mentions(bogus, "Link not active") && !mentions(bogus, "Ravi"));
    check("Rejecting from the link needs a reason", (await linkAct.decideTimesheetLinkAction({}, fd({ token: sent.approvalToken!, decision: "reject", name: "Tarun" }))).ok === false);
    check("The client approves from the link", (await linkAct.decideTimesheetLinkAction({}, fd({ token: sent.approvalToken!, decision: "approve", name: "Tarun A." }))).ok === true);
    const approved = await prisma.staffingTimesheet.findUniqueOrThrow({ where: { id: ts2.id } });
    check("…recorded with their name, and the link is spent", approved.status === "APPROVED" && approved.approvedByName === "Tarun A." && approved.approvalToken === null);
    check("The same link does not work twice", (await linkAct.decideTimesheetLinkAction({}, fd({ token: sent.approvalToken!, decision: "approve", name: "Tarun" }))).ok === false);
    // Week 1 (partial, inside the dates) rejected by the client, fixed and approved on behalf.
    if (inside.some((x) => x > 0)) {
      await act.saveTimesheetAction({}, fd({ placementId, weekStart: w1, ...daysOf(inside), andSubmit: "1" }));
      const t1 = await prisma.staffingTimesheet.findFirstOrThrow({ where: { placementId, weekStart: startMonday } });
      check("Save and submit in one step", t1.status === "SUBMITTED" && !!t1.approvalToken);
      await linkAct.decideTimesheetLinkAction({}, fd({ token: t1.approvalToken!, decision: "reject", name: "Tarun", reason: "Thursday was a holiday" }));
      check("A rejected week comes back with the reason", (await prisma.staffingTimesheet.findUniqueOrThrow({ where: { id: t1.id } })).rejectReason === "Thursday was a holiday");
      await act.saveTimesheetAction({}, fd({ placementId, weekStart: w1, ...daysOf(inside.map((x, i) => (i === 3 ? 0 : x))), andSubmit: "1" }));
      check("A recruiter cannot approve for the client", (await act.approveOnBehalfAction({}, fd({ id: t1.id, note: "phone" }))).ok === false);
      await signInAs("arjun.nair@acme.test");
      check("A manager can, with a note of how", (await act.approveOnBehalfAction({}, fd({ id: t1.id }))).ok === false && (await act.approveOnBehalfAction({}, fd({ id: t1.id, note: "Signed sheet received" }))).ok === true);
    }
    // The temp's own link.
    const tok = pl.tempToken!;
    const tempPage = await pages.temp.default({ params: Promise.resolve({ token: tok }) });
    check("The temp's own page greets them by name", mentions(tempPage, "Hi ") && mentions(tempPage, "Ravi"));
    const week3 = ymd(new Date(startMonday.getTime() + 14 * DAY));
    const tempSave = await tempAct.tempTimesheetAction({}, fd({ token: tok, weekStart: week3, ...daysOf([8, 8, 8, 8, 8, 0, 0]), andSubmit: "1" }));
    check("The temp enters and submits a week", tempSave.ok === true, tempSave.message);
    check("A wrong temp link does nothing", (await tempAct.tempTimesheetAction({}, fd({ token: "y".repeat(32), weekStart: week3, ...daysOf([8, 0, 0, 0, 0, 0, 0]) }))).ok === false);
    const t3 = await prisma.staffingTimesheet.findFirstOrThrow({ where: { placementId, weekStart: new Date(`${week3}T00:00:00Z`) } });
    await linkAct.decideTimesheetLinkAction({}, fd({ token: t3.approvalToken!, decision: "approve", name: "Tarun" }));

    // -------------------------------------------------------------------------------------
    section("Rate changes");
    await signInAs("ananya.ghosh@acme.test");
    const tooEarly = await act.requestChangeAction({}, fd({ placementId, effectiveFrom: week2, newPayRate: 220, newBillRate: 320, reason: "Review" }));
    check("A rate change cannot reach back over submitted weeks", tooEarly.ok === false && /already submitted/.test(tooEarly.message ?? ""), tooEarly.message);
    const week4 = ymd(new Date(startMonday.getTime() + 21 * DAY));
    // A draft for week 4 at the old rate, re-priced when the change is approved.
    await act.saveTimesheetAction({}, fd({ placementId, weekStart: week4, ...daysOf([8, 8, 0, 0, 0, 0, 0]) }));
    check("A recruiter requests a change from week 4", (await act.requestChangeAction({}, fd({ placementId, effectiveFrom: week4, newPayRate: 220, newBillRate: 330, reason: "Annual review" }))).ok === true);
    check("Only one change waits at a time", (await act.requestChangeAction({}, fd({ placementId, effectiveFrom: week4, newBillRate: 340, reason: "again" }))).ok === false);
    const change = await prisma.staffingChangeRequest.findFirstOrThrow({ where: { placementId, status: "PENDING" } });
    check("The requester cannot decide it", (await svc.decideChange(tenantId, change.id, true, null, { userId: ananya.id })).ok === false);
    await signInAs("arjun.nair@acme.test");
    check("A manager approves it", (await act.decideChangeAction({}, fd({ id: change.id, decision: "approve" }))).ok === true);
    const rates = await prisma.staffingPlacementRate.findMany({ where: { placementId }, orderBy: { effectiveFrom: "asc" } });
    check("The new rate applies from its date; the old one stays for earlier weeks", rates.length === 2 && Number(rates[1].payRate) === 220 && ymd(rates[1].effectiveFrom) === week4 && Number(rates[0].payRate) === 200);
    const t4 = await prisma.staffingTimesheet.findFirstOrThrow({ where: { placementId, weekStart: new Date(`${week4}T00:00:00Z`) } });
    check("The open week from that date is re-priced (16 h × ₹330 = ₹5,280)", Number(t4.billRate) === 330 && Number(t4.billAmount) === 5280, `${t4.billRate} ${t4.billAmount}`);
    check("Approved weeks keep the rate they were approved at", Number((await prisma.staffingTimesheet.findUniqueOrThrow({ where: { id: ts2.id } })).billRate) === 240);

    // -------------------------------------------------------------------------------------
    section("Invoices");
    await signInAs("ananya.ghosh@acme.test");
    check("A recruiter cannot invoice", (await act.createInvoiceAction({}, fd({ clientId: client.id, periodFrom: ymd(start), periodTo: ymd(new Date()) }))).ok === false);
    await signInAs("arjun.nair@acme.test");
    const approvedSheets = await prisma.staffingTimesheet.findMany({ where: { placementId, status: "APPROVED" } });
    const expected = approvedSheets.reduce((a, t) => a + Number(t.billAmount), 0);
    const preview = await svc.invoicePreview(tenantId, client.id, startMonday, new Date(), null);
    check("The preview covers every approved week, overtime on its own line", Math.abs(preview.subtotal - expected) < 0.01 && preview.lines.some((l) => /overtime/.test(l.description)) && preview.lines.every((l) => Math.abs(l.quantity * l.rate - l.amount) < 0.02), `${preview.subtotal} vs ${expected}`);
    check("Wrong PO finds nothing", (await svc.invoicePreview(tenantId, client.id, startMonday, new Date(), "NO-SUCH-PO")).lines.length === 0);
    const invTo = await redirected(() => act.createInvoiceAction({}, fd({ clientId: client.id, periodFrom: ymd(startMonday), periodTo: ymd(new Date()), poNumber: "PO-SMOKE-1" })));
    const invoiceId = invTo?.match(/invoices\/([^?]+)/)?.[1] ?? "";
    const inv = await prisma.staffingInvoice.findFirstOrThrow({ where: { id: invoiceId, tenantId }, include: { lines: true } });
    check("An invoice is issued with GST at 18%", inv.status === "ISSUED" && Math.abs(Number(inv.subtotal) - expected) < 0.01 && Math.abs(Number(inv.taxAmount) - Math.round(expected * 18) / 100) < 0.02 && Math.abs(Number(inv.total) - Number(inv.subtotal) - Number(inv.taxAmount)) < 0.01, `${inv.subtotal} ${inv.taxAmount} ${inv.total}`);
    check("Its weeks are marked invoiced", (await prisma.staffingTimesheet.count({ where: { invoiceId, status: "INVOICED" } })) === approvedSheets.length);
    const again = await act.createInvoiceAction({}, fd({ clientId: client.id, periodFrom: ymd(startMonday), periodTo: ymd(new Date()) }));
    check("Nothing is billed twice", again.ok === false && /Nothing approved/.test(again.message ?? ""), again.message);
    check("Voiding returns the weeks to approved", (await act.voidInvoiceAction({}, fd({ id: invoiceId }))).ok === true && (await prisma.staffingTimesheet.count({ where: { placementId, status: "APPROVED", invoiceId: null } })) === approvedSheets.length);
    check("A void invoice cannot be paid", (await act.invoicePaidAction({}, fd({ id: invoiceId }))).ok === false);
    const inv2To = await redirected(() => act.createInvoiceAction({}, fd({ clientId: client.id, periodFrom: ymd(startMonday), periodTo: ymd(new Date()) })));
    const inv2 = inv2To?.match(/invoices\/([^?]+)/)?.[1] ?? "";
    check("…so they can be billed again, and paid", !!inv2 && (await act.invoicePaidAction({}, fd({ id: inv2 }))).ok === true && (await prisma.staffingInvoice.findUniqueOrThrow({ where: { id: inv2 } })).status === "PAID");
    const settings = await svc.staffingSettings(tenantId);
    check("Invoice numbers follow the prefix", /^[A-Z0-9]+-\d{4}$/.test(inv.number) && inv.number.startsWith(settings.invoicePrefix));
    // A permanent placement's fee, billed once.
    const permJob = await svc.createJobOrder(tenantId, { clientId: client.id, title: `${TAG} finance head`, type: "PERMANENT", openings: 1, isRemote: false, skills: ["IFRS"], rateUnit: "HOUR", salary: 1_800_000, feePct: 10, requiredCredentials: [] }, { userId: vikram.id });
    const permSub = permJob.ok ? await svc.submitCandidate(tenantId, permJob.id, hari.id, null, { userId: vikram.id }) : null;
    const permPl = permSub?.ok ? await svc.createPlacement(tenantId, { submissionId: permSub.id, startDate: new Date() }, { userId: vikram.id }) : null;
    if (permPl?.ok) await svc.approvePlacement(tenantId, permPl.id, { acceptLowMargin: false }, { userId: arjun.id });
    const feeInv = await svc.createInvoice(tenantId, client.id, new Date(Date.now() - DAY), new Date(Date.now() + DAY), null, { userId: arjun.id });
    const feeLines = feeInv.ok ? await prisma.staffingInvoiceLine.findMany({ where: { invoiceId: feeInv.id } }) : [];
    check("A permanent placement bills its fee (10% of ₹18,00,000 = ₹1,80,000)", feeLines.some((l) => !!l.placementId && Number(l.amount) === 180000), feeInv.ok ? "" : feeInv.message);
    check("…once only", (await svc.invoicePreview(tenantId, client.id, new Date(Date.now() - DAY), new Date(Date.now() + DAY), null)).lines.every((l) => !l.placementId));

    // -------------------------------------------------------------------------------------
    section("Ending, redeployment and the desk's numbers");
    await signInAs("ananya.ghosh@acme.test");
    const endSoon = new Date(Date.now() + 10 * DAY);
    check("A recruiter sets the end date", (await act.endPlacementAction({}, fd({ id: placementId, endDate: ymd(endSoon), reason: "Peak season over" }))).ok === true);
    const notesBefore = await prisma.notification.count({ where: { tenantId, kind: "STAFFING", title: { startsWith: "Assignment ending" } } });
    const only = { placementIds: [placementId] };
    const run1 = await svc.runStaffingDaily(tenantId, new Date(), only);
    const run2 = await svc.runStaffingDaily(tenantId, new Date(), only);
    const notesAfter = await prisma.notification.count({ where: { tenantId, kind: "STAFFING", title: { startsWith: "Assignment ending" } } });
    check("The daily job alerts the recruiter once about an assignment ending soon", run1.alerted === 1 && run2.alerted === 0 && notesAfter > notesBefore, JSON.stringify({ run1, run2 }));
    const list = await svc.endingSoonList(tenantId);
    check("…and it is on the redeployment list", list.some((p) => p.id === placementId));
    check("A day past the end, the placement ends and the temp's link stops", (await svc.runStaffingDaily(tenantId, new Date(endSoon.getTime() + 2 * DAY), only)).ended === 1 && (await prisma.staffingPlacement.findUniqueOrThrow({ where: { id: placementId } })).status === "ENDED" && (await svc.placementForTemp(tok)) === null);
    const m = await svc.staffingMetrics(tenantId, new Date(startMonday.getTime() - DAY), new Date());
    check("The desk's billed total includes this placement's approved time", m.billed >= expected - 0.01, `${m.billed} ≥ ${expected}`);
    check("Commission is split between recruiter and account manager", m.commissions.length > 0);

    // -------------------------------------------------------------------------------------
    section("Pages");
    await signInAs("vikram.menon@acme.test");
    for (const [name, run] of [
      ["Dashboard", () => pages.dash.default()],
      ["Job orders", () => pages.jobs.default({ searchParams: Promise.resolve({}) })],
      ["New job order", () => pages.newJob.default()],
      ["Placements", () => pages.placements.default({ searchParams: Promise.resolve({}) })],
      ["Placement", () => pages.placement.default({ params: Promise.resolve({ id: placementId }), searchParams: Promise.resolve({}) })],
      ["Timesheets", () => pages.sheets.default({ searchParams: Promise.resolve({ status: "APPROVED" }) })],
      ["Invoices", () => pages.invoices.default()],
      ["Invoice", () => pages.invoice.default({ params: Promise.resolve({ id: inv2 }), searchParams: Promise.resolve({}) })],
      ["Clients", () => pages.clients.default({ searchParams: Promise.resolve({ client: client.id }) })],
      ["Redeployment", () => pages.redeploy.default()],
      ["Settings", () => pages.settings.default()],
    ] as Array<[string, () => Promise<unknown>]>) {
      let ok = true, err = "";
      try { await run(); } catch (e) { ok = false; err = (e as Error).message?.slice(0, 160); }
      check(`${name} opens`, ok, err);
    }
    check("Settings refuse nonsense", (await act.saveStaffingSettingsAction({}, fd({ defaultBurdenPct: 18, otAfterHours: 48, otPayMultiplier: 9, otBillMultiplier: 2, commissionPct: 10, recruiterSplitPct: 50, invoiceTaxPct: 18, invoicePrefix: "STF", redeployWindowDays: 42, approvalLinkDays: 14, minMarginPct: 10 }))).ok === false);

    // -------------------------------------------------------------------------------------
    section("Company isolation");
    check("Another company's job order is not found", await denied(() => pages.job.default({ params: Promise.resolve({ id: rivalJob.ok ? rivalJob.id : "x" }), searchParams: Promise.resolve({}) })));
    check("…and cannot be submitted to", (await act.submitCandidateAction({}, fd({ jobOrderId: rivalJob.ok ? rivalJob.id : "x", candidateId: ravi.id }))).ok === false);
    check("A client from another company cannot get a contact", (await act.saveContactAction({}, fd({ clientId: rivalClient.id, name: "Spy" }))).ok === false);
    check("Its rates are not invoiced to us", (await svc.invoicePreview(tenantId, rivalClient.id, new Date(0), new Date(), null)).lines.length === 0);
    check("Every change was audited under Staffing", (await prisma.auditLog.count({ where: { tenantId, module: "STAFFING", createdAt: { gte: since } } })) >= 25);
  } finally {
    await prisma.notification.deleteMany({ where: { tenantId, kind: "STAFFING", createdAt: { gte: since } } });
    await prisma.emailOutbox.deleteMany({ where: { tenantId, relatedType: "StaffingTimesheet", createdAt: { gte: since } } });
    await cleanup();
    await prisma.staffingSettings.update({ where: { tenantId }, data: { nextJobNo: settingsBefore.nextJobNo + 0, nextPlacementNo: settingsBefore.nextPlacementNo, nextInvoiceNo: settingsBefore.nextInvoiceNo } }).catch(() => {});
    void grants;
    await prisma.$disconnect();
  }
  report("staffing");
}

main().catch((e) => { console.error(e); process.exit(1); });
