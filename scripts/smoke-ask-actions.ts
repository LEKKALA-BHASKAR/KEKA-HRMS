/**
 * Ask BOSS actions (Gusto's Gus, ADP's action agent): a request in plain
 * words becomes a proposal previewed with the real leave rules; nothing
 * happens until it is confirmed; a confirmation works once, only for the
 * person it was made for, and runs through the same actions and permission
 * checks as the screens. Everything created is undone and balances restored.
 */
import { signInAs, check, section, report } from "./_test-bootstrap";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

async function main() {
  (globalThis as { React?: unknown }).React = await import("react");
  const act = await import("../apps/web/src/app/actions/assistant");
  const svc = await import("@keka/services");
  const tenant = await prisma.tenant.findUniqueOrThrow({ where: { subdomain: "acme" } });
  const meeraU = await prisma.user.findFirstOrThrow({ where: { tenantId: tenant.id, email: "meera.krishnan@acme.test" } });
  const meera = await prisma.employee.findFirstOrThrow({ where: { userId: meeraU.id } });
  const manager = await prisma.employee.findUniqueOrThrow({ where: { id: meera.reportingManagerId! }, include: { user: true } });
  const casual = await prisma.leaveType.findFirstOrThrow({ where: { tenantId: tenant.id, name: { contains: "Casual" } } });
  const balanceBefore = await prisma.leaveBalance.findFirst({ where: { employeeId: meera.id, leaveTypeId: casual.id }, orderBy: { yearStart: "desc" } });
  const since = new Date();

  // A weekday about three weeks out, so notice rules are met.
  const ist = new Date(Date.now() + 330 * 60_000);
  const target = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() + 21));
  while (target.getUTCDay() === 0 || target.getUTCDay() === 6) target.setUTCDate(target.getUTCDate() + 1);
  const said = `${target.getUTCDate()} ${MONTHS[target.getUTCMonth()]}`;
  const created: string[] = [];

  console.log("\nAsk BOSS actions\n" + "=".repeat(72));
  try {
    section("Apply leave by asking");
    await signInAs("meera.krishnan@acme.test");
    const noType = await act.askBossAction("apply leave tomorrow");
    check("Without a leave type, it asks which one", !("error" in noType) && !noType.proposal && /Which leave/.test(noType.text), "error" in noType ? noType.error : noType.text);
    const ans = await act.askBossAction(`apply casual leave on ${said} because family function`);
    const proposal = "error" in ans ? undefined : ans.proposal;
    check("A command becomes a proposal with the real preview (days and balance)", !!proposal && /Casual/.test(proposal.title) && proposal.lines.some((l) => /day/.test(l)), "error" in ans ? ans.error : JSON.stringify(proposal));
    check("Nothing is applied before confirming", (await prisma.leaveRequest.count({ where: { employeeId: meera.id, createdAt: { gte: since } } })) === 0);
    await signInAs("vikram.menon@acme.test");
    const stolen = await act.confirmBossAction(proposal!.token);
    check("Someone else cannot use Meera's confirmation", stolen.ok === false);
    await signInAs("meera.krishnan@acme.test");
    const tampered = await act.confirmBossAction(proposal!.token.replace(/.$/, (c) => (c === "A" ? "B" : "A")));
    check("A tampered confirmation is refused", tampered.ok === false);
    const done = await act.confirmBossAction(proposal!.token);
    const req = await prisma.leaveRequest.findFirst({ where: { employeeId: meera.id, createdAt: { gte: since } } });
    if (req) created.push(req.id);
    check("Confirming applies it, through the normal leave rules", done.ok === true && !!req && req.status === "PENDING" && req.reason === "family function", done.message);
    check("The same confirmation does not work twice", (await act.confirmBossAction(proposal!.token)).ok === false);
    const tooLong = await act.askBossAction(`apply casual leave from ${said} to ${new Date(target.getTime() + 40 * 86_400_000).getUTCDate()} ${MONTHS[new Date(target.getTime() + 40 * 86_400_000).getUTCMonth()]} because trip`);
    check("A request the rules refuse is explained, not proposed", !("error" in tooLong) && !tooLong.proposal && /can't apply/.test(tooLong.text), "error" in tooLong ? tooLong.error : tooLong.text);

    section("Approve or reject by asking");
    const empTry = await act.askBossAction("approve all leave requests");
    check("An employee is told approving needs a manager's access", !("error" in empTry) && !empTry.proposal && /access/.test(empTry.text));
    await signInAs(manager.user!.email);
    const noReason = await act.askBossAction("reject Meera's leave");
    check("Rejecting asks for a reason first", !("error" in noReason) && !noReason.proposal && /reason/.test(noReason.text));
    const ap = await act.askBossAction("approve Meera's leave");
    const ok = "error" in ap ? undefined : ap.proposal;
    check("Her manager gets a proposal listing her pending leave", !!ok && ok.lines.some((l) => /Meera/.test(l) && /Casual/.test(l)), "error" in ap ? ap.error : ap.text);
    const res = await act.confirmBossAction(ok!.token);
    const after = req ? await prisma.leaveRequest.findUniqueOrThrow({ where: { id: req.id } }) : null;
    check("Confirming approves it", res.ok === true && (after?.status === "APPROVED" || /Approved 1/.test(res.message)), `${res.message} → ${after?.status}`);
    const none = await act.askBossAction("approve Nobody Imaginary's leave");
    check("A name with nothing pending says so", !("error" in none) && !none.proposal && /no pending leave/.test(none.text));
    const q = await act.askBossAction("how many casual leaves do I have");
    check("Questions are still answered, not turned into actions", !("error" in q) && !q.proposal);
  } finally {
    for (const id of created) {
      await svc.cancelLeave({ requestId: id, reason: "Smoke test clean-up" }).catch(() => null);
      await prisma.leaveLedgerEntry.deleteMany({ where: { requestId: id } });
      await prisma.leaveRequest.deleteMany({ where: { id } });
    }
    if (balanceBefore) await svc.recomputeBalance(meera.id, casual.id, balanceBefore.yearStart);
    const balanceAfter = balanceBefore ? await prisma.leaveBalance.findUnique({ where: { id: balanceBefore.id } }) : null;
    console.log(`  (balance restored: ${balanceBefore?.available} → ${balanceAfter?.available})`);
    await prisma.notification.deleteMany({ where: { tenantId: tenant.id, createdAt: { gte: since }, OR: [{ userId: meeraU.id }, { userId: manager.userId ?? "" }] } });
    await prisma.$disconnect();
  }
  report("ask boss actions");
}

main().catch((e) => { console.error(e); process.exit(1); });
