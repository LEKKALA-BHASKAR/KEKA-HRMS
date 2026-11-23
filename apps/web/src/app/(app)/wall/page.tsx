import { redirect } from "next/navigation";

type SP = Record<string, string | string[] | undefined>;

/** The company wall is the Home dashboard; older /wall links (with their query) keep working. */
export default async function WallIndex({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) for (const one of Array.isArray(v) ? v : v ? [v] : []) q.append(k, one);
  const s = q.toString();
  redirect(s ? `/?${s}` : "/");
}
