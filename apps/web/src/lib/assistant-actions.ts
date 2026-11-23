import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { prisma } from "@keka/db";
import { PERMISSIONS } from "@keka/rbac";
import { type Command } from "@keka/services";
import { can, type Viewer } from "./context";
import { reachesEmployee } from "./time-decide";
import { applyLeaveAction, decideLeaveAction } from "@/app/actions/time";

/**
 * Ask BOSS actions: a parsed command becomes a proposal the person sees in
 * full (previewed with the same rules the leave screens use) and confirms
 * before anything happens. The proposal is a signed token bound to the
 * person, valid for ten minutes and usable once; carrying it out goes
 * through the very same server actions as the screens, so permissions,
 * approval chains and leave rules all apply unchanged.
 */

export interface Proposal { token: string; title: string; confirm: string; lines: string[] }
type Payload =
  | { k: "APPLY"; u: string; exp: number; leaveTypeId: string; from: string; to: string; portion: string; reason: string | null }
  | { k: "DECIDE"; u: string; exp: number; decision: "APPROVE" | "REJECT"; ids: string[]; note: string | null };

const TTL = 10 * 60_000;
const used = new Map<string, number>();
const key = () => { const s = process.env.AUTH_SECRET; if (!s) throw new Error("AUTH_SECRET is not set"); return s; };
const b64 = (s: string) => Buffer.from(s).toString("base64url");
const sign = (data: string) => createHmac("sha256", key()).update(`ask-boss:${data}`).digest("base64url");

function seal(p: Payload): string { const data = b64(JSON.stringify(p)); return `${data}.${sign(data)}`; }
function open(token: string, userId: string): Payload | null {
  const [data, sig] = token.split(".");
  if (!data || !sig) return null;
  const a = Buffer.from(sign(data)), b = Buffer.from(sig);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const p = JSON.parse(Buffer.from(data, "base64url").toString()) as Payload;
    return p.u === userId && p.exp > Date.now() ? p : null;
  } catch { return null; }
}

