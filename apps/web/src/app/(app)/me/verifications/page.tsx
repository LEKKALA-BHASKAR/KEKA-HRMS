import { forbidden } from "next/navigation";
import { prisma } from "@keka/db";
import { PERMISSIONS } from "@keka/rbac";
import { requireViewer, can } from "@/lib/context";
import { PageHead, Card, Badge, Empty } from "@/components/ui";
import { VerificationForm, VerificationRevoke } from "@/components/pay-plus-forms";
import { companyUrl } from "@/lib/tenant-host-shared";
import { ymd } from "@/lib/staffing";

export const metadata = { title: "Employment verification — BOSS-HR" };

const SCOPE: Record<string, string> = { EMPLOYMENT: "Employment only", INCOME_BAND: "Employment + income band", INCOME_EXACT: "Employment + exact salary" };

/**
 * Me › Verifications (ADP's automated employment and income verification):
 * give a bank or landlord a link and a PIN to confirm your employment, and
 * your income if you choose — no HR letter needed. You see every view and
 * can withdraw a link at any time.
 */
export default async function VerificationsPage() {
  const viewer = await requireViewer();
  if (!viewer.employee || !can(viewer, PERMISSIONS.VERIFY_EMPLOYMENT_SELF)) forbidden();
  const list = await prisma.employmentVerification.findMany({ where: { tenantId: viewer.tenantId, employeeId: viewer.employee.id }, include: { views: { orderBy: { viewedAt: "desc" } } }, orderBy: { createdAt: "desc" }, take: 30 });
  const now = new Date();
  return (
    <div className="stack gap-4">
      <PageHead title="Employment verification" subtitle="Let a lender or landlord confirm your job and income — with your consent, a PIN and a record of every view" />
      <Card title="New verification link"><VerificationForm base={companyUrl(viewer.tenant.subdomain)} /></Card>
      <Card title="Your links">
        {list.length ? (
          <table className="data">
            <thead><tr><th>Verifier</th><th>Shares</th><th>Valid until</th><th className="num">Views</th><th>Status</th><th /></tr></thead>
            <tbody>{list.map((v) => {
              const live = !v.revokedAt && v.expiresAt > now;
              const ok = v.views.filter((x) => x.ok);
              return (
                <tr key={v.id}>
                  <td className="strong">{v.verifierName}<div className="text-xs muted">{v.purpose}</div></td>
                  <td>{SCOPE[v.scope]}</td>
                  <td>{ymd(v.expiresAt)}</td>
                  <td className="num">{ok.length}{v.views.length > ok.length ? <span className="muted"> ({v.views.length - ok.length} wrong PIN)</span> : null}{ok[0] ? <div className="text-xs muted">last {ymd(ok[0].viewedAt)}</div> : null}</td>
                  <td><Badge tone={live ? "success" : "neutral"}>{v.revokedAt ? "Withdrawn" : live ? "Live" : "Expired"}</Badge></td>
                  <td>{live ? <VerificationRevoke id={v.id} /> : null}</td>
                </tr>
              );
            })}</tbody>
          </table>
        ) : <Empty title="No verifications yet" />}
      </Card>
    </div>
  );
}
