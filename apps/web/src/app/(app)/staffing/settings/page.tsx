import { forbidden } from "next/navigation";
import { staffingSettings } from "@keka/services";
import { requireViewer } from "@/lib/context";
import { PageHead, Card } from "@/components/ui";
import { staffingAccess } from "@/lib/staffing";
import { StaffingSettingsForm } from "../_forms";

export const metadata = { title: "Staffing settings — BOSS-HR" };

/** Staffing › Settings: the defaults each new placement starts from. */
export default async function StaffingSettingsPage() {
  const viewer = await requireViewer();
  if (!staffingAccess(viewer).settings) forbidden();
  const s = await staffingSettings(viewer.tenantId);
  const v: Record<string, number | string> = {
    defaultBurdenPct: Number(s.defaultBurdenPct), otAfterHours: Number(s.otAfterHours), otPayMultiplier: Number(s.otPayMultiplier), otBillMultiplier: Number(s.otBillMultiplier),
    commissionPct: Number(s.commissionPct), recruiterSplitPct: Number(s.recruiterSplitPct), invoiceTaxPct: Number(s.invoiceTaxPct), invoicePrefix: s.invoicePrefix,
    redeployWindowDays: s.redeployWindowDays, approvalLinkDays: s.approvalLinkDays, minMarginPct: Number(s.minMarginPct),
  };
  return (
    <div className="stack gap-4">
      <PageHead title="Staffing settings" subtitle="New placements start from these; existing ones keep their own" />
      <Card><StaffingSettingsForm s={v} /></Card>
    </div>
  );
}
