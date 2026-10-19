/**
 * BOSS VMS — the rules of a visit, as pure functions: pass codes, matching a
 * visitor against the watchlist, when a pass may be used, overstays and the
 * roll-call. The database side is in ./vms.
 */

export type VisitStatusKey = "INVITED" | "PENDING_APPROVAL" | "CHECKED_IN" | "CHECKED_OUT" | "CANCELLED" | "DENIED" | "NO_SHOW";
export type VisitPurposeKey = "MEETING" | "INTERVIEW" | "DELIVERY" | "VENDOR" | "CONTRACTOR" | "GOVERNMENT" | "PERSONAL" | "OTHER";
export type VmsEventKindKey =
  | "FACE_MATCH" | "FACE_UNKNOWN" | "WATCHLIST_MATCH" | "ANPR" | "OCCUPANCY" | "TAILGATING" | "LOITERING" | "DOOR_FORCED" | "ENTRY" | "EXIT" | "OTHER";

export const VISIT_STATUS_LABEL: Record<VisitStatusKey, string> = {
  INVITED: "Expected", PENDING_APPROVAL: "Waiting for host", CHECKED_IN: "On site", CHECKED_OUT: "Left",
  CANCELLED: "Cancelled", DENIED: "Denied", NO_SHOW: "Did not come",
};
export const VISIT_PURPOSE_LABEL: Record<VisitPurposeKey, string> = {
  MEETING: "Meeting", INTERVIEW: "Interview", DELIVERY: "Delivery", VENDOR: "Vendor", CONTRACTOR: "Contractor",
  GOVERNMENT: "Government / inspection", PERSONAL: "Personal", OTHER: "Other",
};
export const VMS_EVENT_LABEL: Record<VmsEventKindKey, string> = {
  FACE_MATCH: "Recognised face", FACE_UNKNOWN: "Unknown face", WATCHLIST_MATCH: "Watchlist match", ANPR: "Number plate",
  OCCUPANCY: "People count", TAILGATING: "Tailgating", LOITERING: "Loitering", DOOR_FORCED: "Door forced",
  ENTRY: "Entry", EXIT: "Exit", OTHER: "Other",
};
/** Events that need a person to look at them. */
export const VMS_ALERT_KINDS: VmsEventKindKey[] = ["WATCHLIST_MATCH", "TAILGATING", "LOITERING", "DOOR_FORCED"];

export const DEFAULT_NDA =
  "I will keep confidential anything I see or hear during this visit, will not photograph or record inside the premises without permission, and will follow the safety instructions of my host and the security staff.";

// ---- Pass codes ---------------------------------------------------------------------

/** No 0/O, 1/I or L, so a code read aloud or off a phone is not mistyped. */
export const PASS_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const PASS_LENGTH = 8;
/** What the QR on a pass holds: the code with a prefix, so a stray QR is not mistaken for one. */
export const PASS_QR_PREFIX = "BOSSVMS:";

/** A pass code from random bytes (at least PASS_LENGTH of them). */
export function makePassCode(bytes: Uint8Array): string {
  if (bytes.length < PASS_LENGTH) throw new Error("Not enough random bytes for a pass code.");
  let s = "";
  for (let i = 0; i < PASS_LENGTH; i++) s += PASS_ALPHABET[bytes[i] % PASS_ALPHABET.length];
  return s;
}

/** "abcd-2345", "ABCD 2345" or a scanned "BOSSVMS:ABCD2345" → "ABCD2345"; anything else → null. */
export function normalisePassCode(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  let s = raw.trim().toUpperCase();
  if (s.startsWith(PASS_QR_PREFIX)) s = s.slice(PASS_QR_PREFIX.length);
  s = s.replace(/[\s-]/g, "");
  if (s.length !== PASS_LENGTH) return null;
  for (const c of s) if (!PASS_ALPHABET.includes(c)) return null;
  return s;
}

/** "ABCD2345" → "ABCD-2345", easier to read out. */
export const formatPassCode = (code: string) => (code.length === PASS_LENGTH ? `${code.slice(0, 4)}-${code.slice(4)}` : code);

export const badgeLabel = (prefix: string, n: number) => `${prefix.trim() || "V"}-${n}`;

// ---- People matching ---------------------------------------------------------------------

/** The last ten digits, which is how an Indian mobile is compared; null when too short to mean anything. */
export function normalisePhone(raw: unknown): string | null {
  if (typeof raw !== "string" && typeof raw !== "number") return null;
  const digits = String(raw).replace(/\D/g, "");
  return digits.length >= 10 ? digits.slice(-10) : null;
}

export function normaliseEmail(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) ? s : null;
}

/** "  Dr. Ravi  K. Kumar " → "dr ravi k kumar". */
export function nameKey(name: string): string {
  return name.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
}

export interface WatchEntry {
  id: string; fullName: string; phone: string | null; email: string | null; idLast4: string | null; company: string | null;
  action: "BLOCK" | "ALERT"; active: boolean;
}
export interface PersonFacts { fullName: string; phone?: string | null; email?: string | null; idLast4?: string | null }

/**
 * Watchlist entries that match a person. A phone or email match is decisive.
 * A name match counts too, unless the entry and the person both carry an ID's
 * last four and they differ — two different people who share a name.
 */
export function watchlistMatches(person: PersonFacts, entries: WatchEntry[]): WatchEntry[] {
  const phone = normalisePhone(person.phone ?? "");
  const email = normaliseEmail(person.email ?? "");
  const name = nameKey(person.fullName);
  const id4 = (person.idLast4 ?? "").trim().toUpperCase() || null;
  return entries.filter((e) => {
    if (!e.active) return false;
    if (phone && normalisePhone(e.phone ?? "") === phone) return true;
    if (email && normaliseEmail(e.email ?? "") === email) return true;
    if (name && nameKey(e.fullName) === name) {
      const e4 = (e.idLast4 ?? "").trim().toUpperCase() || null;
      return !(e4 && id4 && e4 !== id4);
    }
    return false;
  });
}

