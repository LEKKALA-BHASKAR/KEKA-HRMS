import { holidayYear, istToday, myPlacement } from "@/app/(app)/home/_lib/data";
import { json, mobileViewer } from "../_lib";

/** GET /api/mobile/v1/holidays?year=2026 — the holiday calendar for your location. */
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const { viewer, error } = await mobileViewer(req);
  if (error) return error;
  const today = istToday();
  const year = Number(new URL(req.url).searchParams.get("year")) || today.year;
  if (year < today.year - 2 || year > today.year + 2) return json({ error: "Pick a nearer year." }, 400);
  const me = await myPlacement(viewer);
  const { rows } = await holidayYear(viewer, year, me?.locationId, today);
  const pad = (n: number) => String(n).padStart(2, "0");
  return json({
    year,
    items: rows.map((h) => {
      const date = `${year}-${pad(h.month + 1)}-${pad(h.day)}`;
      return { id: h.id, name: h.name, date, optional: h.optional, inDays: Math.round((Date.UTC(year, h.month, h.day) - today.date.getTime()) / 86_400_000) };
    }),
  });
}
