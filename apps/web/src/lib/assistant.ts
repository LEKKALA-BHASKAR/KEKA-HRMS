import "server-only";
import { prisma } from "@keka/db";
import { PERMISSIONS } from "@keka/rbac";
import { understand, numbersGrounded, VISIT_STATUS_LABEL, istClock, type AssistantIntent, type Understanding } from "@keka/services";
import { parseCommand } from "@keka/services";
import { plan } from "./assistant-actions";
import { can, canAny, type Viewer } from "./context";
import { aiEnabled, aiText } from "./ai";
import { quickActions } from "./nav";
import { visitorAccess, istDayBounds } from "./visitors";
import { myRequests } from "./me-summary";
import { istToday, myPlacement, myLeaveBalances, upcomingHolidays, holidayYear, onLeaveToday, longDayLabel } from "@/app/(app)/home/_lib/data";
import { takeActionSources } from "@/app/(app)/inbox/_take/registry";

/**
 * Ask BOSS: answers from the asker's own records and the company's
 * configuration — leave, holidays, pay, attendance, shifts, approvals,
 * visitors, policies — through the same permission checks as the pages,
 * with a link to act. A question is understood without a language model;
 * when an operator has configured one, it only rephrases the facts it is
 * given, and an answer that brings in a number the facts don't contain is
 * thrown away for the plain one.
 */

const P = PERMISSIONS;

