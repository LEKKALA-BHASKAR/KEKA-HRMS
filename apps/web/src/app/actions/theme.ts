"use server";

import { prisma } from "@keka/db";
import { isThemeValue } from "@keka/services";
import { requireViewer } from "@/lib/context";

/** Save the colour theme this person picked ("" goes back to the default). Only presets and custom:#rrggbb are stored. */
export async function saveThemeAction(value: string): Promise<{ ok: boolean; message: string }> {
  const viewer = await requireViewer();
  const v = String(value ?? "").trim().toLowerCase();
  if (v && !isThemeValue(v)) return { ok: false, message: "That colour can't be used." };
  await prisma.userPreference.upsert({
    where: { userId: viewer.user.id },
    create: { tenantId: viewer.tenantId, userId: viewer.user.id, theme: v || null },
    update: { theme: v || null },
  });
  return { ok: true, message: v ? "Theme saved. It follows you on every device." : "Back to the default theme." };
}