const fd = (o: Record<string, string | null | undefined>) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) if (v !== null && v !== undefined) f.set(k, v); return f; };
const ymd = (d: Date) => d.toISOString().slice(0, 10);
const nice = (s: string) => new Date(`${s}T00:00:00Z`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const PORTION: Record<string, string> = { FULL_DAY: "", FIRST_HALF: " (first half)", SECOND_HALF: " (second half)" };

export type Planned = { kind: "proposal"; proposal: Proposal; text: string } | { kind: "message"; text: string; links?: Array<{ label: string; href: string }> };

/** Turn a command into a proposal (or say why it can't be done). */
export async function plan(viewer: Viewer, cmd: Command): Promise<Planned> {
  if (cmd.kind === "APPLY_LEAVE") {
    if (!viewer.employee) return { kind: "message", text: "Applying leave needs an employee record, and this login isn't linked to one." };
    const types = await prisma.leaveType.findMany({ where: { tenantId: viewer.tenantId, isHiddenFromEmployee: false }, select: { id: true, name: true }, orderBy: { name: "asc" } });
    const match = cmd.leaveHint ? types.filter((t) => t.name.toLowerCase().includes(cmd.leaveHint!)) : [];
    if (match.length !== 1) {
      return { kind: "message", text: `Which leave? Say it with the type, e.g. "apply ${types[0]?.name.split(" ")[0].toLowerCase() ?? "casual"} leave ${ymd(cmd.from) === ymd(cmd.to) ? "tomorrow" : "from 5 Nov to 7 Nov"}". Your types: ${types.map((t) => t.name).join(", ")}.`, links: [{ label: "Apply on the leave page", href: "/me/leave?apply=1" }] };
    }
    const type = match[0];
    const base = { leaveTypeId: type.id, fromDate: ymd(cmd.from), toDate: ymd(cmd.to), fromPortion: cmd.portion, toPortion: cmd.portion, reason: cmd.reason ?? "Applied through Ask BOSS" };
    const preview = await applyLeaveAction({}, fd({ ...base, intent: "preview" }));
    if (!preview.ok) return { kind: "message", text: `I can't apply that: ${preview.message}`, links: [{ label: "Open the leave page", href: "/me/leave" }] };
    const when = base.fromDate === base.toDate ? `${nice(base.fromDate)}${PORTION[cmd.portion]}` : `${nice(base.fromDate)} to ${nice(base.toDate)}`;
    return {
      kind: "proposal",
      text: `Apply ${type.name} for ${when}?`,
      proposal: {
        token: seal({ k: "APPLY", u: viewer.user.id, exp: Date.now() + TTL, leaveTypeId: type.id, from: base.fromDate, to: base.toDate, portion: cmd.portion, reason: cmd.reason }),
        title: `${type.name}, ${when}`, confirm: "Apply leave", lines: [String(preview.message).replace(/ Ready to submit\.$/, "")],
      },
    };
  }

  // Approve / reject leave
  if (!can(viewer, PERMISSIONS.LEAVE_APPROVE)) return { kind: "message", text: "Approving leave needs a manager's or HR's access, which you don't have." };
  if (cmd.decision === "REJECT" && !cmd.note) return { kind: "message", text: `Give a reason, e.g. "reject ${cmd.who ?? "Rohan"}'s leave because release week".` };
  const pending = await prisma.leaveRequest.findMany({
    where: { tenantId: viewer.tenantId, status: "PENDING", ...(viewer.employee ? { NOT: { employeeId: viewer.employee.id } } : {}) },
    include: { leaveType: { select: { name: true } } },
    orderBy: { fromDate: "asc" }, take: 200,
  });
  const people = new Map((await prisma.employee.findMany({ where: { tenantId: viewer.tenantId, id: { in: [...new Set(pending.map((r) => r.employeeId))] } }, select: { id: true, firstName: true, lastName: true, displayName: true } })).map((e) => [e.id, e]));
  const nameOf = (id: string) => { const e = people.get(id); return e ? e.displayName ?? `${e.firstName} ${e.lastName}` : "Someone"; };
  const search = (id: string) => { const e = people.get(id); return e ? `${e.firstName} ${e.lastName} ${e.displayName ?? ""}`.toLowerCase() : ""; };
  const named = cmd.all ? pending : pending.filter((r) => search(r.employeeId).includes(cmd.who ?? "\u0000"));
  const mine: typeof named = [];
  for (const r of named) if (await reachesEmployee(viewer, r.employeeId, PERMISSIONS.LEAVE_APPROVE)) mine.push(r);
  if (!mine.length) return { kind: "message", text: cmd.all ? "There is no leave waiting for your approval." : `I found no pending leave from "${cmd.who}" that you can decide.`, links: [{ label: "Open your inbox", href: "/inbox" }] };
  const verb = cmd.decision === "APPROVE" ? "Approve" : "Reject";
  const lines = mine.slice(0, 20).map((r) => `${nameOf(r.employeeId)} — ${r.leaveType.name}, ${nice(ymd(r.fromDate))}${ymd(r.fromDate) !== ymd(r.toDate) ? ` to ${nice(ymd(r.toDate))}` : ""} (${Number(r.totalDays)} day${Number(r.totalDays) === 1 ? "" : "s"})`);
  return {
    kind: "proposal",
    text: `${verb} ${mine.length === 1 ? "this leave request" : `these ${mine.length} leave requests`}?`,
    proposal: {
      token: seal({ k: "DECIDE", u: viewer.user.id, exp: Date.now() + TTL, decision: cmd.decision, ids: mine.slice(0, 20).map((r) => r.id), note: cmd.note }),
      title: `${verb} leave`, confirm: `${verb}${mine.length > 1 ? ` all ${Math.min(mine.length, 20)}` : ""}`, lines: [...lines, ...(cmd.note ? [`Reason: ${cmd.note}`] : [])],
    },
  };
}

/** Carry out a confirmed proposal (once). */
export async function carryOut(viewer: Viewer, token: string): Promise<{ ok: boolean; message: string }> {
  const p = open(token, viewer.user.id);
  if (!p) return { ok: false, message: "That confirmation has expired. Ask again." };
  const now = Date.now();
  for (const [k, exp] of used) if (exp < now) used.delete(k);
  if (used.has(token)) return { ok: false, message: "That was already done." };
  used.set(token, p.exp);
  if (p.k === "APPLY") {
    const r = await applyLeaveAction({}, fd({ leaveTypeId: p.leaveTypeId, fromDate: p.from, toDate: p.to, fromPortion: p.portion, toPortion: p.portion, reason: p.reason ?? "Applied through Ask BOSS", intent: "apply" }));
    return { ok: !!r.ok, message: r.message ?? (r.ok ? "Applied." : "That didn't go through.") };
  }
  const results = [];
  for (const id of p.ids) results.push(await decideLeaveAction({}, fd({ requestId: id, decision: p.decision === "APPROVE" ? "approve" : "reject", note: p.note })));
  const done = results.filter((r) => r.ok).length;
  const failed = results.filter((r) => !r.ok).map((r) => r.message);
  return { ok: done > 0, message: `${p.decision === "APPROVE" ? "Approved" : "Rejected"} ${done} of ${p.ids.length}.${failed.length ? ` Not done: ${[...new Set(failed)].join(" ")}` : ""}` };
}