export interface AssistantLink { label: string; href: string }
export interface AssistantAnswer {
  text: string;
  facts: Array<{ label: string; value: string }>;
  links: AssistantLink[];
  /** "data": from records; "guide": where to go; "ai": phrased by the model from the same facts. */
  mode: "data" | "guide" | "ai";
  intent: AssistantIntent;
  /** A command to confirm before it runs ("apply casual leave tomorrow"). */
  proposal?: { token: string; title: string; confirm: string; lines: string[] };
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const days = (n: number) => `${Number.isInteger(n) ? n : n.toFixed(1)} ${n === 1 ? "day" : "days"}`;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const answer = (intent: AssistantIntent, text: string, facts: AssistantAnswer["facts"] = [], links: AssistantLink[] = [], mode: AssistantAnswer["mode"] = "data"): AssistantAnswer => ({ intent, text, facts, links, mode });
const needEmployee = (intent: AssistantIntent) => answer(intent, "That needs an employee record, and this login isn't linked to one.", [], [], "guide");

async function skill(viewer: Viewer, u: Understanding): Promise<AssistantAnswer> {
  const emp = viewer.employee;
  const today = istToday();
  switch (u.intent) {
    case "GREETING":
    case "HELP":
      return answer(u.intent, `Hi${emp ? ` ${emp.displayName?.split(" ")[0] ?? ""}` : ""}! I answer from your own records in BOSS HR: leave balances and rules, holidays, pay, attendance, your shift, your requests and approvals, visitors, and where to do things. Try one of the suggestions below.`, [], [], "guide");

    case "LEAVE_BALANCE":
    case "APPLY_LEAVE": {
      if (!emp) return needEmployee(u.intent);
      const all = await myLeaveBalances(viewer, today);
      const pick = u.leaveHint ? all.filter((b) => b.name.toLowerCase().includes(u.leaveHint!)) : all;
      const list = pick.length ? pick : all;
      if (!list.length) return answer(u.intent, "You have no leave types assigned yet. HR sets these up under your leave plan.", [], [{ label: "My leave", href: "/me/leave" }]);
      const text = u.intent === "APPLY_LEAVE"
        ? `You can apply right away. You have ${list.map((b) => `${days(b.available)} of ${b.name}`).join(", ")}.`
        : list.length === 1 ? `You have ${days(list[0].available)} of ${list[0].name} left, out of ${days(list[0].total)} this year.` : `Here is what you have left this year:`;
      return answer(u.intent, text, list.map((b) => ({ label: b.name, value: `${days(b.available)} of ${days(b.total)}` })), [{ label: "Apply leave", href: "/me/leave?apply=1" }, { label: "Leave history", href: "/me/leave" }]);
    }

    case "LEAVE_POLICY": {
      const types = await prisma.leaveType.findMany({ where: { tenantId: viewer.tenantId, isHiddenFromEmployee: false }, orderBy: { name: "asc" } });
      const lt = (u.leaveHint && types.find((t) => t.name.toLowerCase().includes(u.leaveHint!))) || null;
      if (!lt) {
        return answer(u.intent, types.length ? `Which leave? Your company has ${types.map((t) => t.name).join(", ")}. Ask, for example, "what is the policy for ${types[0].name.toLowerCase()}?"` : "No leave types are set up yet.", [], [{ label: "My leave", href: "/me/leave" }], "guide");
      }
      const facts: AssistantAnswer["facts"] = [
        { label: "Per year", value: lt.isUnlimited ? "Unlimited" : days(Number(lt.annualQuota)) },
        { label: "Credited", value: lt.accrualFrequency.toLowerCase().replace(/_/g, " ") },
        { label: "Paid", value: lt.isPaid ? "Yes" : "No (loss of pay)" },
        { label: "Carry forward", value: lt.carryForwardMax !== null ? (Number(lt.carryForwardMax) > 0 ? `Up to ${days(Number(lt.carryForwardMax))}` : "No") : "As per plan" },
        { label: "Encashment", value: lt.encashmentEnabled ? `Allowed${lt.encashmentMaxDaysPerYear !== null ? `, up to ${days(Number(lt.encashmentMaxDaysPerYear))} a year` : ""}` : "No" },
        { label: "Half days", value: lt.allowHalfDay ? "Allowed" : "Not allowed" },
        ...(lt.priorNoticeDays ? [{ label: "Apply ahead", value: `${days(lt.priorNoticeDays)} before` }] : []),
        ...(lt.maxConsecutiveDays !== null ? [{ label: "Longest stretch", value: days(Number(lt.maxConsecutiveDays)) }] : []),
        ...(!lt.accrueDuringProbation ? [{ label: "During probation", value: "Not credited" }] : []),
      ];
      return answer(u.intent, `${lt.name}${lt.description ? `: ${lt.description}` : ""}`, facts, [{ label: "My leave", href: "/me/leave" }, { label: "Policies", href: "/me/policies" }]);
    }

    case "HOLIDAYS": {
      const me = await myPlacement(viewer);
      if (u.month !== null) {
        const year = u.month < today.month - 2 ? today.year + 1 : today.year;
        const { rows } = await holidayYear(viewer, year, me?.locationId, today);
        const inMonth = rows.filter((h) => h.month === u.month);
        return answer(u.intent, inMonth.length ? `${plural(inMonth.length, "holiday")} in ${MONTHS[u.month]} ${year}:` : `No holidays in ${MONTHS[u.month]} ${year} on your calendar.`,
          inMonth.map((h) => ({ label: h.name, value: `${h.weekday}, ${h.day} ${MONTHS[h.month].slice(0, 3)}${h.optional ? " (optional)" : ""}` })), [{ label: "Holiday calendar", href: `/wall?holidays=${year}` }]);
      }
      const next = await upcomingHolidays(viewer, today, me?.locationId);
      if (!next.length) return answer(u.intent, "There are no more holidays on your calendar this year.", [], [{ label: "Holiday calendar", href: `/wall?holidays=${today.year}` }]);
      const n = next[0];
      return answer(u.intent, `The next holiday is ${n.name}, ${n.inDays === 0 ? "today" : n.inDays === 1 ? "tomorrow" : `in ${n.inDays} days`} (${n.date}).`,
        next.slice(0, 4).map((h) => ({ label: h.name, value: `${h.date}${h.optional ? " · optional" : ""}` })), [{ label: "Holiday calendar", href: `/wall?holidays=${today.year}` }]);
    }

    case "PAY":
    case "PAYDAY": {
      if (!emp) return needEmployee(u.intent);
      if (viewer.tenant.disabledModules.includes("payroll")) return answer(u.intent, "Payroll isn't switched on for your company in BOSS HR.", [], [], "guide");
      // Pay is confidential: amounts are shown only in My Finances, never in a chat that can be read over a shoulder.
      if (u.intent === "PAYDAY") {
        const nextRun = await prisma.payrollRun.findFirst({
          where: { tenantId: viewer.tenantId, payDate: { gte: today.date }, status: { not: "ROLLED_BACK" } }, orderBy: { payDate: "asc" }, select: { payDate: true, month: true },
        });
        return answer(u.intent, nextRun?.payDate ? `${MONTHS[nextRun.month - 1]} pay is scheduled for ${longDayLabel(nextRun.payDate)}.` : "The next pay date isn't set yet; payroll sets it when the month's run starts.",
          [], [{ label: "My finances", href: "/finances" }], "guide");
      }
      return answer(u.intent, "Your payslips, net pay and deductions are in My finances. Pay is kept there, not shown here, so it stays private.", [],
        [{ label: "Open My finances", href: "/finances/pay" }, { label: "Payslips", href: "/finances/pay/payslips" }], "guide");
    }

    case "TAX":
      return answer(u.intent, "Declare investments (80C, 80D, HRA and more), choose your tax regime and upload proofs under My finances › Manage tax. Your projected tax updates as you declare.", [], [{ label: "Manage tax", href: "/finances/tax" }, { label: "Form 16 and tax sheet", href: "/finances/pay" }], "guide");

    case "ATTENDANCE": {
      if (!emp) return needEmployee(u.intent);
      const start = new Date(Date.UTC(today.year, today.month, 1));
      const recs = await prisma.attendanceRecord.findMany({ where: { employeeId: emp.id, date: { gte: start, lte: today.date } }, select: { status: true, manualStatus: true, lopValue: true, penaltyReason: true, effectiveHours: true } });
      const st = (r: (typeof recs)[number]) => r.manualStatus ?? r.status;
      const present = recs.filter((r) => ["PRESENT", "ON_DUTY", "WORK_FROM_HOME"].includes(st(r))).length + recs.filter((r) => st(r) === "HALF_DAY").length / 2;
      const lop = recs.reduce((a, r) => a + Number(r.lopValue), 0);
      const penalties = recs.filter((r) => r.penaltyReason).length;
      const worked = recs.filter((r) => Number(r.effectiveHours) > 0);
      const avg = worked.length ? worked.reduce((a, r) => a + Number(r.effectiveHours), 0) / worked.length : 0;
      return answer(u.intent, `This month so far: ${days(present)} present${lop ? `, ${days(lop)} loss of pay` : ""}${penalties ? `, ${plural(penalties, "penalty", "penalties")}` : ""}.`, [
        { label: "Present", value: days(present) },
        { label: "Loss of pay", value: days(lop) },
        { label: "Late or early penalties", value: String(penalties) },
        { label: "Average hours a day", value: avg ? `${avg.toFixed(1)} h` : "—" },
      ], [{ label: "My attendance", href: "/me/attendance" }, { label: "Fix a day", href: "/me/attendance?request=ADJUSTMENT" }]);
    }

    case "SHIFT": {
      if (!emp) return needEmployee(u.intent);
      const tp = await prisma.employeeTimePolicy.findFirst({
        where: { employeeId: emp.id, effectiveFrom: { lte: today.date }, OR: [{ effectiveTo: null }, { effectiveTo: { gte: today.date } }] },
        orderBy: { effectiveFrom: "desc" },
        include: { attendancePolicy: { select: { name: true, graceMinutes: true } } },
      });
      const shift = tp?.shiftId ? await prisma.shift.findUnique({ where: { id: tp.shiftId }, select: { name: true, startTime: true, endTime: true, breakMinutes: true } }) : null;
      if (!shift) return answer(u.intent, "No shift is assigned to you yet. HR assigns shifts under Time & attendance.", [], [{ label: "My shifts", href: "/me/shifts" }]);
      return answer(u.intent, `You're on the ${shift.name} shift, ${shift.startTime} to ${shift.endTime}${tp?.attendancePolicy?.graceMinutes ? `, with ${tp.attendancePolicy.graceMinutes} minutes' grace for a late arrival` : ""}.`, [
        { label: "Shift", value: shift.name }, { label: "Hours", value: `${shift.startTime} – ${shift.endTime}` },
        { label: "Break", value: `${shift.breakMinutes} min` },
        ...(tp?.attendancePolicy ? [{ label: "Late grace", value: `${tp.attendancePolicy.graceMinutes} min` }] : []),
      ], [{ label: "My shifts", href: "/me/shifts" }, { label: "Swap a shift", href: "/me/shifts?tab=swaps" }]);
    }

    case "MANAGER": {
      if (!emp) return needEmployee(u.intent);
      const me = await prisma.employee.findUnique({ where: { id: emp.id }, select: { reportingManager: { select: { id: true, firstName: true, lastName: true, displayName: true, jobTitleName: true, workEmail: true } } } });
      const m = me?.reportingManager;
      if (!m) return answer(u.intent, "No reporting manager is set for you. HR can update it.", [], [{ label: "My details", href: "/me/changes" }]);
      const name = m.displayName ?? `${m.firstName} ${m.lastName}`;
      return answer(u.intent, `You report to ${name}${m.jobTitleName ? `, ${m.jobTitleName}` : ""}. They approve your leave and attendance requests.`, m.workEmail ? [{ label: "Email", value: m.workEmail }] : [], [{ label: `${name.split(" ")[0]}'s profile`, href: `/directory/${m.id}` }, { label: "Org chart", href: "/directory/tree" }]);
    }

    case "HR_CONTACT": {
      const hr = await prisma.userRoleAssignment.findMany({
        where: { role: { tenantId: viewer.tenantId, key: { in: ["HR_MANAGER", "HR_EXECUTIVE"] } }, user: { tenantId: viewer.tenantId, isDeactivated: false } },
        select: { user: { select: { email: true, employee: { select: { id: true, firstName: true, lastName: true, displayName: true } } } } }, take: 4,
      });
      const people = hr.map((h) => h.user.employee).filter((e): e is NonNullable<typeof e> => !!e);
      return answer(u.intent, people.length ? `Your HR team: ${people.map((p) => p.displayName ?? `${p.firstName} ${p.lastName}`).join(", ")}. For anything that needs a record, raise a helpdesk ticket — it is tracked and answered against a deadline.` : "Raise a helpdesk ticket and HR will pick it up.", [],
        [{ label: "Raise a ticket", href: "/me/helpdesk?new=1" }, ...people.slice(0, 2).map((p) => ({ label: p.displayName ?? `${p.firstName} ${p.lastName}`, href: `/directory/${p.id}` }))]);
    }

    case "MY_REQUESTS": {
      if (!emp) return needEmployee(u.intent);
      const mine = await myRequests(viewer);
      return answer(u.intent, mine.length ? `${plural(mine.length, "request")} of yours ${mine.length === 1 ? "is" : "are"} in progress:` : "You have no requests in progress.", mine.map((r) => ({ label: r.title, value: r.status })), [{ label: "All my requests", href: "/me/requests" }]);
    }

    case "APPROVALS": {
      const sources = await takeActionSources(viewer);
      const counts = await Promise.all(sources.map((s) => s.count()));
      const live = sources.map((s, i) => ({ s, n: counts[i] })).filter((x) => x.n > 0);
      const total = live.reduce((a, x) => a + x.n, 0);
      return answer(u.intent, total ? `${plural(total, "item")} ${total === 1 ? "is" : "are"} waiting for you.` : "Nothing is waiting for your approval.", live.map((x) => ({ label: x.s.label, value: String(x.n) })), [{ label: "Open inbox", href: "/inbox" }]);
    }

    case "VISITORS": {
      const access = visitorAccess(viewer);
      const { start, end } = istDayBounds();
      if (access.view) {
        const [onSite, expected, waiting] = await Promise.all([
          prisma.visit.count({ where: { tenantId: viewer.tenantId, status: "CHECKED_IN" } }),
          prisma.visit.count({ where: { tenantId: viewer.tenantId, status: "INVITED", expectedAt: { gte: start, lt: end } } }),
          prisma.visit.count({ where: { tenantId: viewer.tenantId, status: "PENDING_APPROVAL" } }),
        ]);
        return answer(u.intent, `${plural(onSite, "visitor")} on site, ${expected} still expected today${waiting ? `, ${waiting} waiting for their host` : ""}.`, [
          { label: "On site", value: String(onSite) }, { label: "Expected today", value: String(expected) }, { label: "Waiting for host", value: String(waiting) },
        ], [{ label: "Front desk", href: "/visitors" }, { label: "Roll-call", href: "/visitors/roll-call" }]);
      }
      if (!emp || !access.invite) return answer(u.intent, "Visitor management isn't available to you.", [], [], "guide");
      const mine = await prisma.visit.findMany({
        where: { tenantId: viewer.tenantId, hostEmployeeId: emp.id, status: { in: ["INVITED", "PENDING_APPROVAL", "CHECKED_IN"] } },
        include: { visitor: { select: { fullName: true } } }, orderBy: { expectedAt: "asc" }, take: 5,
      });
      return answer(u.intent, mine.length ? `Your visitors:` : "You have no visitors expected. Invite one and they'll get a pass by email.", mine.map((v) => ({ label: v.visitor.fullName, value: `${VISIT_STATUS_LABEL[v.status]} · ${istClock(v.expectedAt)}` })), [{ label: "Invite a visitor", href: "/me/visitors" }]);
    }

    case "WHO_IS_OUT": {
      const out = await onLeaveToday(viewer, today);
      return answer(u.intent, out.length ? `${plural(out.length, "person", "people")} ${out.length === 1 ? "is" : "are"} on leave today.` : "Everyone is working today.", out.slice(0, 8).map((p) => ({ label: p.name, value: p.partial ? "Part of the day" : "Full day" })), [{ label: "Leave calendar", href: "/leave?tab=calendar" }]);
    }

    case "HEADCOUNT": {
      if (!canAny(viewer, [P.EMPLOYEE_VIEW_ALL, P.ANALYTICS_VIEW])) return answer(u.intent, "Company-wide numbers are for HR and leadership. Your HR team can share them.", [], [], "guide");
      const monthStart = new Date(Date.UTC(today.year, today.month, 1));
      const [active, joiners, exits] = await Promise.all([
        prisma.employee.count({ where: { tenantId: viewer.tenantId, status: { notIn: ["EXITED", "PREBOARDING"] } } }),
        prisma.employee.count({ where: { tenantId: viewer.tenantId, dateOfJoining: { gte: monthStart, lte: today.date } } }),
        prisma.exitRecord.count({ where: { employee: { tenantId: viewer.tenantId }, lastWorkingDay: { gte: monthStart, lte: today.date } } }),
      ]);
      return answer(u.intent, `${active} people work here today. This month: ${joiners} joined, ${exits} left.`, [
        { label: "Headcount", value: String(active) }, { label: "Joined this month", value: String(joiners) }, { label: "Left this month", value: String(exits) },
      ], can(viewer, P.ANALYTICS_VIEW) ? [{ label: "Workforce insights", href: "/analytics/summary" }, { label: "Attrition", href: "/analytics/attrition" }] : [{ label: "Employees", href: "/employees" }]);
    }

    case "PROBATION": {
      if (!emp) return needEmployee(u.intent);
      const pr = await prisma.employeeProbation.findFirst({ where: { employeeId: emp.id }, orderBy: { startDate: "desc" }, select: { endDate: true, status: true } });
      if (!pr) return answer(u.intent, "You're not on probation.", [], [{ label: "My timeline", href: "/me/timeline" }]);
      return answer(u.intent, pr.status === "ACTIVE" || pr.status === "IN_REVIEW" ? `Your probation runs until ${longDayLabel(pr.endDate)}${pr.status === "IN_REVIEW" ? "; your review is under way" : ""}.` : `Your probation is ${pr.status.toLowerCase().replace(/_/g, " ")}.`, [{ label: "Ends", value: longDayLabel(pr.endDate) }, { label: "Status", value: pr.status.toLowerCase().replace(/_/g, " ") }], [{ label: "My timeline", href: "/me/timeline" }]);
    }

    case "NOTICE_PERIOD":
      return answer(u.intent, "Your notice period is set by your company's notice policy for your role. If you decide to resign, start it under Me › Apps › Resign: you'll see your last working day before you submit, and you can talk to your manager first.", [],
        [{ label: "Notice policy", href: "/me/policies" }, { label: "Resign", href: "/me/exit" }], "guide");

    case "KNOWLEDGE":
      return knowledge(viewer, u);
  }
}

