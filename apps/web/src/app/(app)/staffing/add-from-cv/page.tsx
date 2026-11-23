import Link from "next/link";
import { forbidden } from "next/navigation";
import { requireViewer, can } from "@/lib/context";
import { PERMISSIONS } from "@keka/rbac";
import { PageHead, Card } from "@/components/ui";
import { staffingAccess } from "@/lib/staffing";
import { AddFromCv } from "../_plus-forms";

export const metadata = { title: "Add from CV — BOSS-HR" };

/**
 * Staffing › Add from CV (Bullhorn's resume parser): paste a CV, BOSS
 * reads the name, contact details, title, city, experience and the skills
 * your job orders use, flags a duplicate, and the recruiter checks every
 * field before the candidate is saved. Nothing is saved from the parse alone.
 */
export default async function AddFromCvPage() {
  const viewer = await requireViewer();
  if (!staffingAccess(viewer).manage || !can(viewer, PERMISSIONS.CANDIDATE_MANAGE)) forbidden();
  return (
    <div className="stack gap-4">
      <PageHead title="Add candidate from CV" subtitle="Paste, read, check, save" actions={<Link className="btn" href="/hiring/candidates">All candidates</Link>} />
      <Card><AddFromCv /></Card>
    </div>
  );
}
