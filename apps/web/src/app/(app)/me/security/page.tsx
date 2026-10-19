import Link from "next/link";
import { prisma } from "@keka/db";
import { otpauthUri, base32Encode, qrSvg, istClock, istDate } from "@keka/services";
import { requireViewer } from "@/lib/context";
import { securityPolicy } from "@/lib/auth-policy";
import { open } from "@/lib/secret-box";
import { PageHead, Card, Badge } from "@/components/ui";
import { StartTotp, ConfirmTotp, DisableTotp, NewRecoveryCodes } from "./forms";

export const metadata = { title: "Sign-in & security — BOSS-HR" };

const OUTCOME: Record<string, string> = {
  OK: "Signed in", BAD_CREDENTIALS: "Wrong password", OTP_SENT: "Code sent", OTP_FAILED: "Wrong code", LOCKED: "Locked out",
  RATE_LIMITED: "Too many attempts", DISABLED: "Login disabled", IP_BLOCKED: "Blocked network", SSO_REQUIRED: "Needs SSO", TOTP_FAILED: "Wrong app code",
};

/** Me › Sign-in & security: the password, authenticator-app codes with recovery codes, and recent sign-ins. */
export default async function SecurityPage() {
  const viewer = await requireViewer();
  const [user, policy, events] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id: viewer.user.id }, select: { email: true, totpSecret: true, totpEnabledAt: true, totpRecoveryHashes: true, passwordChangedAt: true } }),
    securityPolicy(viewer.tenantId),
    prisma.loginEvent.findMany({ where: { userId: viewer.user.id }, orderBy: { createdAt: "desc" }, take: 10, select: { createdAt: true, success: true, outcome: true, ipAddress: true, userAgent: true } }),
  ]);
  const enrolling = !user.totpEnabledAt && !!user.totpSecret;
  const secret = enrolling ? open(user.totpSecret!) : null;
  const uri = secret ? otpauthUri({ issuer: `BOSS HR (${viewer.tenant.name})`, account: user.email, secret }) : null;
  const required = policy.twoFactorPolicy !== "OFF";

  return (
    <div className="stack gap-4" style={{ maxWidth: 900 }}>
      <PageHead title="Sign-in & security" subtitle="Keep your account safe: a strong password, a code from your phone, and a look at recent sign-ins" />

      <Card title="Password" action={<Link className="btn sm" href="/account/password">Change password</Link>}>
        <p className="text-sm muted" style={{ margin: 0 }}>{user.passwordChangedAt ? `Last changed ${istDate(user.passwordChangedAt)}.` : "You have not changed your password since your account was created."}</p>
      </Card>

      <Card
        title={<span className="row gap-2">Authenticator app {user.totpEnabledAt ? <Badge tone="success">On</Badge> : <Badge tone="neutral">Off</Badge>}</span>}
        description="A six-digit code from Google Authenticator, Microsoft Authenticator, Authy or 1Password each time you sign in. It works without signal and is safer than codes by email or SMS."
      >
        {user.totpEnabledAt ? (
          <div className="stack gap-3">
            <p className="text-sm" style={{ margin: 0 }}>On since {istDate(user.totpEnabledAt)}. {user.totpRecoveryHashes.length} of 10 recovery codes left.</p>
            <div className="grid grid-2">
              <NewRecoveryCodes />
              <DisableTotp />
            </div>
          </div>
        ) : enrolling && uri && secret ? (
          <div className="grid grid-2" style={{ alignItems: "start" }}>
            <div className="stack gap-2" style={{ alignItems: "center", textAlign: "center" }}>
              <span style={{ width: 200 }} dangerouslySetInnerHTML={{ __html: qrSvg(uri, { color: "#2a1910", moduleSize: 4 }).replace("<svg ", '<svg style="width:200px;height:200px" ') }} />
              <div className="text-xs muted">Can&apos;t scan? Enter this key in the app:</div>
              <code className="mono text-sm" style={{ wordBreak: "break-all" }}>{base32Encode(secret).replace(/(.{4})/g, "$1 ").trim()}</code>
            </div>
            <ConfirmTotp />
          </div>
        ) : (
          <div className="stack gap-2">
            {required ? <p className="text-sm" style={{ margin: 0 }}>Your company asks for a second step at sign-in. Today it comes by email; an authenticator app is faster and works offline.</p> : null}
            <StartTotp />
          </div>
        )}
      </Card>

      <Card title="Recent sign-ins" description="If you don't recognise one, change your password and sign out of all devices from the account menu.">
        <div className="table-wrap">
          <table className="data">
            <thead><tr><th>When</th><th>Result</th><th>Network</th><th>Device</th></tr></thead>
            <tbody>
              {events.length === 0 ? <tr><td colSpan={4} className="muted">No sign-ins recorded.</td></tr> : events.map((e, i) => (
                <tr key={i}>
                  <td className="text-sm">{istDate(e.createdAt)}, {istClock(e.createdAt)}</td>
                  <td>{e.success ? <Badge tone="success">{OUTCOME[e.outcome] ?? e.outcome}</Badge> : <Badge tone={e.outcome === "OTP_SENT" ? "neutral" : "warning"}>{OUTCOME[e.outcome] ?? e.outcome}</Badge>}</td>
                  <td className="text-sm mono">{e.ipAddress ?? "—"}</td>
                  <td className="text-xs muted" style={{ maxWidth: 320, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{e.userAgent ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
