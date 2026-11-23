import Link from "next/link";
import { prisma } from "@keka/db";
import { PERMISSIONS } from "@keka/rbac";
import { labourNeeds, proratedBudget } from "@keka/services";
import { requireAuth } from "@/lib/context";
import { scopedEmployeeWhere } from "@/lib/scope";
import { PageHead, Card, Stat, Badge, Empty } from "@/components/ui";
import { GenerateForm, ApplyRun, DiscardRun, BudgetForm, DriverForm, ImportVolumes } from "./forms";

export const metadata = { title: "Labour planner — BOSS-HR" };

const DAY = 86_400_000;
const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const iso = (d: Date) => d.toISOString().slice(0, 10);
const inr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;
const head = (d: string) => { const x = new Date(`${d}T00:00:00Z`); return <>{WD[x.getUTCDay()]}<div className="text-xs muted">{x.getUTCDate()}</div></>; };

type Row = { employeeId: string; date: string; shiftId: string };
type Gap = { date: string; shiftId: string; short: number; belowMinimum: boolean; reason: "NO_ONE_AVAILABLE" | "BUDGET" };

/**
 * Time › Roster › Labour planner (ADP Workforce Manager): daily business
 * volumes forecast each shift's headcount (within the staffing rules'
 * minimum and maximum); the auto-scheduler drafts a fair roster that meets
 * it within the month's labour budget and labour law; the manager reviews
 * the draft — new shifts highlighted, gaps explained — and applies it.
 */
