/**
 * Two payslips side by side (ADP's pay-statement comparison): every line
 * matched by its component code, the change in rupees and %, what is new or
 * gone, totals for earnings, deductions and net, and the biggest movers in
 * plain words. Pure, so it is tested on its own.
 */

export interface SlipLine { code: string; name: string; type: string; amount: number }
export interface CompareRow { code: string; name: string; type: string; a: number; b: number; diff: number; pct: number | null; change: "NEW" | "GONE" | "UP" | "DOWN" | "SAME" }
export interface Comparison { rows: CompareRow[]; totals: { earnings: [number, number]; deductions: [number, number]; net: [number, number] }; notes: string[] }

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const ORDER: Record<string, number> = { EARNING: 0, PERK: 1, REIMBURSEMENT: 2, DEDUCTION: 3, EMPLOYER_CONTRIBUTION: 4 };
const inr = (v: number) => `₹${Math.abs(v).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

export function comparePayslips(a: SlipLine[], b: SlipLine[]): Comparison {
  const codes = [...new Set([...a.map((l) => l.code), ...b.map((l) => l.code)])];
  const sum = (ls: SlipLine[], code: string) => r2(ls.filter((l) => l.code === code).reduce((s, l) => s + l.amount, 0));
  const rows: CompareRow[] = codes.map((code) => {
    const la = a.find((l) => l.code === code), lb = b.find((l) => l.code === code);
    const va = sum(a, code), vb = sum(b, code);
    const diff = r2(vb - va);
    const change: CompareRow["change"] = !la ? "NEW" : !lb ? "GONE" : diff > 0 ? "UP" : diff < 0 ? "DOWN" : "SAME";
    return { code, name: (lb ?? la)!.name, type: (lb ?? la)!.type, a: va, b: vb, diff, pct: va !== 0 ? r2((diff / va) * 100) : null, change };
  }).sort((x, y) => (ORDER[x.type] ?? 9) - (ORDER[y.type] ?? 9) || Math.abs(y.diff) - Math.abs(x.diff) || x.name.localeCompare(y.name));
  const tot = (ls: SlipLine[], types: string[]) => r2(ls.filter((l) => types.includes(l.type)).reduce((s, l) => s + l.amount, 0));
  const earnTypes = ["EARNING", "PERK", "REIMBURSEMENT"];
  const totals = {
    earnings: [tot(a, earnTypes), tot(b, earnTypes)] as [number, number],
    deductions: [tot(a, ["DEDUCTION"]), tot(b, ["DEDUCTION"])] as [number, number],
    net: [r2(tot(a, earnTypes) - tot(a, ["DEDUCTION"])), r2(tot(b, earnTypes) - tot(b, ["DEDUCTION"]))] as [number, number],
  };
  const notes: string[] = [];
  const netDiff = r2(totals.net[1] - totals.net[0]);
  notes.push(netDiff === 0 ? "Your take-home is the same." : `Your take-home is ${inr(netDiff)} ${netDiff > 0 ? "higher" : "lower"}.`);
  const movers = rows.filter((r) => r.type !== "EMPLOYER_CONTRIBUTION" && r.change !== "SAME").sort((x, y) => Math.abs(y.diff) - Math.abs(x.diff)).slice(0, 3);
  for (const m of movers) {
    const deduction = m.type === "DEDUCTION";
    if (m.change === "NEW") notes.push(`${m.name} is new: ${inr(m.b)}${deduction ? " deducted" : ""}.`);
    else if (m.change === "GONE") notes.push(`${m.name} (${inr(m.a)}) is not on this payslip.`);
    else notes.push(`${m.name} ${m.diff > 0 ? "went up" : "went down"} by ${inr(m.diff)}${deduction ? (m.diff > 0 ? ", so less reached you" : ", so you kept more") : ""}.`);
  }
  return { rows, totals, notes };
}
