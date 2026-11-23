/**
 * More of Bullhorn's staffing desk, pure and tested:
 * - NPS: promoters (9–10) minus detractors (0–6), as a % of answers;
 * - CV parsing: name, email, phone, skills, years of experience, city and
 *   current title from pasted CV text (an aid to data entry, shown for
 *   checking before saving — never trusted blindly);
 * - client relationship health (Bullhorn Pulse): 0–100 from recency,
 *   timesheet approval speed, invoices paid, growth and fill rate, with the
 *   reasons;
 * - text messaging rules: STOP / END / QUIT / UNSUBSCRIBE / CANCEL sent on
 *   their own opt out, START / YES / UNSTOP opt back in; merge fields.
 */

// ---- NPS --------------------------------------------------------------------------------

export function nps(scores: number[]): { nps: number | null; promoters: number; passives: number; detractors: number; answers: number } {
  const valid = scores.filter((s) => Number.isInteger(s) && s >= 0 && s <= 10);
  const promoters = valid.filter((s) => s >= 9).length, detractors = valid.filter((s) => s <= 6).length;
  return { nps: valid.length ? Math.round(((promoters - detractors) / valid.length) * 100) : null, promoters, passives: valid.length - promoters - detractors, detractors, answers: valid.length };
}

// ---- CV parsing ------------------------------------------------------------------------

export interface ParsedCv { firstName: string | null; lastName: string | null; email: string | null; phone: string | null; skills: string[]; experienceYears: number | null; city: string | null; title: string | null }

const CITIES = ["Bengaluru", "Bangalore", "Mumbai", "Delhi", "New Delhi", "Gurugram", "Gurgaon", "Noida", "Hyderabad", "Chennai", "Pune", "Kolkata", "Ahmedabad", "Kochi", "Coimbatore", "Jaipur", "Chandigarh", "Indore", "Lucknow", "Nagpur", "Visakhapatnam", "Thiruvananthapuram", "Mysuru", "Mysore", "Bhubaneswar", "Vadodara", "Surat", "Mangaluru", "Madurai", "Trichy"];
const CITY_ALIAS: Record<string, string> = { bangalore: "Bengaluru", gurgaon: "Gurugram", mysore: "Mysuru", "new delhi": "Delhi" };
const TITLE_WORDS = /\b(engineer|developer|manager|analyst|consultant|designer|architect|lead|executive|associate|officer|nurse|accountant|specialist|administrator|operator|technician|supervisor|director|intern|scientist|tester|recruiter)\b/i;