export default async function LabourPlannerPage({ searchParams }: { searchParams: Promise<{ dept?: string; from?: string; days?: string }> }) {
  const viewer = await requireAuth(PERMISSIONS.SHIFT_MANAGE);
  const t = viewer.tenantId;
  const sp = await searchParams;
  const today = new Date(new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10) + "T00:00:00Z");
  // Default: next Monday.
  const nextMon = new Date(today.getTime() + (((8 - today.getUTCDay()) % 7) || 7) * DAY);
  const from = /^\d{4}-\d{2}-\d{2}$/.test(sp.from ?? "") ? sp.from! : iso(nextMon);
  const days = [7, 14, 28].includes(Number(sp.days)) ? Number(sp.days) : 7;
  const [depts, shifts] = await Promise.all([
    prisma.department.findMany({ where: { tenantId: t }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.shift.findMany({ where: { tenantId: t, isActive: true }, orderBy: { startTime: "asc" } }),
  ]);
  const dept = depts.find((d) => d.id === sp.dept)?.id ?? null;
  const dates = Array.from({ length: days }, (_, i) => iso(new Date(Date.parse(`${from}T00:00:00Z`) + i * DAY)));
  const fromD = new Date(`${from}T00:00:00Z`), toD = new Date(fromD.getTime() + (days - 1) * DAY);
  const [{ needs, forecasts }, run, budgets, drivers] = await Promise.all([
    labourNeeds(t, { departmentId: dept, from, days }),
    prisma.autoScheduleRun.findFirst({ where: { tenantId: t, departmentId: dept, fromDate: fromD, days }, orderBy: { createdAt: "desc" } }),
    prisma.labourBudget.findMany({ where: { tenantId: t, departmentId: dept }, orderBy: [{ year: "desc" }, { month: "desc" }], take: 6 }),
    prisma.demandDriver.findMany({ where: { tenantId: t }, include: { _count: { select: { volumes: true } }, volumes: { orderBy: { date: "desc" }, take: 1, select: { date: true } } }, orderBy: { name: "asc" } }),
  ]);
  const sName = new Map(shifts.map((s) => [s.id, s.name]));
  const sCode = new Map(shifts.map((s) => [s.id, s.code]));
  const deptName = new Map(depts.map((d) => [d.id, d.name]));
  const budget = proratedBudget(budgets.map((b) => ({ year: b.year, month: b.month, amount: Number(b.amount) })), from, days);
  const needShifts = [...new Set(needs.map((n) => n.shiftId))];
  const need = (d: string, s: string) => needs.find((n) => n.date === d && n.shiftId === s);
  const totalTarget = needs.reduce((a, n) => a + n.target, 0);

  // The draft's grid: who works what, new shifts highlighted.
  const proposal = (run?.proposal as Row[] | undefined) ?? [];
  const gaps = (run?.unfilled as Gap[] | undefined) ?? [];
  const people = await prisma.employee.findMany({ where: { AND: [scopedEmployeeWhere(viewer, PERMISSIONS.SHIFT_MANAGE), { status: { notIn: ["EXITED", "PREBOARDING", "INACTIVE"] } }, dept ? { departmentId: dept } : {}] }, select: { id: true, displayName: true, firstName: true, lastName: true, employeeNumber: true }, orderBy: { employeeNumber: "asc" }, take: 300 });
  const ids = people.map((p) => p.id);
  const [rostered, leaves] = await Promise.all([
    prisma.shiftAssignment.findMany({ where: { employeeId: { in: ids }, date: { gte: fromD, lte: toD } }, select: { employeeId: true, date: true, shiftId: true, weeklyOffCode: true } }),
    prisma.leaveRequest.findMany({ where: { employeeId: { in: ids }, status: "APPROVED", fromDate: { lte: toD }, toDate: { gte: fromD } }, select: { employeeId: true, fromDate: true, toDate: true } }),
  ]);
  const cell = new Map<string, { code: string; kind: "new" | "rostered" | "off" | "leave" }>();
  for (const l of leaves) for (const d of dates) if (l.fromDate <= new Date(`${d}T00:00:00Z`) && l.toDate >= new Date(`${d}T00:00:00Z`)) cell.set(`${l.employeeId}|${d}`, { code: "Leave", kind: "leave" });
  for (const a of rostered) cell.set(`${a.employeeId}|${iso(a.date)}`, a.weeklyOffCode === "WO" ? { code: "Off", kind: "off" } : { code: sCode.get(a.shiftId) ?? "•", kind: "rostered" });
  if (run?.status === "DRAFT") for (const p of proposal) cell.set(`${p.employeeId}|${p.date}`, { code: sCode.get(p.shiftId) ?? "•", kind: "new" });
  const gridPeople = people.filter((p) => dates.some((d) => cell.has(`${p.id}|${d}`))).slice(0, 80);
  const filled = (d: string, s: string) => [...rostered.filter((a) => iso(a.date) === d && a.shiftId === s && a.weeklyOffCode !== "WO"), ...(run?.status === "DRAFT" ? proposal.filter((p) => p.date === d && p.shiftId === s) : [])].length;
  const q = (o: Record<string, string | number | null>) => `/attendance/roster/planner?${new URLSearchParams(Object.entries({ dept, from, days, ...o }).filter(([, v]) => v !== null && v !== "").map(([k, v]) => [k, String(v)])).toString()}`;

  return (
    <div className="stack gap-4">
      <PageHead title="Labour planner" subtitle="Forecast demand, schedule to it, stay within budget" actions={<><Link className="btn" href="/attendance/roster">Roster grid</Link><Link className="btn" href="/attendance/roster/ops?tab=rules">Staffing rules</Link></>} />
      <form method="get" action="/attendance/roster/planner" className="row gap-2 wrap">
        <select className="select" name="dept" defaultValue={dept ?? ""} style={{ width: 220 }} aria-label="Department"><option value="">All departments</option>{depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
        <input className="input" type="date" name="from" defaultValue={from} aria-label="From" style={{ width: 170 }} />
        <select className="select" name="days" defaultValue={String(days)} style={{ width: 120 }} aria-label="Days"><option value="7">1 week</option><option value="14">2 weeks</option><option value="28">4 weeks</option></select>
        <button className="btn sm" type="submit">Show</button>
        <Link className="btn sm" href={q({ from: iso(new Date(fromD.getTime() - days * DAY)) })}>← Earlier</Link>
        <Link className="btn sm" href={q({ from: iso(new Date(fromD.getTime() + days * DAY)) })}>Later →</Link>
      </form>

      <div className="grid grid-4">
        <Stat label="People needed (shift-days)" value={totalTarget} meta={`${needShifts.length} shift${needShifts.length === 1 ? "" : "s"} · ${forecasts.length} demand driver${forecasts.length === 1 ? "" : "s"}`} />
        <Stat label="Coverage in draft" value={run ? `${run.coveragePct}%` : "—"} meta={run ? `${run.status === "DRAFT" ? "Draft" : run.status === "APPLIED" ? "Applied" : "Discarded"} · ${run.createdAt.toLocaleDateString("en-IN", { day: "numeric", month: "short" })}` : "Generate a schedule"} />
        <Stat label="Labour budget (period)" value={budget === null ? "—" : inr(budget)} meta={budget === null ? "Set a monthly budget below" : "Pro-rated from the month"} />
        <Stat label="Planned labour cost" value={run ? inr(Number(run.cost)) : "—"} meta={run ? `Already rostered ${inr(Number(run.lockedCost))} + new ${inr(Number(run.cost) - Number(run.lockedCost))}` : undefined} tone={run?.overBudget ? "neg" : undefined} />
      </div>

      <Card title="Demand and headcount" description="Each cell: people needed (rostered so far). The need is the forecast from your demand drivers, never below the staffing rule's minimum or above its maximum.">
        {needs.length ? (
          <div className="table-wrap">
            <table className="data">
              <thead><tr><th>Shift</th>{dates.map((d) => <th key={d} className="num">{head(d)}</th>)}</tr></thead>
              <tbody>
                {needShifts.map((s) => (
                  <tr key={s}>
                    <td className="strong">{sName.get(s)}</td>
                    {dates.map((d) => {
                      const n = need(d, s); const f = filled(d, s);
                      return <td key={d} className="num" title={n ? `Forecast ${n.forecast} · minimum ${n.min}${n.max !== null ? ` · maximum ${n.max}` : ""}` : undefined}>{n ? <><span className="strong">{n.target}</span> <span className="text-xs" style={{ color: f >= n.target ? "var(--success)" : f >= n.min ? "var(--warning)" : "var(--danger)" }}>({f})</span></> : <span className="muted">—</span>}</td>;
                    })}
                  </tr>
                ))}
                {forecasts.map((f) => (
                  <tr key={f.driver.id}>
                    <td className="text-sm muted">{f.driver.name} ({f.driver.unit}){f.history < 14 ? <div className="text-xs">Only {f.history} days of history</div> : null}</td>
                    {f.points.map((p) => <td key={p.date} className="num text-xs muted" title={`80% range ${p.low}–${p.high} · from ${p.basis} past weeks`}>{p.volume.toLocaleString("en-IN")}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Empty title="No demand for these days">Add staffing rules with minimums, or a demand driver with daily volumes, below.</Empty>}
      </Card>

      <Card title="Auto-schedule" description="Minimums first, then the forecast while the budget lasts. Fair (fewest days first), honours approved leave, rostered days and weekly offs, shift preferences, one day off in seven, 48 hours a week, 11 hours' rest between shifts and night limits." action={needs.length ? <GenerateForm departmentId={dept ?? ""} from={from} days={days} /> : undefined}>
        {run ? (
          <div className="stack gap-3">
            <div className="row gap-2 wrap" style={{ alignItems: "center" }}>
              <Badge tone={run.status === "DRAFT" ? "info" : run.status === "APPLIED" ? "success" : "neutral"}>{run.status === "DRAFT" ? "Draft" : run.status === "APPLIED" ? `Applied — ${run.appliedCount} added${run.skippedCount ? `, ${run.skippedCount} skipped` : ""}` : "Discarded"}</Badge>
              <span className="text-sm">{proposal.length} new shift{proposal.length === 1 ? "" : "s"} · {run.coveragePct}% of the need covered</span>
              {run.overBudget ? <Badge tone="danger">Over budget to cover minimums</Badge> : run.budget !== null ? <Badge tone="success">Within budget</Badge> : null}
              {run.status === "DRAFT" ? <><ApplyRun runId={run.id} count={proposal.length} /><DiscardRun runId={run.id} /></> : null}
            </div>
            {gaps.length ? (
              <div>
                <div className="text-sm strong" style={{ marginBottom: 6 }}>Gaps ({gaps.length})</div>
                <div className="row gap-1 wrap">
                  {gaps.slice(0, 40).map((g) => <Badge key={`${g.date}|${g.shiftId}`} tone={g.belowMinimum ? "danger" : "warning"}>{g.date.slice(5)} {sCode.get(g.shiftId)}: {g.short} short · {g.reason === "BUDGET" ? "budget reached" : "nobody available"}{g.belowMinimum ? " · below minimum" : ""}</Badge>)}
                </div>
                <p className="text-xs muted" style={{ marginTop: 6 }}>Below-minimum gaps need cover: post them as open shifts, approve overtime, or bring in staffing.</p>
              </div>
            ) : null}
            {gridPeople.length ? (
              <div className="table-wrap">
                <table className="data">
                  <thead><tr><th>Employee</th>{dates.map((d) => <th key={d} className="num">{head(d)}</th>)}<th className="num">Days</th></tr></thead>
                  <tbody>
                    {gridPeople.map((p) => (
                      <tr key={p.id}>
                        <td className="text-sm">{p.displayName ?? `${p.firstName} ${p.lastName}`}<div className="text-xs muted">{p.employeeNumber}</div></td>
                        {dates.map((d) => {
                          const c = cell.get(`${p.id}|${d}`);
                          return <td key={d} className="num text-xs" style={c?.kind === "new" ? { background: "var(--brand-50, #e8f1fb)", color: "var(--accent, #0968ca)", fontWeight: 700 } : c?.kind === "leave" || c?.kind === "off" ? { color: "var(--text-muted)" } : undefined} title={c?.kind === "new" ? "New in this draft" : c?.kind === "rostered" ? "Already rostered" : undefined}>{c?.code ?? ""}</td>;
                        })}
                        <td className="num text-sm">{dates.filter((d) => { const c = cell.get(`${p.id}|${d}`); return c && (c.kind === "new" || c.kind === "rostered"); }).length}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="text-xs muted" style={{ marginTop: 6 }}>Highlighted = new in this draft; plain = already rostered.</p>
              </div>
            ) : null}
          </div>
        ) : <Empty title="No schedule yet">{needs.length ? "Generate one to see a draft roster for these days." : "Set up demand first."}</Empty>}
      </Card>

      <div className="grid grid-2" style={{ alignItems: "start" }}>
        <Card title="Labour budget" description={dept ? `For ${deptName.get(dept)}` : "For the whole company (pick a department to budget it separately)"}>
          {budgets.length ? (
            <table className="data" style={{ marginBottom: 12 }}><tbody>
              {budgets.map((b) => <tr key={b.id}><td>{new Date(Date.UTC(b.year, b.month - 1, 1)).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" })}</td><td className="num strong">{inr(Number(b.amount))}</td></tr>)}
            </tbody></table>
          ) : null}
          <BudgetForm departmentId={dept ?? ""} month={from.slice(0, 7)} />
        </Card>
        <Card title="Demand drivers" description="What drives staffing: daily volumes and how much one person handles in an hour.">
          {drivers.length ? (
            <table className="data" style={{ marginBottom: 12 }}><tbody>
              {drivers.map((d) => (
                <tr key={d.id} style={d.isActive ? undefined : { opacity: 0.55 }}>
                  <td className="strong">{d.name}<div className="text-xs muted">{Number(d.unitsPerStaffHour)} {d.unit}/person-hour · {sName.get(d.shiftId) ?? "—"}{d.departmentId ? ` · ${deptName.get(d.departmentId)}` : ""}</div></td>
                  <td className="text-sm muted">{d._count.volumes} days{d.volumes[0] ? ` · to ${iso(d.volumes[0].date)}` : ""}</td>
                </tr>
              ))}
            </tbody></table>
          ) : null}
          {drivers.length ? <div style={{ marginBottom: 16 }}><ImportVolumes drivers={drivers.map((d) => ({ value: d.id, label: d.name }))} /></div> : null}
          <details><summary className="text-sm strong" style={{ cursor: "pointer" }}>Add a driver</summary><div style={{ marginTop: 10 }}><DriverForm shifts={shifts.map((s) => ({ value: s.id, label: `${s.name} (${s.startTime}–${s.endTime})` }))} departments={depts.map((d) => ({ value: d.id, label: d.name }))} departmentId={dept ?? ""} /></div></details>
        </Card>
      </div>
    </div>
  );
}
