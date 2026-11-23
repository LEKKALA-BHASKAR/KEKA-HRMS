import "server-only";
import { prisma } from "@keka/db";
import { PERMISSIONS } from "@keka/rbac";
import { ewaStatus } from "@keka/services";
import { can, type Viewer } from "./context";

/**
 * ADP-style "Intelligent Self-Service" action cards: problems in a person's
 * own records found before they become tickets — a missed clock-out, a
 * leave balance about to run out, missing bank or PAN details, documents
 * to sign or acknowledge, a benefits window closing, an unread payslip, an
 * incomplete profile — each linking straight to the fix. Only the
 * viewer's own data is read.
 */

export type CardTone = "danger" | "warning" | "info";
export interface ActionCard { key: string; tone: CardTone; title: string; detail: string; href: string; cta: string }

const DAY = 86_400_000;
const istToday = () => { const d = new Date(Date.now() + 330 * 60_000); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())); };
const fmt = (d: Date) => d.toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });

export async function actionCards(viewer: Viewer): Promise<ActionCard[]> {
  const emp = viewer.employee;
  if (!emp) return [];
  const tenantId = viewer.tenantId;
  const today = istToday();
  const payrollOn = !viewer.tenant.disabledModules.includes("payroll");
  const [missed, balances, bank, statutory, profile, docs, signatures, windows, payslip, announcements] = await Promise.all([
    prisma.attendanceRecord.findMany({ where: { tenantId, employeeId: emp.id, date: { gte: new Date(today.getTime() - 7 * DAY), lt: today }, firstIn: { not: null }, lastOut: null }, select: { date: true }, orderBy: { date: "desc" } }),
    prisma.leaveBalance.findMany({ where: { employeeId: emp.id, yearStart: { lte: today }, leaveType: { isPaid: true } }, select: { available: true, leaveType: { select: { name: true } } }, orderBy: { yearStart: "desc" } }),
    prisma.employeeBankAccount.findFirst({ where: { employeeId: emp.id, isPrimary: true }, select: { id: true } }),
    prisma.employeeIdentity.findFirst({ where: { employeeId: emp.id, type: "PAN" }, select: { number: true } }),
    prisma.employee.findUnique({ where: { id: emp.id }, select: { profileCompletion: true, status: true } }),
    prisma.orgDocument.count({ where: { tenantId, isPublished: true, requireAck: true, acknowledgements: { none: { employeeId: emp.id } } } }),
    prisma.signatureRecipient.count({ where: { userId: viewer.user.id, status: "PENDING", envelope: { tenantId, status: "SENT" } } }),
    payrollOn ? prisma.benefitEnrollmentWindow.findMany({ where: { tenantId, opensOn: { lte: today }, closesOn: { gte: today }, closedAt: null, OR: [{ employeeId: null }, { employeeId: emp.id }] }, select: { id: true, name: true, closesOn: true } }) : Promise.resolve([]),
    payrollOn ? prisma.payslip.findFirst({ where: { employeeId: emp.id, status: "RELEASED", viewedAt: null, releasedAt: { gte: new Date(today.getTime() - 45 * DAY) } }, select: { year: true, month: true } }) : Promise.resolve(null),
    prisma.announcement.count({ where: { tenantId, status: "PUBLISHED", requireAck: true, reads: { none: { employeeId: emp.id, acknowledgedAt: { not: null } } } } }),
  ]);
  const cards: ActionCard[] = [];
  if (missed.length) cards.push({ key: "missed-punch", tone: "danger", title: missed.length === 1 ? `No clock-out on ${fmt(missed[0].date)}` : `${missed.length} days without a clock-out`, detail: "Ask to correct the time, or the day may count as short.", href: "/me/attendance", cta: "Fix attendance" });
  // Only this leave year's balances (the latest row per type).
  const seen = new Set<string>();
  const low = balances.filter((b) => (seen.has(b.leaveType.name) ? false : (seen.add(b.leaveType.name), true))).filter((b) => Number(b.available) > 0 && Number(b.available) <= 1);
  if (low.length) cards.push({ key: "low-leave", tone: "warning", title: `${low.map((b) => b.leaveType.name).join(", ")} almost used up`, detail: `${low.map((b) => `${Number(b.available)} day${Number(b.available) === 1 ? "" : "s"} of ${b.leaveType.name}`).join(", ")} left.`, href: "/me/leave", cta: "See balances" });
  if (payrollOn && !bank && profile?.status !== "EXITED") cards.push({ key: "bank", tone: "danger", title: "No bank account for your salary", detail: "Add one so your next salary can be paid.", href: "/me/changes", cta: "Add bank details" });
  if (payrollOn && !statutory?.number) cards.push({ key: "pan", tone: "warning", title: "PAN missing", detail: "Without a PAN, tax is deducted at the higher rate (20%).", href: "/me/changes", cta: "Add PAN" });
  if (signatures) cards.push({ key: "sign", tone: "warning", title: `${signatures} document${signatures === 1 ? "" : "s"} to sign`, detail: "Waiting for your signature.", href: "/me/sign", cta: "Sign now" });
  if (docs) cards.push({ key: "policies", tone: "info", title: `${docs} polic${docs === 1 ? "y" : "ies"} to acknowledge`, detail: "Read and confirm you have understood.", href: "/me/policies", cta: "Review" });
  if (announcements) cards.push({ key: "announcements", tone: "info", title: `${announcements} announcement${announcements === 1 ? "" : "s"} to acknowledge`, detail: "Your company asked you to confirm you have read them.", href: "/announcements", cta: "Read" });
  for (const w of windows) {
    const enrolled = await prisma.benefitEnrollment.count({ where: { employeeId: emp.id, windowId: w.id } });
    if (!enrolled) cards.push({ key: `benefits-${w.id}`, tone: "warning", title: `${w.name} closes ${fmt(w.closesOn)}`, detail: "Choose your benefits before the window closes.", href: "/finances/benefits", cta: "Enrol" });
  }
  if (payslip) cards.push({ key: "payslip", tone: "info", title: "Your new payslip is ready", detail: `Pay for ${new Date(Date.UTC(payslip.year, payslip.month - 1, 1)).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" })}.`, href: "/finances/pay/payslips", cta: "View payslip" });
  if (profile && profile.profileCompletion < 80) cards.push({ key: "profile", tone: "info", title: `Profile ${profile.profileCompletion}% complete`, detail: "A complete profile keeps letters, tax and insurance right.", href: "/me/profile-wizard", cta: "Complete it" });
  if (payrollOn && can(viewer, PERMISSIONS.PAY_EWA_REQUEST)) {
    const ewa = await ewaStatus(tenantId, emp.id);
    if (ewa.open && ewa.quote && ewa.quote.available >= ewa.minAmount) cards.push({ key: "ewa", tone: "info", title: `₹${ewa.quote.available.toLocaleString("en-IN")} of your pay is available early`, detail: "Draw part of what you have already earned this month.", href: "/finances/early-pay", cta: "Get it now" });
  }
  const rank: Record<CardTone, number> = { danger: 0, warning: 1, info: 2 };
  return cards.sort((a, b) => rank[a.tone] - rank[b.tone]);
}