/** Pull candidate fields out of pasted CV text, matching skills against the given vocabulary. */
export function parseCv(text: string, vocabulary: string[]): ParsedCv {
  const t = text.replace(/\r/g, "");
  const lines = t.split("\n").map((l) => l.trim()).filter(Boolean);
  const email = t.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/)?.[0]?.toLowerCase() ?? null;
  // Any grouping of a 10-digit mobile (98450 12345, 984-501-2345), with or without +91 / 0.
  const phoneRaw = t.match(/(?:\+?91[\s-]?|\b0)?\b[6-9](?:[\s-]?\d){9}\b/)?.[0] ?? null;
  const phone = phoneRaw ? phoneRaw.replace(/\D/g, "").slice(-10) : null;
  // The name: the first short line of letters only (not a heading like "Resume").
  const nameLine = lines.find((l) => /^[A-Za-z][A-Za-z .'-]{2,40}$/.test(l) && !/^(resume|curriculum vitae|cv|profile|summary)$/i.test(l) && l.split(/\s+/).length <= 4);
  const parts = nameLine ? nameLine.replace(/\./g, " ").split(/\s+/).filter(Boolean) : [];
  const exp = t.match(/(\d{1,2}(?:\.\d)?)\+?\s*(?:years?|yrs?)(?:\s+of)?\s+(?:total\s+)?(?:work\s+|professional\s+|industry\s+)?experience/i) ?? t.match(/experience[^\n\d]{0,20}(\d{1,2}(?:\.\d)?)\+?\s*(?:years?|yrs?)/i);
  const lower = ` ${t.toLowerCase().replace(/[^a-z0-9+#.\s]/g, " ")} `;
  const skills = [...new Set(vocabulary.filter((v) => v.trim().length > 1 && new RegExp(`(^|[^a-z0-9])${v.toLowerCase().replace(/[.+#]/g, (c) => `\\${c}`)}([^a-z0-9]|$)`).test(lower)))];
  let city: string | null = null;
  for (const c of CITIES) if (new RegExp(`\\b${c}\\b`, "i").test(t)) { city = CITY_ALIAS[c.toLowerCase()] ?? c; break; }
  const title = lines.slice(0, 8).find((l) => l !== nameLine && TITLE_WORDS.test(l) && l.length <= 60 && !l.includes("@")) ?? null;
  return { firstName: parts[0] ?? null, lastName: parts.length > 1 ? parts.slice(1).join(" ") : null, email, phone, skills, experienceYears: exp ? Number(exp[1]) : null, city, title };
}

// ---- Client relationship health ----------------------------------------------------------

export interface ClientSignals {
  daysSinceActivity: number | null;
  avgApprovalHours: number | null;
  invoicesIssued: number;
  invoicesPaid: number;
  overdueInvoices: number;
  activeNow: number;
  active90DaysAgo: number;
  fillRate: number | null;
}
export interface ClientHealth { score: number; band: "STRONG" | "STEADY" | "AT_RISK"; reasons: string[] }

/** 0–100: recency 30, approvals 20, payments 25, growth 15, fill 10, with a reason for each signal that moved it. */
export function clientHealth(s: ClientSignals): ClientHealth {
  const reasons: string[] = [];
  let score = 0;
  if (s.daysSinceActivity === null) { reasons.push("No activity yet"); }
  else if (s.daysSinceActivity <= 14) { score += 30; }
  else if (s.daysSinceActivity <= 45) { score += 18; reasons.push(`Quiet for ${s.daysSinceActivity} days`); }
  else { score += 5; reasons.push(`No activity for ${s.daysSinceActivity} days`); }
  if (s.avgApprovalHours === null) score += 12;
  else if (s.avgApprovalHours <= 48) score += 20;
  else if (s.avgApprovalHours <= 120) { score += 10; reasons.push(`Timesheets take ${Math.round(s.avgApprovalHours / 24)} days to approve`); }
  else { score += 2; reasons.push(`Slow to approve timesheets (${Math.round(s.avgApprovalHours / 24)} days)`); }
  if (s.invoicesIssued === 0) score += 15;
  else {
    const paidShare = s.invoicesPaid / s.invoicesIssued;
    score += Math.round(25 * paidShare) - Math.min(15, s.overdueInvoices * 5);
    if (s.overdueInvoices) reasons.push(`${s.overdueInvoices} invoice${s.overdueInvoices === 1 ? "" : "s"} unpaid after 30 days`);
  }
  if (s.activeNow > s.active90DaysAgo) { score += 15; reasons.push(`Growing: ${s.active90DaysAgo} → ${s.activeNow} on assignment`); }
  else if (s.activeNow === s.active90DaysAgo) score += s.activeNow ? 10 : 5;
  else reasons.push(`Shrinking: ${s.active90DaysAgo} → ${s.activeNow} on assignment`);
  if (s.fillRate === null) score += 5;
  else { score += Math.round((s.fillRate / 100) * 10); if (s.fillRate < 50) reasons.push(`Only ${s.fillRate}% of openings filled`); }
  score = Math.max(0, Math.min(100, score));
  return { score, band: score >= 70 ? "STRONG" : score >= 45 ? "STEADY" : "AT_RISK", reasons };
}

// ---- Text messaging -----------------------------------------------------------------------

export type SmsKeyword = "STOP" | "START" | null;
/** An inbound reply that is just a keyword opts out or back in (Bullhorn / TextUs rules). */
export function smsKeyword(body: string): SmsKeyword {
  const w = body.trim().toUpperCase().replace(/[.!]+$/, "");
  if (["STOP", "END", "QUIT", "UNSUBSCRIBE", "CANCEL", "STOPALL"].includes(w)) return "STOP";
  if (["START", "YES", "UNSTOP"].includes(w)) return "START";
  return null;
}

/** {firstName}, {jobTitle}, {client}, {company} — unknown fields are left visible so a mistake shows. */
export function mergeTemplate(template: string, values: Record<string, string | null | undefined>): string {
  return template.replace(/\{(\w+)\}/g, (m, k) => (values[k] ? String(values[k]) : m));
}

/** Indian mobile numbers to E.164 (+91XXXXXXXXXX); null if not one. */
export function normaliseMobile(raw: string | null | undefined): string | null {
  const d = (raw ?? "").replace(/\D/g, "");
  const ten = d.length === 12 && d.startsWith("91") ? d.slice(2) : d.length === 11 && d.startsWith("0") ? d.slice(1) : d;
  return /^[6-9]\d{9}$/.test(ten) ? `+91${ten}` : null;
}
