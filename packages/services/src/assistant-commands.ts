/**
 * Ask BOSS commands (Gusto's Gus and ADP's action agent): plain words that
 * ask for something to be done, parsed into a structured proposal the
 * person confirms before anything runs. Pure and tested; the app checks
 * permissions and business rules when it carries the proposal out.
 *
 *   "apply casual leave tomorrow"
 *   "take sick leave from 5 Nov to 7 Nov"
 *   "half day leave on friday (second half)"
 *   "approve Meera's leave" · "approve all leave requests"
 *   "reject Rohan's leave because project deadline"
 */

export type Portion = "FULL_DAY" | "FIRST_HALF" | "SECOND_HALF";
export type Command =
  | { kind: "APPLY_LEAVE"; leaveHint: string | null; from: Date; to: Date; portion: Portion; reason: string | null }
  | { kind: "DECIDE_LEAVE"; decision: "APPROVE" | "REJECT"; who: string | null; all: boolean; note: string | null };

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const LEAVE_WORDS = ["casual", "sick", "earned", "privilege", "annual", "comp off", "compensatory", "maternity", "paternity", "bereavement", "marriage", "floater", "optional", "unpaid", "lop", "birthday"];

const day = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d));
const addDays = (x: Date, n: number) => new Date(x.getTime() + n * 86_400_000);

/** One date expression → a date (today is the person's local date at UTC midnight). */
export function parseDay(text: string, today: Date): Date | null {
  const t = text.trim().toLowerCase().replace(/(\d)(st|nd|rd|th)\b/g, "$1").replace(/[,.]/g, " ").replace(/\s+/g, " ");
  if (t === "today") return today;
  if (t === "tomorrow" || t === "tmrw" || t === "kal") return addDays(today, 1);
  if (t === "day after tomorrow" || t === "parso") return addDays(today, 2);
  const wd = t.match(/^(next |this |coming )?(sun|mon|tue|tues|wed|thu|thur|thurs|fri|sat)[a-z]*$/);
  if (wd) {
    const target = DAYS.findIndex((x) => x.startsWith(wd[2].slice(0, 3)));
    let diff = (target - today.getUTCDay() + 7) % 7;
    if (diff === 0) diff = 7;
    if (wd[1]?.trim() === "next" && diff < 7) diff += 0;
    return addDays(today, diff);
  }
  const iso = t.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (iso) return day(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
  const dm = t.match(/^(\d{1,2}) ([a-z]{3,9})(?: (\d{4}))?$/) ?? null;
  const md = t.match(/^([a-z]{3,9}) (\d{1,2})(?: (\d{4}))?$/) ?? null;
  const slash = t.match(/^(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?$/);
  let d: number | null = null, m: number | null = null, y: number | null = null;
  if (dm) { d = Number(dm[1]); m = MONTHS.indexOf(dm[2].slice(0, 3)); y = dm[3] ? Number(dm[3]) : null; }
  else if (md) { d = Number(md[2]); m = MONTHS.indexOf(md[1].slice(0, 3)); y = md[3] ? Number(md[3]) : null; }
  else if (slash) { d = Number(slash[1]); m = Number(slash[2]) - 1; y = slash[3] ? (slash[3].length === 2 ? 2000 + Number(slash[3]) : Number(slash[3])) : null; }
  if (d === null || m === null || m < 0 || m > 11 || d < 1 || d > 31) return null;
  if (y === null) {
    // No year: the next time that date comes round (today counts).
    y = today.getUTCFullYear();
    if (day(y, m, d) < today) y++;
  }
  const out = day(y, m, d);
  return out.getUTCMonth() === m ? out : null;
}

function leaveHint(t: string): string | null {
  for (const w of LEAVE_WORDS) if (t.includes(w)) return w === "privilege" || w === "annual" ? "earned" : w === "comp off" || w === "compensatory" ? "comp" : w === "lop" ? "unpaid" : w;
  return null;
}

/** Parse a request to act, or null when the text is a question rather than a command. */
export function parseCommand(input: string, today: Date): Command | null {
  const t = input.toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, " ").trim();
  if (!t) return null;

  // ---- Approve / reject leave ----
  const dec = t.match(/^(approve|reject|decline)\s+(all\b[^]*?|[a-z][a-z .]*?)(?:'s)?\s+(?:leave|leaves|leave requests?)\b(?:\s+(?:because|as|reason:?|note:?)\s+(.+))?$/);
  if (dec) {
    const all = /^all\b/.test(dec[2]) || /^(the |my )?(team|pending)\b/.test(dec[2]);
    const who = all ? null : dec[2].replace(/^(the )/, "").trim();
    return { kind: "DECIDE_LEAVE", decision: dec[1] === "approve" ? "APPROVE" : "REJECT", who: who || null, all, note: dec[3]?.trim() || null };
  }

  // ---- Apply leave ----
  const verb = /\b(apply|take|book|request|need|want|mark)\b/.test(t) || /^(half[ -]day|full day|leave)\b/.test(t);
  if (!verb || !/\b(leave|off|chutti|half day|half-day)\b/.test(t)) return null;
  const portion: Portion = /second half|2nd half|afternoon/.test(t) ? "SECOND_HALF" : /half[ -]day|first half|1st half|morning/.test(t) ? "FIRST_HALF" : "FULL_DAY";
  const reasonM = t.match(/\b(?:because|as|for reason|reason:?)\s+(.+)$/);
  const body = reasonM ? t.slice(0, reasonM.index) : t;
  const DATE = "(today|tomorrow|tmrw|kal|parso|day after tomorrow|(?:next |this |coming )?(?:sun|mon|tue|wed|thu|fri|sat)[a-z]*|\\d{4}-\\d{2}-\\d{2}|\\d{1,2}(?:st|nd|rd|th)? [a-z]{3,9}(?: \\d{4})?|[a-z]{3,9} \\d{1,2}(?:st|nd|rd|th)?(?: \\d{4})?|\\d{1,2}[/-]\\d{1,2}(?:[/-]\\d{2,4})?)";
  // "10 to 12 dec" first, so "leave 10" is never read as a month and a day.
  const short = body.match(/(?:from )?\b(\d{1,2})(?:st|nd|rd|th)?\s+(?:to|till|-)\s+(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]{3,9})\b/);
  const range = short ? null : body.match(new RegExp(`(?:from |between )?${DATE}\\s+(?:to|till|until|through|-|and)\\s+${DATE}`));
  let from: Date | null = null, to: Date | null = null;
  if (short) {
    to = parseDay(`${short[2]} ${short[3]}`, today);
    if (to) from = day(to.getUTCFullYear(), to.getUTCMonth(), Number(short[1]));
  } else if (range) {
    from = parseDay(range[1], today);
    // "5 to 7 nov": the month carries back to the first date.
    if (!from && /^\d{1,2}(st|nd|rd|th)?$/.test(range[1]) && range[2]) {
      const end = parseDay(range[2], today);
      if (end) from = day(end.getUTCFullYear(), end.getUTCMonth(), Number(range[1].replace(/\D/g, "")));
    }
    to = parseDay(range[2], today);
  } else {
    // A single date: the first expression that really is a date.
    const re = new RegExp(DATE, "g");
    for (const m of body.matchAll(re)) { const x = parseDay(m[1], today); if (x) { from = to = x; break; } }
  }
  if (!from || !to || to < from) return null;
  return { kind: "APPLY_LEAVE", leaveHint: leaveHint(t), from, to, portion, reason: reasonM ? reasonM[1].trim() : null };
}
