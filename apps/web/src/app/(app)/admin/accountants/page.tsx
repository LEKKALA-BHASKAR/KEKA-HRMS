import { forbidden } from "next/navigation";
import { prisma } from "@keka/db";
import { PERMISSIONS } from "@keka/rbac";
import { requireViewer, can } from "@/lib/context";
import { PageHead, Card, Badge, Empty } from "@/components/ui";
import { GrantForm, RevokeButton } from "./forms";

export const metadata = { title: "Accountant access — BOSS-HR" };
const ymd = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : "—");

/**
 * Settings › Accountant access (Gusto Pro): give an outside accounting firm
 * read-only access to payroll summaries, filings and headcount, for a set
 * time or until revoked, and see every time they looked.
 */
export default async function AccountantsPage() {
  const viewer = await requireViewer();
  if (!can(viewer, PERMISSIONS.PARTNER_ACCESS_MANAGE)) forbidden();
  const [grants, views] = await Promise.all([
    prisma.partnerClientAccess.findMany({ where: { tenantId: viewer.tenantId }, include: { firm: { include: { users: { select: { email: true, name: true, passwordHash: true, lastLoginAt: true } } } } }, orderBy: [{ status: "asc" }, { grantedAt: "desc" }] }),
    prisma.auditLog.findMany({ where: { tenantId: viewer.tenantId, module: "PARTNER", action: "VIEW" }, orderBy: { createdAt: "desc" }, take: 20, select: { id: true, actorLabel: true, summary: true, createdAt: true } }),
  ]);
  const now = new Date();
  return (
    <div className="stack gap-4">
      <PageHead title="Accountant access" subtitle="Let your CA firm see payroll and filings — read-only, for as long as you choose" />
      <Card title="Give a firm access"><GrantForm /></Card>
      <Card title="Firms with access">
        {grants.length ? (
          <table className="data">
            <thead><tr><th>Firm</th><th>People</th><th>Can see</th><th>Until</th><th>Status</th><th /></tr></thead>
            <tbody>{grants.map((g) => {
              const live = g.status === "ACTIVE" && (!g.expiresAt || g.expiresAt > now);
              return (
                <tr key={g.id}>
                  <td className="strong">{g.firm.name}<div className="text-xs muted">since {ymd(g.grantedAt)}</div></td>
                  <td className="text-sm">{g.firm.users.map((u) => <div key={u.email}>{u.name} · {u.email}{u.passwordHash ? "" : " (invited)"}</div>)}</td>
                  <td>{g.scopes.map((x) => <Badge key={x} tone="neutral">{x.toLowerCase()}</Badge>)}</td>
                  <td>{ymd(g.expiresAt)}</td>
                  <td><Badge tone={live ? "success" : "neutral"}>{g.status === "REVOKED" ? "Revoked" : live ? "Active" : "Expired"}</Badge></td>
                  <td>{live ? <RevokeButton id={g.id} /> : null}</td>
                </tr>
              );
            })}</tbody>
          </table>
        ) : <Empty title="No firm has access" />}
      </Card>
      <Card title="Recent views by accountants">
        {views.length ? <table className="data"><tbody>{views.map((v) => <tr key={v.id}><td>{v.createdAt.toISOString().slice(0, 16).replace("T", " ")} UTC</td><td>{v.actorLabel}</td><td className="muted">{v.summary}</td></tr>)}</tbody></table> : <p className="muted text-sm">No views yet.</p>}
      </Card>
    </div>
  );
}