/** BLOCK beats ALERT; null when nothing matched. */
export function strongestAction(matches: Array<Pick<WatchEntry, "action">>): "BLOCK" | "ALERT" | null {
  if (matches.some((m) => m.action === "BLOCK")) return "BLOCK";
  return matches.length ? "ALERT" : null;
}

// ---- When a pass works -------------------------------------------------------------------------

const IST_MS = 330 * 60_000;
const HOUR = 3_600_000;
/** A pass works from this long before the expected time… */
export const EARLY_ARRIVAL_HOURS = 3;

/** The end of the IST calendar day that contains `at`. */
export function endOfIstDay(at: Date): Date {
  const local = new Date(at.getTime() + IST_MS);
  const end = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + 1);
  return new Date(end - IST_MS);
}

/** …until the end of the expected day (IST), or the expected end if that is later. */
export function passWindow(expectedAt: Date, expectedUntil: Date | null): { from: Date; to: Date } {
  const dayEnd = endOfIstDay(expectedAt);
  const to = expectedUntil && expectedUntil > dayEnd ? expectedUntil : dayEnd;
  return { from: new Date(expectedAt.getTime() - EARLY_ARRIVAL_HOURS * HOUR), to };
}

export type CheckInVerdict = { ok: true } | { ok: false; reason: string };

/** Whether a visit may be checked in now. Watchlist and NDA are checked by the caller. */
export function canCheckIn(visit: { status: VisitStatusKey; expectedAt: Date; expectedUntil: Date | null }, now: Date): CheckInVerdict {
  switch (visit.status) {
    case "PENDING_APPROVAL": return { ok: false, reason: "The host has not approved this visit yet." };
    case "CHECKED_IN": return { ok: false, reason: "This visitor is already checked in." };
    case "CHECKED_OUT": return { ok: false, reason: "This pass has been used. Ask your host for a new invitation." };
    case "CANCELLED": return { ok: false, reason: "This visit was cancelled." };
    case "DENIED": return { ok: false, reason: "Entry was refused for this visit." };
    case "NO_SHOW": return { ok: false, reason: "This pass has expired." };
    case "INVITED": break;
  }
  const w = passWindow(visit.expectedAt, visit.expectedUntil);
  if (now < w.from) return { ok: false, reason: `This pass works from ${istClock(w.from)} on ${istDate(w.from)}.` };
  if (now > w.to) return { ok: false, reason: "This pass has expired. Ask your host for a new invitation." };
  return { ok: true };
}

export function canCheckOut(status: VisitStatusKey): CheckInVerdict {
  return status === "CHECKED_IN" ? { ok: true } : { ok: false, reason: "This visitor is not checked in." };
}

/** On site past the expected end plus the grace period. */
export function isOverstay(visit: { status: VisitStatusKey; checkedInAt: Date | null; expectedUntil: Date | null }, now: Date, graceMinutes: number): boolean {
  if (visit.status !== "CHECKED_IN" || !visit.expectedUntil) return false;
  return now.getTime() > visit.expectedUntil.getTime() + graceMinutes * 60_000;
}

/** Whole minutes on site, so far or in total. */
export function minutesOnSite(checkedInAt: Date | null, checkedOutAt: Date | null, now: Date): number {
  if (!checkedInAt) return 0;
  return Math.max(0, Math.floor(((checkedOutAt ?? now).getTime() - checkedInAt.getTime()) / 60_000));
}

export function formatMinutes(m: number): string {
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60), r = m % 60;
  return r ? `${h} h ${r} min` : `${h} h`;
}

/** Invited or waiting visits whose day is over become no-shows. */
export function isNoShow(visit: { status: VisitStatusKey; expectedAt: Date; expectedUntil: Date | null }, now: Date): boolean {
  if (visit.status !== "INVITED" && visit.status !== "PENDING_APPROVAL") return false;
  return now > passWindow(visit.expectedAt, visit.expectedUntil).to;
}

// ---- Roll-call ----------------------------------------------------------------------------------

export interface RollCallPerson { kind: "EMPLOYEE" | "VISITOR"; id: string; name: string; detail: string; since: Date; extra: number }

/** Everyone to account for in an evacuation: people first by kind, then by name. Visitors' guests count too. */
export function rollCallTotals(people: RollCallPerson[]): { employees: number; visitors: number; guests: number; total: number } {
  const employees = people.filter((p) => p.kind === "EMPLOYEE").length;
  const visitorsList = people.filter((p) => p.kind === "VISITOR");
  const guests = visitorsList.reduce((a, p) => a + p.extra, 0);
  return { employees, visitors: visitorsList.length, guests, total: employees + visitorsList.length + guests };
}

export function sortRollCall(people: RollCallPerson[]): RollCallPerson[] {
  return [...people].sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === "VISITOR" ? -1 : 1));
}

/** Whether the last valid punch of someone's day leaves them in the building. */
export function onSiteFromPunches(punches: Array<{ direction: number; at: Date; remote: boolean }>): { onSite: boolean; since: Date | null } {
  const sorted = [...punches].sort((a, b) => a.at.getTime() - b.at.getTime());
  const last = sorted[sorted.length - 1];
  if (!last || last.direction !== 0 || last.remote) return { onSite: false, since: null };
  return { onSite: true, since: last.at };
}

// ---- Small formatters shared by pages ------------------------------------------------------------

export const istClock = (d: Date) => d.toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: true });
export const istDate = (d: Date) => d.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" });