/** Published help articles and policies that mention the question's words; else the page or action that matches it. */
async function knowledge(viewer: Viewer, u: Understanding): Promise<AssistantAnswer> {
  const terms = u.terms.slice(0, 6);
  if (terms.length) {
    const or = terms.flatMap((t) => [{ title: { contains: t, mode: "insensitive" as const } }, { keywords: { contains: t, mode: "insensitive" as const } }, { body: { contains: t, mode: "insensitive" as const } }]);
    const [articles, docs] = await Promise.all([
      prisma.kbArticle.findMany({ where: { tenantId: viewer.tenantId, status: "PUBLISHED", OR: or }, select: { id: true, title: true, body: true, keywords: true }, take: 20 }),
      prisma.orgDocument.findMany({ where: { tenantId: viewer.tenantId, isPublished: true, OR: terms.flatMap((t) => [{ title: { contains: t, mode: "insensitive" as const } }, { description: { contains: t, mode: "insensitive" as const } }]) }, select: { id: true, title: true, description: true }, take: 10 }),
    ]);
    const score = (s: string) => terms.reduce((a, t) => a + (s.toLowerCase().includes(t) ? 1 : 0), 0);
    const ranked = articles.map((a) => ({ a, s: score(a.title) * 3 + score(a.keywords ?? "") * 2 + score(a.body) })).sort((x, y) => y.s - x.s).filter((x) => x.s >= Math.min(2, terms.length));
    if (ranked.length) {
      const top = ranked[0].a;
      const excerpt = top.body.replace(/\s+/g, " ").trim().slice(0, 360);
      return answer("KNOWLEDGE", `${top.title}: ${excerpt}${top.body.length > 360 ? "…" : ""}`, [],
        [{ label: "Read the article", href: `/me/knowledge?article=${top.id}` }, ...ranked.slice(1, 3).map((r) => ({ label: r.a.title, href: `/me/knowledge?article=${r.a.id}` }))]);
    }
    const doc = docs.map((d) => ({ d, s: score(d.title) * 2 + score(d.description ?? "") })).sort((x, y) => y.s - x.s)[0];
    if (doc && doc.s > 0) return answer("KNOWLEDGE", `The ${doc.d.title} covers this${doc.d.description ? `: ${doc.d.description}` : "."}`, [], [{ label: doc.d.title, href: "/me/policies" }]);
    const actions = quickActions(viewer).map((a) => ({ a, s: terms.reduce((n, t) => n + (`${a.label} ${a.keywords}`.toLowerCase().includes(t) ? 1 : 0), 0) })).filter((x) => x.s > 0).sort((x, y) => y.s - x.s);
    if (actions.length) return answer("KNOWLEDGE", "You can do that here:", [], actions.slice(0, 3).map((x) => ({ label: x.a.label, href: x.a.href })), "guide");
  }
  return answer("KNOWLEDGE", "I couldn't find that in your records or the company's help articles. HR can answer it — raise a helpdesk ticket and it will be tracked to a reply.", [], [{ label: "Ask HR", href: "/me/helpdesk?new=1" }, { label: "Help articles", href: "/me/knowledge" }], "guide");
}

