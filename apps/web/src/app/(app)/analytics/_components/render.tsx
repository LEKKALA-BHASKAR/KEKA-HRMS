import { BarChart, AreaChart, DonutChart } from "@/components/charts";
import type { ChartData } from "@/lib/analytics/data";
import { RawDrawer } from "./raw-drawer";
import { NoData } from "./dashboard";

const DONUT_COLORS: Record<string, string> = {
  Resignation: "#b8732f", Termination: "#6c4fa3", Retirement: "#1f8a70", Absconding: "#b38a14", "End of contract": "#b5482a",
  Permanent: "#b8732f", Contract: "#6c4fa3", Intern: "#1f8a70", Consultant: "#b38a14", None: "#b29d86",
  Voluntary: "#b8732f", Involuntary: "#6c4fa3", Other: "#b29d86",
};

/** Draw a chart from its data, in the size the card gives it. */
export function ChartView({ c, width = 960, height, color, legendBelow }: { c: ChartData; width?: number; height?: number; color?: string; legendBelow?: boolean }) {
  const empty = c.kind === "donut" ? c.rows.every((r) => r.value === 0) : c.rows.length === 0 || (c.kind !== "area" && c.kind !== "combo" && c.rows.every((r) => r.value === 0));
  if (empty) return <NoData />;
  if (c.kind === "donut") {
    return <DonutChart width={width} height={height ?? 300} centre={c.centre} legendBelow={legendBelow}
      parts={c.rows.filter((r) => r.value > 0).map((r) => ({ label: r.label, value: r.value, color: DONUT_COLORS[r.label] }))} />;
  }
  if (c.kind === "area") return <AreaChart points={c.rows} width={width} height={height ?? 340} yLabel={c.yLabel} legend={c.legend} pct={c.pct} />;
  return (
    <BarChart rows={c.rows} width={width} height={height ?? 340} yLabel={c.yLabel} xLabel={c.xLabel} legend={c.legend} pct={c.pct}
      color={color ?? "#b8732f"} series={c.series} line={c.line} title={c.title} />
  );
}

const PAGE = 25;

/** The Raw Data drawer for a chart, if `?raw=` names it. */
export function RawFor({ c, sp, path, qs, linkPeople }: {
  c: ChartData | null; sp: Record<string, string | string[] | undefined>; path: string; qs: string; linkPeople: boolean;
}) {
  if (!c) return null;
  const q = typeof sp.rq === "string" ? sp.rq.trim().toLowerCase() : "";
  const all = c.raw;
  const hits = q ? all.filter((r) => `${r.name} ${r.number} ${r.value}`.toLowerCase().includes(q)) : all;
  const pages = Math.max(1, Math.ceil(hits.length / PAGE));
  const page = Math.min(pages, Math.max(1, Number(sp.rp) || 1));
  const base = `${path}?${qs}${qs ? "&" : ""}raw=${encodeURIComponent(c.key)}`;
  const exportQs = new URLSearchParams(qs);
  exportQs.set("key", c.key);
  exportQs.set("format", "raw");
  return (
    <RawDrawer rows={hits.slice((page - 1) * PAGE, page * PAGE)} total={all.length} filtered={hits.length} page={page} pages={pages}
      valueLabel={c.rawLabel} query={typeof sp.rq === "string" ? sp.rq : ""} baseHref={base} closeHref={`${path}${qs ? `?${qs}` : ""}`}
      downloadHref={`/analytics/export?${exportQs.toString()}`} linkPeople={linkPeople} />
  );
}
