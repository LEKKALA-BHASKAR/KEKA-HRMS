/**
 * Ask BOSS — understanding a question, deterministically. Every answer the
 * assistant gives comes from the asker's own data and the company's
 * configuration; this decides which of those to look up. It understands
 * plain English and the Hindi words people actually type ("chutti kitni
 * hai", "salary kab aayegi"), and it never needs a language model.
 */

export type AssistantIntent =
  | "LEAVE_BALANCE" | "LEAVE_POLICY" | "APPLY_LEAVE" | "HOLIDAYS" | "PAY" | "PAYDAY" | "TAX"
  | "ATTENDANCE" | "SHIFT" | "MANAGER" | "HR_CONTACT" | "MY_REQUESTS" | "APPROVALS"
  | "VISITORS" | "WHO_IS_OUT" | "HEADCOUNT" | "NOTICE_PERIOD" | "PROBATION"
  | "GREETING" | "HELP" | "KNOWLEDGE";

export interface Understanding {
  intent: AssistantIntent;
  /** Next-best intents, for a "did you mean" row. */
  also: AssistantIntent[];
  /** A leave type word ("casual", "sick"…) when one was named. */
  leaveHint: string | null;
  /** A calendar month (0–11) when one was named. */
  month: number | null;
  /** The words left for a knowledge-base search. */
  terms: string[];
}

const LEAVE_WORDS = ["casual", "sick", "earned", "privilege", "annual", "comp", "compensatory", "maternity", "paternity", "bereavement", "marriage", "floater", "optional", "unpaid", "lop", "medical", "birthday"];
const STOP = new Set(["the", "a", "an", "is", "are", "am", "i", "me", "my", "mine", "we", "our", "to", "of", "for", "in", "on", "at", "do", "does", "did", "can", "could", "how", "what", "when", "where", "which", "who", "why", "please", "pls", "tell", "show", "give", "about", "and", "or", "with", "this", "that", "it", "be", "will", "would", "should", "have", "has", "there", "any", "much", "many", "kya", "hai", "ka", "ki", "ke", "mera", "meri", "mujhe"]);

