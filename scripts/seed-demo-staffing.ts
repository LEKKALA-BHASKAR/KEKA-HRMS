/**
 * Loads (or refreshes) the Staffing demo for Acme through the real service,
 * so every number on screen came from the same rules users hit:
 *   npx tsx scripts/seed-demo-staffing.ts
 *
 * Client contacts at the three demo clients, temps and contractors with
 * skills and credentials, five job orders (warehouse temps, retail staff,
 * contract nurses, a remote React contractor and a permanent finance
 * manager), placements in every state, eight weeks of client-approved time,
 * a week waiting on the client, a rate change waiting for approval, one
 * assignment ending soon, one that ended, and an issued invoice.
 * Re-running removes what an earlier run made (tagged emails and "Demo:").
 */
import path from "node:path";
import { config as loadEnv } from "dotenv";
loadEnv({ path: path.resolve(__dirname, "../.env") });

const DAY = 86_400_000;
const CAND = "@staffing-demo.example";
const CONTACT = "@client-demo.example";

async function main() {
  const { prisma } = await import("@keka/db");
  const svc = await import("@keka/services");
  const tenant = await prisma.tenant.findUniqueOrThrow({ where: { subdomain: "acme" } });
  const tenantId = tenant.id;
  const user = (email: string) => prisma.user.findFirstOrThrow({ where: { tenantId, email }, select: { id: true } });
  const [vikram, priya] = await Promise.all([user("vikram.menon@acme.test"), user("priya.sharma@acme.test")]);
  const desk = { userId: vikram.id }, approver = { userId: priya.id };
  const must = <T,>(r: { ok: true } & T | { ok: false; message: string }, what: string): T => { if (!r.ok) throw new Error(`${what}: ${r.message}`); return r; };

  // ---- Clean an earlier run ----------------------------------------------------------
  const oldJobs = await prisma.staffingJobOrder.findMany({ where: { tenantId, description: { startsWith: "Demo:" } }, select: { id: true } });
  const oldInvoices = await prisma.staffingInvoice.findMany({ where: { tenantId, lines: { some: { OR: [{ timesheetId: { not: null } }, { placementId: { not: null } }] } }, client: { contacts: { some: { email: { endsWith: CONTACT } } } } }, select: { id: true } });
  await prisma.staffingInvoice.deleteMany({ where: { id: { in: oldInvoices.map((i) => i.id) } } });
  await prisma.staffingJobOrder.deleteMany({ where: { id: { in: oldJobs.map((j) => j.id) } } });
  await prisma.candidate.deleteMany({ where: { tenantId, email: { endsWith: CAND } } });
  await prisma.clientContact.deleteMany({ where: { tenantId, email: { endsWith: CONTACT } } });
  await svc.staffingSettings(tenantId);

  const today = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate()));
  const monday = svc.staffWeekStart(today);
  const daysAgo = (n: number) => new Date(today.getTime() - n * DAY);
  const daysAhead = (n: number) => new Date(today.getTime() + n * DAY);

  // ---- Clients and contacts -----------------------------------------------------------
  const client = (name: string) => prisma.client.findFirstOrThrow({ where: { tenantId, name }, select: { id: true } });
  const [bluefin, northwind, helix] = await Promise.all([client("Bluefin Logistics"), client("Northwind Retail"), client("Helix Health Inc")]);
  const contact = async (clientId: string, name: string, title: string, flags: { hm?: boolean; ts?: boolean; bill?: boolean }) =>
    must(await svc.saveContact(tenantId, { clientId, name, title, email: `${name.split(" ")[0].toLowerCase()}${CONTACT}`, phone: null, isHiringManager: !!flags.hm, isTimesheetApprover: !!flags.ts, isBilling: !!flags.bill }, desk), "contact").id;
  const bfHm = await contact(bluefin.id, "Ravi Shankar", "Warehouse Operations Head", { hm: true });
  const bfTs = await contact(bluefin.id, "Meghna Das", "Shift Supervisor", { ts: true });
  await contact(bluefin.id, "Sunil Jain", "Accounts Payable", { bill: true });
  const nwHm = await contact(northwind.id, "Anita Desai", "Regional HR Manager", { hm: true, ts: true });
  const hxHm = await contact(helix.id, "Dr. Kavitha Rao", "Nursing Superintendent", { hm: true, ts: true });

  // ---- Candidates and credentials ------------------------------------------------------
  const cand = async (first: string, last: string, title: string, city: string, exp: number, skills: string[]) =>
    (await prisma.candidate.create({ data: { tenantId, firstName: first, lastName: last, email: `${first.toLowerCase()}.${last.toLowerCase()}${CAND}`, phone: "98450" + String(Math.floor(10000 + Math.random() * 89999)), currentTitle: title, city, totalExperienceYears: exp, skills, source: "AGENCY" } })).id;
  const c = {
    suresh: await cand("Suresh", "Kumar", "Warehouse Associate", "Chennai", 4, ["Forklift", "Inventory", "SAP WM", "Picking"]),
    lata: await cand("Lata", "Naidu", "Warehouse Associate", "Chennai", 2, ["Picking", "Packing", "Inventory"]),
    imran: await cand("Imran", "Basha", "Forklift Operator", "Chennai", 6, ["Forklift", "Reach truck", "Inventory"]),
    pooja: await cand("Pooja", "Reddy", "Retail Associate", "Bengaluru", 3, ["Retail", "POS", "Customer service"]),
    divya: await cand("Divya", "Menon", "Staff Nurse", "Bengaluru", 5, ["ICU", "Patient care", "BLS"]),
    joseph: await cand("Joseph", "Mathew", "Staff Nurse", "Bengaluru", 8, ["ICU", "Patient care", "BLS", "ACLS"]),
    rahul: await cand("Rahul", "Verma", "Senior Frontend Engineer", "Pune", 7, ["React", "TypeScript", "Node.js", "AWS"]),
    neha: await cand("Neha", "Gupta", "Finance Manager", "Bengaluru", 11, ["IFRS", "Taxation", "SAP FICO", "Team leadership"]),
  };
  const cred = async (candidateId: string, name: string, expires: Date | null) => {
    const id = must(await svc.addCredential(tenantId, { candidateId, name, expiresOn: expires }, desk), "credential").id;
    must(await svc.verifyCredential(tenantId, id, desk), "verify");
  };
  for (const id of [c.suresh, c.imran, c.lata]) await cred(id, "Police verification", daysAhead(300));
  await cred(c.suresh, "Forklift licence", daysAhead(500));
  await cred(c.imran, "Forklift licence", daysAhead(20)); // expiring during the assignment
  for (const id of [c.divya, c.joseph]) { await cred(id, "Nursing council registration", daysAhead(700)); await cred(id, "BLS certification", daysAhead(200)); }

  // ---- Job orders ------------------------------------------------------------------------
  const jo = async (input: Parameters<typeof svc.createJobOrder>[1]) => must(await svc.createJobOrder(tenantId, input, desk), "job order").id;
  const base = { isRemote: false, requiredCredentials: [] as string[], rateUnit: "HOUR" as const };
  const warehouse = await jo({ ...base, clientId: bluefin.id, contactId: bfHm, title: "Warehouse associates — Chennai DC", description: "Demo: peak-season picking, packing and inventory.", type: "TEMP", openings: 4, city: "Chennai", skills: ["Picking", "Inventory", "Forklift"], minExperience: 1, maxExperience: 8, payRate: 180, billRate: 262, startDate: daysAgo(63), endDate: daysAhead(10), requiredCredentials: ["Police verification"] });
  const forklift = await jo({ ...base, clientId: bluefin.id, contactId: bfHm, title: "Forklift operator — night shift", description: "Demo: night shift, reach-truck experience preferred.", type: "TEMP", openings: 1, city: "Chennai", skills: ["Forklift", "Reach truck"], minExperience: 3, maxExperience: 10, payRate: 210, billRate: 300, startDate: daysAgo(42), endDate: daysAhead(90), requiredCredentials: ["Police verification", "Forklift licence"] });
  const retail = await jo({ ...base, clientId: northwind.id, contactId: nwHm, title: "Store associates — festive season", description: "Demo: festive-season staffing for two Bengaluru stores.", type: "TEMP", openings: 3, city: "Bengaluru", skills: ["Retail", "POS", "Customer service"], minExperience: 0, maxExperience: 5, payRate: 150, billRate: 215, startDate: daysAhead(5), endDate: daysAhead(70) });
  const nurses = await jo({ ...base, clientId: helix.id, contactId: hxHm, title: "ICU staff nurses (contract)", description: "Demo: six-month ICU cover.", type: "CONTRACT", openings: 2, city: "Bengaluru", skills: ["ICU", "Patient care", "BLS"], minExperience: 3, maxExperience: 12, rateUnit: "DAY", payRate: 2400, billRate: 3300, startDate: daysAgo(56), endDate: daysAhead(120), requiredCredentials: ["Nursing council registration", "BLS certification"] });
  const react = await jo({ ...base, clientId: northwind.id, contactId: nwHm, title: "Senior React contractor (remote)", description: "Demo: e-commerce checkout rebuild.", type: "CONTRACT", openings: 1, isRemote: true, skills: ["React", "TypeScript", "Node.js"], minExperience: 5, maxExperience: 12, payRate: 1100, billRate: 1650, startDate: daysAgo(28), endDate: daysAhead(150) });
  const finance = await jo({ ...base, clientId: helix.id, contactId: hxHm, title: "Finance Manager (permanent)", description: "Demo: direct hire for the hospital group.", type: "PERMANENT", openings: 1, city: "Bengaluru", skills: ["IFRS", "Taxation", "SAP FICO"], minExperience: 8, maxExperience: 15, salary: 2_400_000, feePct: 8.33, startDate: daysAgo(10) });

  // ---- Submissions → placements --------------------------------------------------------
  const place = async (jobId: string, candidateId: string, extra: Partial<Parameters<typeof svc.createPlacement>[1]> & { startDate: Date }) => {
    const sub = must(await svc.submitCandidate(tenantId, jobId, candidateId, null, desk), "submit").id;
    must(await svc.moveSubmission(tenantId, sub, "OFFERED", null, desk), "offer");
    return must(await svc.createPlacement(tenantId, { submissionId: sub, ...extra }, desk), "placement").id;
  };
  const approve = async (id: string, low = false) => must(await svc.approvePlacement(tenantId, id, { acceptLowMargin: low }, approver), "approve");

  const pSuresh = await place(warehouse, c.suresh, { startDate: daysAgo(63), endDate: daysAhead(10), approverContactId: bfTs, poNumber: "BF-PO-7781" });
  const pLata = await place(warehouse, c.lata, { startDate: daysAgo(63), endDate: daysAgo(8), approverContactId: bfTs, poNumber: "BF-PO-7781" });
  const pImran = await place(forklift, c.imran, { startDate: daysAgo(42), endDate: daysAhead(90), approverContactId: bfTs, poNumber: "BF-PO-7790" });
  const pDivya = await place(nurses, c.divya, { startDate: daysAgo(56), endDate: daysAhead(120), approverContactId: hxHm });
  const pRahul = await place(react, c.rahul, { startDate: daysAgo(28), endDate: daysAhead(150), approverContactId: nwHm });
  const pNeha = await place(finance, c.neha, { startDate: daysAgo(10) });
  for (const id of [pSuresh, pLata, pImran, pDivya, pRahul, pNeha]) await approve(id);
  // Joseph waits for approval; Pooja is submitted to the retail order.
  await place(nurses, c.joseph, { startDate: daysAhead(7), endDate: daysAhead(120), approverContactId: hxHm });
  must(await svc.submitCandidate(tenantId, retail, c.pooja, "Strong POS experience", desk), "submit");

  // ---- Time: eight weeks, client-approved by link; last week waiting on the client --------
  const link = (t: string) => t;
  const week = (n: number) => new Date(monday.getTime() - n * 7 * DAY);
  const enter = async (placementId: string, ws: Date, days: number[], approveIt: boolean) => {
    const id = must(await svc.saveStaffTimesheet(tenantId, placementId, ws, days, null, desk), "timesheet").id;
    const sent = must(await svc.submitTimesheet(tenantId, id, desk, link), "submit time");
    if (approveIt) must(await svc.decideTimesheetByLink(sent.link, true, { name: "Demo approver" }), "approve time");
  };
  const fit = async (placementId: string, ws: Date, days: number[]) => {
    const p = await prisma.staffingPlacement.findUniqueOrThrow({ where: { id: placementId } });
    return days.map((d, i) => { const day = new Date(ws.getTime() + i * DAY); return day < p.startDate || (p.endDate && day > p.endDate) ? 0 : d; });
  };
  for (let n = 8; n >= 1; n--) {
    const ws = week(n);
    const last = n === 1;
    for (const [pid, days] of [[pSuresh, [9, 9, 9, 9, 9, 6, 0]], [pLata, [8, 8, 8, 8, 8, 4, 0]], [pImran, [10, 10, 10, 10, 10, 2, 0]], [pDivya, [1, 1, 1, 1, 1, 0.5, 0]], [pRahul, [8, 8, 8, 8, 8, 0, 0]]] as Array<[string, number[]]>) {
      const d = await fit(pid, ws, days);
      if (d.some((x) => x > 0)) await enter(pid, ws, d, !last);
    }
  }
  // This week, a draft for Suresh.
  const thisWeek = await fit(pSuresh, monday, [9, 9, 0, 0, 0, 0, 0]);
  if (thisWeek.some((x) => x > 0)) must(await svc.saveStaffTimesheet(tenantId, pSuresh, monday, thisWeek, "Mid-week", desk), "draft");

  // ---- A rate change waiting for approval; Lata's assignment ended -----------------------
  must(await svc.requestPlacementChange(tenantId, pRahul, { effectiveFrom: monday.getTime() > today.getTime() ? monday : new Date(monday.getTime() + 7 * DAY), newPayRate: 1200, newBillRate: 1800, reason: "Client extended scope to payments; rate review agreed" }, desk), "change");
  await svc.runStaffingDaily(tenantId, today);

  // ---- Invoice Bluefin for last month's approved weeks -------------------------------------
  const from = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 1, 1));
  const to = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 0));
  const inv = await svc.createInvoice(tenantId, bluefin.id, from, to, "BF-PO-7781", desk);
  const helixInv = await svc.createInvoice(tenantId, helix.id, from, today, null, desk);

  const counts = {
    contacts: await prisma.clientContact.count({ where: { tenantId, email: { endsWith: CONTACT } } }),
    jobOrders: oldJobs.length ? `${await prisma.staffingJobOrder.count({ where: { tenantId, description: { startsWith: "Demo:" } } })} (replaced ${oldJobs.length})` : await prisma.staffingJobOrder.count({ where: { tenantId, description: { startsWith: "Demo:" } } }),
    placements: await prisma.staffingPlacement.count({ where: { tenantId, jobOrder: { description: { startsWith: "Demo:" } } } }),
    timesheets: await prisma.staffingTimesheet.count({ where: { tenantId, placement: { jobOrder: { description: { startsWith: "Demo:" } } } } }),
    invoices: [inv.ok ? `${inv.number} ₹${inv.total}` : inv.message, helixInv.ok ? `${helixInv.number} ₹${helixInv.total}` : helixInv.message],
  };
  console.log("Staffing demo:", counts);
  await prisma.$disconnect();
}
main().catch((e) => { console.error(e); process.exit(1); });