const SYSTEM = `You are "Ask BOSS", the assistant inside the BOSS HR app. Rewrite the FACTS below as a short, friendly answer to the employee's QUESTION.
Rules: use only the facts; never add a number, date, name or rule that is not in the facts; if the facts don't answer the question, say so in one sentence;
at most three sentences; plain text, no markdown, no lists; address the employee as "you"; do not mention "facts".`;

/** Answer a question for this viewer. */
export async function ask(viewer: Viewer, question: string): Promise<AssistantAnswer> {
  const q = question.trim().slice(0, 300);
  // A request to do something becomes a proposal to confirm; nothing runs yet.
  const ist = new Date(Date.now() + 330 * 60_000);
  const cmd = parseCommand(q, new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate())));
  if (cmd) {
    const p = await plan(viewer, cmd);
    const intent = cmd.kind === "APPLY_LEAVE" ? "APPLY_LEAVE" : "APPROVALS";
    return p.kind === "proposal" ? { intent, text: p.text, facts: [], links: [], mode: "data", proposal: p.proposal } : answer(intent, p.text, [], p.links ?? [], "guide");
  }
  const u = understand(q);
  const base = await skill(viewer, u);
  // A model only rephrases data answers, and only when every number survives.
  if (aiEnabled() && base.mode === "data" && base.facts.length) {
    const facts = JSON.stringify({ answer: base.text, details: base.facts });
    const res = await aiText({ system: SYSTEM, prompt: `QUESTION: ${q}\nFACTS: ${facts}`, maxTokens: 300 });
    if (res.ok && res.value.trim() && numbersGrounded(res.value, facts)) return { ...base, text: res.value.trim(), mode: "ai" };
  }
  return base;
}
