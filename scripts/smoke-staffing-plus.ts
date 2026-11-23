/**
 * Staffing extras (Bullhorn): NPS surveys after assignments end, credential
 * expiry alerts, adding candidates from a CV, client relationship health,
 * and text messaging with STOP / START and the inbound webhook. Uses the
 * demo staffing desk (seed-demo-staffing) and removes everything it adds.
 */
import { signInAs, formData as fd, check, section, report } from "./_test-bootstrap";
import { PrismaClient } from "@prisma/client";
import { NextRequest } from "next/server";

const prisma = new PrismaClient();
const CAND = "@smoke-staffing-plus.example";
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
  const svc = await import("@keka/services");
  const act = await import("../apps/web/src/app/actions/staffing");
  const npsAct = await import("../apps/web/src/app/nps/[token]/actions");
  const smsRoute = await import("../apps/web/src/app/api/v1/sms/inbound/route");
  const pages = {
    nps: (await import("../apps/web/src/app/nps/[token]/page")).default,
    messages: (await import("../apps/web/src/app/(app)/staffing/messages/page")).default,
    cv: (await import("../apps/web/src/app/(app)/staffing/add-from-cv/page")).default,
    clients: (await import("../apps/web/src/app/(app)/staffing/clients/page")).default,
    dash: (await import("../apps/web/src/app/(app)/staffing/page")).default,
  };
  const tenant = await prisma.tenant.findUniqueOrThrow({ where: { subdomain: "acme" } });
  const t = tenant.id;
  const since = new Date();
  const ended = await prisma.staffingPlacement.findFirst({ where: { tenantId: t, status: "ENDED", type: { not: "PERMANENT" }, endDate: { gte: new Date(Date.now() - 14 * DAY) }, approverContactId: { not: null } }, include: { candidate: true, approverContact: true } });
  const active = await prisma.staffingPlacement.findFirst({ where: { tenantId: t, status: "ACTIVE", type: "TEMP" }, include: { candidate: true } });
  if (!ended || !active) throw new Error("Run scripts/seed-demo-staffing.ts first (needs an ended and an active temp placement).");
  const jobOrder = await prisma.staffingJobOrder.findFirstOrThrow({ where: { tenantId: t, status: "OPEN" } });
  const phone = svc.normaliseMobile(active.candidate.phone)!;
  const keyIds: string[] = [];
  const TAG = "Smoke Staffing Plus";
  await prisma.userRoleAssignment.deleteMany({ where: { grantNote: TAG } });
  const ananya = await prisma.user.findFirstOrThrow({ where: { tenantId: t, email: "ananya.ghosh@acme.test" } });
  const recruiterRole = await prisma.role.findFirstOrThrow({ where: { tenantId: t, key: "STAFFING_RECRUITER" } });
  await prisma.userRoleAssignment.create({ data: { userId: ananya.id, roleId: recruiterRole.id, grantNote: TAG } });
  // The alert job is tenant-wide: put back any demo credential it marks.
  const unalerted = (await prisma.candidateCredential.findMany({ where: { tenantId: t, expiryAlertAt: null }, select: { id: true, name: true } }));
  let credentialId: string | null = null;

  console.log("\nStaffing extras\n" + "=".repeat(72));
  try {
    section("NPS after an assignment ends");
    const link = (tok: string) => `http://acme.localhost/nps/${tok}`;
    const first = await svc.sendDueNps(t, link);
    const rows = await prisma.staffingNps.findMany({ where: { placementId: ended.id } });
    check("An ended assignment surveys both the temp and the client contact", rows.length === 2 && rows.some((r) => r.respondent === "TEMP" && r.email === ended.candidate.email) && rows.some((r) => r.respondent === "CLIENT" && r.email === ended.approverContact!.email), `sent ${first.sent}`);
    const mail = await prisma.emailOutbox.findMany({ where: { tenantId: t, relatedType: "StaffingNps", createdAt: { gte: since } } });
    check("Each survey is emailed with its one-click link", mail.length >= 2 && rows.every((r) => mail.some((m) => m.textBody?.includes(r.token))));
    check("Running again sends nothing twice", (await svc.sendDueNps(t, link)).sent === 0);
    check("Active and permanent placements are not surveyed", (await prisma.staffingNps.count({ where: { tenantId: t, sentAt: { gte: since }, placement: { OR: [{ status: { not: "ENDED" } }, { type: "PERMANENT" }] } } })) === 0);
    const temp = rows.find((r) => r.respondent === "TEMP")!, client = rows.find((r) => r.respondent === "CLIENT")!;
    const page = await pages.nps({ params: Promise.resolve({ token: temp.token }) });
    check("The survey page asks the temp about working with the agency", mentions(page, "recommend working with") && mentions(page, ended.candidate.firstName) === false);
    check("A bad link shows 'not active'", mentions(await pages.nps({ params: Promise.resolve({ token: "x".repeat(24) }) }), "Link not active"));
    check("A score outside 0–10 is refused", (await npsAct.answerNpsAction({}, fd({ token: temp.token, score: 11 }))).ok === false);
    check("The temp answers", (await npsAct.answerNpsAction({}, fd({ token: temp.token, score: 9, comment: "Smooth assignment" }))).ok === true);
    check("The same link cannot answer twice", (await npsAct.answerNpsAction({}, fd({ token: temp.token, score: 2 }))).ok === false);
    await npsAct.answerNpsAction({}, fd({ token: client.token, score: 5 }));
    const sum = await svc.npsSummary(t, since);
    check("NPS counts promoters and detractors per side", sum.temps.nps === 100 && sum.clients.nps === -100 && sum.clients.detractors === 1, JSON.stringify(sum));

    section("Credential expiry alerts");
    const cred = await prisma.candidateCredential.create({ data: { tenantId: t, candidateId: active.candidateId, name: "Smoke forklift licence", expiresOn: new Date(Date.now() + 10 * DAY) } });
    credentialId = cred.id;
    const far = await prisma.candidateCredential.create({ data: { tenantId: t, candidateId: active.candidateId, name: "Smoke far licence", expiresOn: new Date(Date.now() + 200 * DAY) } });
    const alerts = await svc.credentialExpiryAlerts(t);
    const notes = await prisma.notification.findMany({ where: { tenantId: t, createdAt: { gte: since }, title: { contains: "Smoke forklift licence" } } });
    check("A credential expiring within 30 days alerts the recruiters, once", alerts.alerted >= 1 && notes.length >= 1 && !!(await prisma.candidateCredential.findUniqueOrThrow({ where: { id: cred.id } })).expiryAlertAt, `${alerts.alerted} alerted, ${notes.length} notes`);
    check("One far from expiry is not alerted", !(await prisma.candidateCredential.findUniqueOrThrow({ where: { id: far.id } })).expiryAlertAt);
    check("Running again does not repeat the alert", (await svc.credentialExpiryAlerts(t)).alerted === 0);
    await prisma.candidateCredential.delete({ where: { id: far.id } });

    section("Add a candidate from a CV");
    await signInAs("meera.krishnan@acme.test");
    check("An employee cannot read CVs", (await act.parseCvAction({}, fd({ cv: "x".repeat(40) }))).ok === false);
    check("An employee cannot open Add from CV", await denied(() => pages.cv()));
    await signInAs("ananya.ghosh@acme.test");
    const vocab = jobOrder.skills[0] ?? "Excel";
    const cv = `CURRICULUM VITAE\nKavya Iyer\nWarehouse Supervisor\nkavya.iyer${CAND} | +91 91234 56789 | Chennai\n\n7 years of experience running warehouse floors. Skills: ${vocab}, team leadership.`;
    const read = await act.parseCvAction({}, fd({ cv }));
    const parsed = read.ok && typeof read.data?.parsed === "string" ? JSON.parse(read.data.parsed) : null;
    check("Reading a CV fills name, email, mobile, title, city and experience", parsed?.firstName === "Kavya" && parsed?.lastName === "Iyer" && parsed?.email === `kavya.iyer${CAND}` && parsed?.phone === "9123456789" && parsed?.city === "Chennai" && parsed?.experienceYears === 7 && /Supervisor/.test(parsed?.title ?? ""), JSON.stringify(parsed));
    check("Skills are matched against the desk's job-order skills", parsed?.skills.includes(vocab), `${vocab} in ${parsed?.skills}`);
    check("Nothing is saved by reading alone", (await prisma.candidate.count({ where: { tenantId: t, email: `kavya.iyer${CAND}` } })) === 0);
    const dupRead = await act.parseCvAction({}, fd({ cv: `${active.candidate.firstName} ${active.candidate.lastName}\n${active.candidate.email}\n` + "x".repeat(20) }));
    check("A CV for someone already on file is flagged as a duplicate", JSON.parse(String(dupRead.data?.parsed ?? "{}")).duplicateOf?.id === active.candidateId);
    const to = await redirected(() => act.createCandidateFromCvAction({}, fd({ firstName: "Kavya", lastName: "Iyer", email: `kavya.iyer${CAND}`, phone: "9123456789", title: "Warehouse Supervisor", city: "Chennai", experienceYears: 7, skills: `${vocab}, Team leadership` })));
    const kavya = await prisma.candidate.findFirst({ where: { tenantId: t, email: `kavya.iyer${CAND}` } });
    check("Saving creates the candidate and opens their profile", !!kavya && to === `/hiring/candidates/${kavya.id}` && Number(kavya.totalExperienceYears) === 7 && (kavya.skills as string[]).includes(vocab), String(to));
    check("The same email cannot be added twice", (await act.createCandidateFromCvAction({}, fd({ firstName: "Kavya", lastName: "Iyer", email: `kavya.iyer${CAND}` }))).ok === false);
    check("Add from CV renders for a recruiter", mentions(await pages.cv(), "Add candidate from CV"));

    section("Client relationship health");
    const health = await svc.clientHealthFor(t);
    const h = health.get(active.clientId);
    check("Every staffing client gets a 0–100 score and band", !!h && h.score >= 0 && h.score <= 100 && ["STRONG", "STEADY", "AT_RISK"].includes(h.band), JSON.stringify(h));
    const clientsPage = await pages.clients({ searchParams: Promise.resolve({}) });
    check("The Clients page shows health", mentions(clientsPage, "Health") && mentions(clientsPage, String(h?.score)));
    const dash = await pages.dash();
    check("The dashboard shows temp and client NPS", mentions(dash, "Temp NPS (90 days)") && mentions(dash, "Client NPS (90 days)"));

    section("Text messages");
    const sent = await act.sendSmsAction({}, (() => { const f = fd({ body: "Hi {firstName}, a {jobTitle} shift at {client} tomorrow? — {company}", jobTitle: jobOrder.title, client: "Bluefin" }); f.append("candidateId", active.candidateId); return f; })());
    const out = await prisma.smsMessage.findFirst({ where: { tenantId: t, candidateId: active.candidateId, direction: "OUT", createdAt: { gte: since } } });
    check("A text is queued with merge fields filled in", sent.ok === true && out?.status === "QUEUED" && out.body.startsWith(`Hi ${active.candidate.firstName}, a ${jobOrder.title} shift at Bluefin`) && out.body.endsWith(tenant.name) && out.phone === phone, `${sent.message} | ${out?.body}`);
    check("Choosing nobody is refused", (await act.sendSmsAction({}, fd({ body: "Hi" }))).ok === false);
    await signInAs("meera.krishnan@acme.test");
    check("An employee cannot send texts", (await act.sendSmsAction({}, (() => { const f = fd({ body: "Hi" }); f.append("candidateId", active.candidateId); return f; })())).ok === false);
    check("An employee cannot open Messages", await denied(() => pages.messages({ searchParams: Promise.resolve({}) })));
    await signInAs("ananya.ghosh@acme.test");

    const key = await svc.createApiKey({ tenantId: t, name: "Smoke SMS", scopes: ["sms:inbound"], createdBy: null });
    const wrong = await svc.createApiKey({ tenantId: t, name: "Smoke wrong", scopes: ["vms:events"], createdBy: null });
    keyIds.push(key.id, wrong.id);
    const post = (k: string | null, body: unknown, form = false) => smsRoute.POST(new NextRequest("http://acme.localhost/api/v1/sms/inbound", {
      method: "POST", headers: { ...(k ? { authorization: `Bearer ${k}` } : {}), "content-type": form ? "application/x-www-form-urlencoded" : "application/json" },
      body: form ? new URLSearchParams(body as Record<string, string>).toString() : JSON.stringify(body),
    }));
    check("The webhook needs an API key", (await post(null, { from: phone, body: "STOP" })).status === 401);
    check("A key without the sms:inbound scope is refused", (await post(wrong.key, { from: phone, body: "STOP" })).status === 403);
    const stop = await post(key.key, { from: `0${phone.slice(3)}`, body: " stop " });
    check("A STOP reply opts the number out", stop.status === 200 && (await stop.json()).keyword === "STOP" && !!(await prisma.smsOptOut.findUnique({ where: { tenantId_phone: { tenantId: t, phone } } })));
    check("…and blocks the text still queued for it", (await prisma.smsMessage.findUniqueOrThrow({ where: { id: out!.id } })).status === "BLOCKED");
    check("The reply is logged on the candidate", (await prisma.smsMessage.count({ where: { tenantId: t, candidateId: active.candidateId, direction: "IN", createdAt: { gte: since } } })) === 1);
    const again = await act.sendSmsAction({}, (() => { const f = fd({ body: "Hi again" }); f.append("candidateId", active.candidateId); return f; })());
    check("Texting an opted-out number is blocked, not sent", /blocked/.test(again.message ?? "") && (await prisma.smsMessage.findFirst({ where: { tenantId: t, body: "Hi again" } }))?.status === "BLOCKED", again.message);
    const msgs = await pages.messages({ searchParams: Promise.resolve({ job: jobOrder.id }) });
    check("Messages from a job order presets the opening and lists the shortlist", mentions(msgs, `Texting about ${jobOrder.number}`) && mentions(msgs, "Opted out"));
    const chat = await post(key.key, { From: `+${phone.slice(1)}`, Body: "Yes I can come at 9" }, true);
    check("A normal reply (form-encoded, as providers send) is just logged", chat.status === 200 && (await chat.json()).keyword === null && !!(await prisma.smsOptOut.findUnique({ where: { tenantId_phone: { tenantId: t, phone } } })));
    const start = await post(key.key, { from: phone, body: "START" });
    check("START opts back in", start.status === 200 && !(await prisma.smsOptOut.findUnique({ where: { tenantId_phone: { tenantId: t, phone } } })));
    await act.sendSmsAction({}, (() => { const f = fd({ body: "Welcome back {firstName}" }); f.append("candidateId", active.candidateId); return f; })());
    check("With no SMS provider, texts wait in the queue", (await svc.deliverSms(null)).waiting >= 1);
    const delivered: string[] = [];
    const r = await svc.deliverSms(async (toNum, body) => { if (toNum === phone) delivered.push(body); return { ok: true, ref: "smoke-1" }; });
    const welcome = await prisma.smsMessage.findFirst({ where: { tenantId: t, body: `Welcome back ${active.candidate.firstName}` } });
    check("A provider sends queued texts and records the reference", r.sent >= 1 && welcome?.status === "SENT" && welcome.providerRef === "smoke-1" && delivered.includes(welcome.body));
    check("Blocked texts are never handed to the provider", !delivered.includes("Hi again"));
    check("A number that is not a mobile is refused", (await post(key.key, { from: "12345", body: "hi" })).status === 422);
  } finally {
    await prisma.staffingNps.deleteMany({ where: { tenantId: t, sentAt: { gte: since } } });
    await prisma.emailOutbox.deleteMany({ where: { tenantId: t, createdAt: { gte: since }, OR: [{ relatedType: "StaffingNps" }, { subject: { contains: "Smoke" } }, { textBody: { contains: "Smoke forklift" } }] } });
    if (credentialId) await prisma.candidateCredential.deleteMany({ where: { id: credentialId } });
    await prisma.candidateCredential.updateMany({ where: { id: { in: unalerted.map((c) => c.id) }, expiryAlertAt: { gte: since } }, data: { expiryAlertAt: null } });
    for (const c of unalerted) await prisma.notification.deleteMany({ where: { tenantId: t, createdAt: { gte: since }, title: { startsWith: `${c.name} expires` } } });
    await prisma.emailOutbox.deleteMany({ where: { tenantId: t, createdAt: { gte: since }, subject: { contains: " expires 20" } } });
    await prisma.userRoleAssignment.deleteMany({ where: { grantNote: TAG } });
    await prisma.candidateCredential.deleteMany({ where: { tenantId: t, name: { startsWith: "Smoke " } } });
    await prisma.notification.deleteMany({ where: { tenantId: t, createdAt: { gte: since }, title: { contains: "Smoke " } } });
    await prisma.smsMessage.deleteMany({ where: { tenantId: t, createdAt: { gte: since } } });
    await prisma.smsOptOut.deleteMany({ where: { tenantId: t, phone } });
    await prisma.candidate.deleteMany({ where: { tenantId: t, email: { endsWith: CAND } } });
    await prisma.auditLog.deleteMany({ where: { tenantId: t, createdAt: { gte: since }, entityType: { in: ["SmsOptOut"] } } });
    if (keyIds.length) await prisma.apiKey.deleteMany({ where: { id: { in: keyIds } } });
    await prisma.$disconnect();
  }
  report("staffing extras");
}

main().catch((e) => { console.error(e); process.exit(1); });
