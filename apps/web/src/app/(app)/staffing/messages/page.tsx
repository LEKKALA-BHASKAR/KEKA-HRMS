import Link from "next/link";
import { forbidden } from "next/navigation";
import { prisma } from "@keka/db";
import { normaliseMobile } from "@keka/services";
import { requireViewer } from "@/lib/context";
import { PageHead, Card, Empty, Badge, Stat } from "@/components/ui";
import { staffingAccess, label } from "@/lib/staffing";
import { SmsComposer, type SmsPerson } from "../_plus-forms";

export const metadata = { title: "Text messages — BOSS-HR" };

const TONE = { QUEUED: "neutral", SENT: "success", FAILED: "danger", BLOCKED: "warning", RECEIVED: "info" } as const;

/**
 * Staffing › Messages (Bullhorn's texting): text temps and candidates
 * about shifts and openings — one at a time or a whole shortlist — with
 * merge fields. Replies come back through the SMS webhook; STOP opts a
 * number out and nothing more is sent to it. Opened from a job order, the
 * shortlist is that order's submitted and matching candidates.
 */
export default async function StaffingMessagesPage({ searchParams }: { searchParams: Promise<{ job?: string }> }) {
  const viewer = await requireViewer();
  const access = staffingAccess(viewer);
  if (!access.view) forbidden();
  const sp = await searchParams;
  const t = viewer.tenantId;
  const job = sp.job ? await prisma.staffingJobOrder.findFirst({ where: { id: sp.job, tenantId: t }, select: { id: true, number: true, title: true, skills: true, client: { select: { name: true } }, submissions: { select: { candidateId: true } } } }) : null;
  const [messages, optOuts, counts, candidates] = await Promise.all([
    prisma.smsMessage.findMany({ where: { tenantId: t }, orderBy: { createdAt: "desc" }, take: 60, include: { candidate: { select: { id: true, firstName: true, lastName: true } } } }),
    prisma.smsOptOut.findMany({ where: { tenantId: t }, select: { phone: true } }),
    prisma.smsMessage.groupBy({ by: ["status"], where: { tenantId: t, createdAt: { gte: new Date(Date.now() - 30 * 86_400_000) } }, _count: true }),
    access.manage
      ? prisma.candidate.findMany({
          where: { tenantId: t, phone: { not: null }, ...(job ? { OR: [{ id: { in: job.submissions.map((s) => s.candidateId) } }, { staffingPlacements: { some: { status: "ENDED" } } }] } : { staffingPlacements: { some: {} } }) },
          select: { id: true, firstName: true, lastName: true, phone: true, skills: true, staffingPlacements: { select: { status: true }, take: 3, orderBy: { createdAt: "desc" } } }, orderBy: { firstName: "asc" }, take: 300,
        })
      : Promise.resolve([]),
  ]);
  const out = new Set(optOuts.map((o) => o.phone));
  const n = (s: string) => counts.find((c) => c.status === s)?._count ?? 0;
  const jobSkills = new Set((job?.skills ?? []).map((s) => s.toLowerCase()));
  const ranked = candidates.map((c) => {
    const phone = normaliseMobile(c.phone);
    const skills = Array.isArray(c.skills) ? (c.skills as unknown[]).filter((x): x is string => typeof x === "string") : [];
    const hits = job ? skills.filter((s) => jobSkills.has(s.toLowerCase())).length : 0;
    const submitted = !!job?.submissions.some((s) => s.candidateId === c.id);
    const status = c.staffingPlacements[0]?.status;
    const note = [status ? (status === "ACTIVE" ? "On assignment" : label(status)) : null, submitted ? "Submitted" : null, hits ? `${hits} skill match${hits === 1 ? "" : "es"}` : null].filter(Boolean).join(" · ");
    return { rank: (submitted ? 100 : 0) + hits, person: { id: c.id, name: `${c.firstName} ${c.lastName}`, phone, optedOut: !!phone && out.has(phone), note: note || undefined } };
  });
  // From a job order: submitted candidates first, then by skill match.
  if (job) ranked.sort((a, b) => b.rank - a.rank);
  const people: SmsPerson[] = ranked.map((r) => r.person);
  const preset = job ? `Hi {firstName}, we have a {jobTitle} opening at {client}. Interested? Reply YES and we'll call you. — {company}` : undefined;

  return (
    <div className="stack gap-4">
      <PageHead title="Text messages" subtitle={job ? `Texting about ${job.number} · ${job.title}` : "Texts to temps and candidates, and their replies"} actions={job ? <Link className="btn" href={`/staffing/job-orders/${job.id}`}>Back to job order</Link> : null} />
      <div className="grid grid-4">
        <Stat label="Sent (30 days)" value={n("SENT")} />
        <Stat label="Waiting to send" value={n("QUEUED")} meta={n("QUEUED") ? "Connect an SMS provider to deliver" : undefined} />
        <Stat label="Replies (30 days)" value={n("RECEIVED")} />
        <Stat label="Opted out" value={optOuts.length} meta="Replied STOP" />
      </div>
      <div className="grid grid-2" style={{ alignItems: "start" }}>
        {access.manage ? (
          <Card title="New text" description={job ? "Submitted candidates first, then past temps by skill match" : "Temps and candidates who have been placed"}>
            {people.length ? <SmsComposer people={people} jobTitle={job?.title} client={job?.client.name} preset={preset} /> : <Empty title="Nobody to text">Candidates with a mobile number appear here.</Empty>}
          </Card>
        ) : null}
        <Card title="Recent messages" tight>
          {messages.length ? (
            <table className="data"><tbody>
              {messages.map((m) => (
                <tr key={m.id}>
                  <td style={{ width: 24 }} aria-label={m.direction === "IN" ? "Reply" : "Sent"}>{m.direction === "IN" ? "↩" : "→"}</td>
                  <td>
                    <div className="strong text-sm">{m.candidate ? <Link href={`/hiring/candidates/${m.candidate.id}`}>{m.candidate.firstName} {m.candidate.lastName}</Link> : m.phone}</div>
                    <div className="text-sm" style={{ whiteSpace: "pre-wrap" }}>{m.body}</div>
                    {m.error ? <div className="text-xs muted">{m.error}</div> : null}
                  </td>
                  <td><Badge tone={TONE[m.status]}>{label(m.status)}</Badge><div className="text-xs muted">{m.createdAt.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" })}</div></td>
                </tr>
              ))}
            </tbody></table>
          ) : <Empty title="No messages yet">Texts you send, and replies, appear here.</Empty>}
        </Card>
      </div>
    </div>
  );
}
