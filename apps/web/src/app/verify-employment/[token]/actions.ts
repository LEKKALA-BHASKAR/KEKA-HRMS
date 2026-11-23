"use server";

import { verifyEmployment } from "@keka/services";
import { throttled, clientIp } from "@/lib/throttle";
import type { ActionState } from "@/lib/forms";

/** A verifier submits the PIN; on success the statement comes back as plain facts. */
export async function verifyEmploymentAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const ip = (await clientIp()) ?? "unknown";
  if (throttled(`verify-emp|${ip}`, 20, 10 * 60_000)) return { ok: false, message: "Too many attempts. Wait a few minutes." };
  const r = await verifyEmployment(String(fd.get("token") ?? ""), String(fd.get("pin") ?? ""), ip);
  if (!r.ok) return { ok: false, message: r.message };
  const s = r.statement;
  return {
    ok: true, message: "Verified",
    data: {
      company: s.company, employee: s.employee, employeeNumber: s.employeeNumber, status: s.status, designation: s.designation, department: s.department,
      joined: s.joined.toISOString().slice(0, 10), left: s.left ? s.left.toISOString().slice(0, 10) : null, incomeBand: s.incomeBand,
      annualCtc: s.annualCtc, lastNetPay: s.lastNetPay, asOf: s.asOf.toISOString().slice(0, 16).replace("T", " "), verifier: s.verifier, purpose: s.purpose, reference: s.reference,
    },
  };
}