/** Lowercase words, with punctuation and apostrophes gone ("who's" → "whos"). */
export function tokens(text: string): string[] {
  return text.toLowerCase().normalize("NFKD").replace(/['’]/g, "").replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean);
}

type Rule = { intent: AssistantIntent; all?: RegExp[]; any: RegExp[]; weight?: number };

const LEAVE = /\b(leaves?|chh?utti(yan|yaan)?|time off|pto|vacation)\b/;
const RULES: Rule[] = [
  { intent: "LEAVE_BALANCE", all: [LEAVE], any: [/\bbalance\b/, /\b(left|remaining|available|bachi|baki|baaki)\b/, /\bhow many\b/, /\bkitni\b/, /\bcount\b/], weight: 3 },
  { intent: "LEAVE_POLICY", all: [LEAVE], any: [/\b(policy|rules?|carry|forward|encash\w*|quota|accru\w*|lapse|expire\w*|per year|in a year|entitle\w*|allowed|do we get)\b/], weight: 4 },
  { intent: "APPLY_LEAVE", all: [LEAVE], any: [/\b(apply|take|request|book|chahiye|lena|leni)\b/], weight: 2 },
  { intent: "HOLIDAYS", any: [/\bholidays?\b/, /\bfestivals?\b/, /\b(diwali|deepavali|holi|eid|christmas|pongal|onam|dussehra|ganesh|independence day|republic day)\b/, /\bchh?utti (list|calendar)\b/, /\bpublic holiday\b/], weight: 3 },
  { intent: "PAYDAY", all: [/\b(salary|pay|tankhwah|tankha|paise)\b/], any: [/\b(when|kab|date|day|credit\w*|aayegi|aaegi|come|paid on)\b/], weight: 3 },
  { intent: "PAY", any: [/\bpay ?slips?\b/, /\bsalary\b/, /\bnet pay\b/, /\btake ?home\b/, /\bin ?hand\b/, /\bctc\b/, /\btankh?wah\b/, /\bdeductions?\b/], weight: 2 },
  { intent: "TAX", any: [/\btax(es)?\b/, /\btds\b/, /\b80c\b/, /\bregime\b/, /\bform ?16\b/, /\binvestment declaration\b/, /\bhra\b/], weight: 2 },
  { intent: "ATTENDANCE", any: [/\battendance\b/, /\blate marks?\b/, /\blop\b/, /\bloss of pay\b/, /\bha+[zj]+i?ri\b/, /\bpresent days?\b/, /\babsent\b/, /\bregularis\w*|regulariz\w*/], weight: 2 },
  { intent: "SHIFT", any: [/\bshift\b/, /\boffice (hours|timings?)\b/, /\bwork(ing)? hours\b/, /\btimings?\b/, /\b(start|login) time\b/, /\bgrace\b/], weight: 2 },
  { intent: "MANAGER", any: [/\bmanager\b/, /\breport(ing)? to\b/, /\breporting\b/, /\bwho approves\b/, /\bmy boss\b/], weight: 2 },
  { intent: "HR_CONTACT", any: [/\bhr (contact|person|team|manager|partner)\b/, /\btalk to hr\b/, /\bcontact hr\b/, /\bhrbp\b/], weight: 3 },
  { intent: "MY_REQUESTS", any: [/\bmy requests?\b/, /\bstatus of my\b/, /\bapproved yet\b/, /\bmy (leave|claim|expense|ticket) status\b/, /\bpending requests?\b/], weight: 3 },
  { intent: "APPROVALS", any: [/\bapprovals?\b/, /\bto approve\b/, /\bwaiting (on|for) me\b/, /\bpending (on|with) me\b/, /\binbox\b/], weight: 2 },
  { intent: "VISITORS", any: [/\bvisitors?\b/, /\bguests?\b/, /\breception\b/, /\bgate ?pass\b/, /\bon ?site\b/, /\broll ?call\b/, /\bevacuation\b/], weight: 2 },
  { intent: "WHO_IS_OUT", any: [/\bwho(s| is)? (out|off|on leave|absent|away)\b/, /\bon leave today\b/, /\bout of office\b/, /\bwfh today\b/], weight: 3 },
  { intent: "HEADCOUNT", any: [/\bheadcount\b/, /\bhow many employees\b/, /\bemployee count\b/, /\battrition\b/, /\bjoiners?\b/, /\bnew hires?\b/], weight: 2 },
  { intent: "NOTICE_PERIOD", any: [/\bnotice period\b/, /\bresign\w*\b/, /\blast working day\b/, /\bserving notice\b/], weight: 3 },
  { intent: "PROBATION", any: [/\bprobation\b/, /\bconfirmation\b/, /\bconfirmed\b/], weight: 3 },
  { intent: "HELP", any: [/\bwhat can you do\b/, /\bhelp me\b/, /^help$/, /\bhow (do|does) (this|you) work\b/], weight: 2 },
];

/** Which skill answers a question, and the details it named. */
export function understand(question: string): Understanding {
  const words = tokens(question);
  const text = words.join(" ");
  const scored: Array<{ intent: AssistantIntent; score: number }> = [];
  for (const r of RULES) {
    if (r.all && !r.all.every((re) => re.test(text))) continue;
    const hits = r.any.filter((re) => re.test(text)).length;
    if (hits) scored.push({ intent: r.intent, score: hits * (r.weight ?? 1) });
  }
  // "leave" alone, with nothing else asked, means the balance.
  if (!scored.length && LEAVE.test(text) && words.length <= 4) scored.push({ intent: "LEAVE_BALANCE", score: 1 });
  if (!scored.length && words.length <= 3 && /^(hi|hello|hey|hii+|namaste|namaskar|good (morning|afternoon|evening)|thanks?|thank you)\b/.test(text)) scored.push({ intent: "GREETING", score: 1 });
  scored.sort((a, b) => b.score - a.score);
  const leaveHint = words.find((w) => LEAVE_WORDS.includes(w)) ?? null;
  // A month is a full name or a 3+ letter start of one ("nov", "sept").
  const month = words.map((w) => (w.length >= 3 ? MONTH_NAMES.findIndex((m) => m.startsWith(w)) : -1)).find((i) => i >= 0) ?? null;
  return {
    intent: scored[0]?.intent ?? "KNOWLEDGE",
    also: scored.slice(1, 3).map((s) => s.intent),
    leaveHint,
    month,
    terms: words.filter((w) => !STOP.has(w) && w.length > 2),
  };
}
const MONTH_NAMES = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

/** Questions to offer, by who is asking. */
export function suggestions(role: { employee: boolean; manager: boolean; desk: boolean; hr: boolean }): string[] {
  const out: string[] = [];
  if (role.employee) out.push("How many leaves do I have?", "When is the next holiday?", "Show my last payslip", "What is my shift timing?");
  if (role.manager) out.push("Who is on leave today?", "What is waiting for my approval?");
  if (role.desk) out.push("How many visitors are on site?");
  if (role.hr) out.push("What is our headcount?");
  if (role.employee) out.push("What is the leave policy for casual leave?");
  return out.slice(0, 6);
}

/** Every number in a sentence, normalised ("1,200" → "1200"), for checking an AI answer against its facts. */
export function numbersIn(text: string): string[] {
  return (text.match(/\d[\d,]*(\.\d+)?/g) ?? []).map((n) => String(Number(n.replace(/,/g, ""))));
}

/** True when every number in the answer also appears in the facts it was given. */
export function numbersGrounded(answer: string, facts: string): boolean {
  const known = new Set(numbersIn(facts));
  return numbersIn(answer).every((n) => known.has(n));
}
