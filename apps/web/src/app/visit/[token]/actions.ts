"use server";

import { acceptAgreementByToken } from "@keka/services";
import { throttled, clientIp } from "@/lib/throttle";

/** The visitor accepts the agreement from their pass page. Rate-limited by address. */
export async function acceptPassAgreementAction(_prev: { ok?: boolean; message?: string }, formData: FormData): Promise<{ ok?: boolean; message?: string }> {
  const ip = (await clientIp()) ?? "unknown";
  if (throttled(`pass-accept|${ip}`, 10, 10 * 60_000)) return { ok: false, message: "Too many attempts. Try again in a few minutes." };
  const token = String(formData.get("token") ?? "");
  if (token.length < 20) return { ok: false, message: "This pass is not valid." };
  const res = await acceptAgreementByToken(token);
  return res.ok ? { ok: true, message: "Thank you. You won't be asked again at reception." } : { ok: false, message: res.message };
}
