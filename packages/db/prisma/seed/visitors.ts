import { randomBytes } from "node:crypto";
import type { PrismaClient, VisitPurpose, VisitStatus, VisitSource } from "@prisma/client";

/**
 * BOSS VMS demo data for Acme: today's front desk (expected, on site, one
 * overstaying, a walk-in waiting for their host, people who have left), a
 * fortnight of history for the log, a watchlist, three devices and their
 * events. Times are relative to now, so the demo always looks like today.
 * Re-running replaces what an earlier run made (tagged by createdBy).
 */

const TAG = "seed-vms";
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const code = () => Array.from(randomBytes(8), (b) => ALPHABET[b % ALPHABET.length]).join("");
const HOUR = 3_600_000, MIN = 60_000, DAY = 86_400_000;

const PEOPLE: Array<{ name: string; company: string; phone: string; email?: string }> = [
  { name: "Rohan Malhotra", company: "Infosys", phone: "9845011001", email: "rohan.m@example.com" },
  { name: "Sana Qureshi", company: "Deloitte", phone: "9845011002", email: "sana.q@example.com" },
  { name: "Vikas Rao", company: "Blue Dart", phone: "9845011003" },
  { name: "Ayesha Khan", company: "Candidate", phone: "9845011004", email: "ayesha.k@example.com" },
  { name: "Daniel Fernandes", company: "Schneider Electric", phone: "9845011005" },
  { name: "Lakshmi Iyer", company: "KPMG", phone: "9845011006", email: "lakshmi.i@example.com" },
  { name: "Manoj Pillai", company: "Facility contractor", phone: "9845011007" },
  { name: "Grace Thomas", company: "Candidate", phone: "9845011008", email: "grace.t@example.com" },
  { name: "Harpreet Singh", company: "Labour inspectorate", phone: "9845011009" },
  { name: "Nisha Kapoor", company: "Accenture", phone: "9845011010", email: "nisha.k@example.com" },
  { name: "Arvind Shetty", company: "Wipro", phone: "9845011011" },
  { name: "Fatima Sheikh", company: "Candidate", phone: "9845011012", email: "fatima.s@example.com" },
];

export async function seedVisitors(prisma: PrismaClient, ctx: { tenantId: string; now?: Date }) {
  const t = ctx.tenantId;
  const now = ctx.now ?? new Date();
  const hosts = await prisma.employee.findMany({ where: { tenantId: t, status: { not: "EXITED" } }, select: { id: true, locationId: true }, orderBy: { employeeNumber: "asc" }, take: 8 });
  if (hosts.length === 0) return { visits: 0 };

  // Replace an earlier run.
  await prisma.vmsEvent.deleteMany({ where: { tenantId: t, externalId: { startsWith: `${TAG}:` } } });
  await prisma.visit.deleteMany({ where: { tenantId: t, createdBy: TAG } });
  await prisma.visitor.deleteMany({ where: { tenantId: t, phone: { in: PEOPLE.map((p) => p.phone) } } });
  await prisma.visitorWatchlist.deleteMany({ where: { tenantId: t, createdBy: TAG } });
  await prisma.vmsDevice.deleteMany({ where: { tenantId: t, serial: { in: ["BLR-GATE-CAM-01", "BLR-LOBBY-TURN-01", "BLR-BAY-CAM-02"] } } });

  const settings = await prisma.vmsSettings.upsert({
    where: { tenantId: t },
    create: { tenantId: t, kioskToken: randomBytes(18).toString("base64url"), nextBadgeNumber: 1001 },
    update: {},
  });
  // The demo has its lobby kiosk switched on.
  if (!settings.kioskToken) await prisma.vmsSettings.update({ where: { tenantId: t }, data: { kioskToken: randomBytes(18).toString("base64url") } });
  let badge = settings.nextBadgeNumber;

  const visitors = await Promise.all(PEOPLE.map((p) => prisma.visitor.create({
    data: { tenantId: t, fullName: p.name, company: p.company, phone: p.phone, email: p.email ?? null, ...(p.company === "Labour inspectorate" ? { idType: "Government ID", idLast4: "7731" } : {}) },
  })));
  const host = (i: number) => hosts[i % hosts.length];

  type Plan = { who: number; host: number; purpose: VisitPurpose; status: VisitStatus; source?: VisitSource; at: number; len: number; inAt?: number; outAt?: number; guests?: number; note?: string; vehicle?: string };
  const plans: Plan[] = [
    // Today: expected later.
    { who: 0, host: 0, purpose: "MEETING", status: "INVITED", at: 1 * HOUR, len: 90, note: "Quarterly review, room 4B" },
    { who: 3, host: 1, purpose: "INTERVIEW", status: "INVITED", at: 2 * HOUR, len: 60, note: "Senior frontend engineer, round 2" },
    { who: 5, host: 2, purpose: "MEETING", status: "INVITED", at: 4 * HOUR, len: 120, guests: 1 },
    // On site now; Daniel overstays.
    { who: 1, host: 3, purpose: "VENDOR", status: "CHECKED_IN", at: -1.5 * HOUR, len: 180, inAt: -80 * MIN, vehicle: "KA03MN4471" },
    { who: 4, host: 4, purpose: "CONTRACTOR", status: "CHECKED_IN", at: -6 * HOUR, len: 120, inAt: -5.5 * HOUR, note: "HVAC maintenance, 3rd floor" },
    // Waiting for the host at the kiosk.
    { who: 2, host: 0, purpose: "DELIVERY", status: "PENDING_APPROVAL", source: "KIOSK", at: -6 * MIN, len: 30 },
    // Left today.
    { who: 6, host: 5, purpose: "CONTRACTOR", status: "CHECKED_OUT", at: -5 * HOUR, len: 60, inAt: -5 * HOUR, outAt: -4 * HOUR },
    { who: 7, host: 1, purpose: "INTERVIEW", status: "CHECKED_OUT", at: -3 * HOUR, len: 60, inAt: -3 * HOUR + 4 * MIN, outAt: -2 * HOUR },
    // History.
    { who: 8, host: 6, purpose: "GOVERNMENT", status: "CHECKED_OUT", at: -2 * DAY, len: 120, inAt: -2 * DAY, outAt: -2 * DAY + 95 * MIN },
    { who: 9, host: 2, purpose: "MEETING", status: "CHECKED_OUT", at: -3 * DAY, len: 60, inAt: -3 * DAY + 5 * MIN, outAt: -3 * DAY + 70 * MIN },
    { who: 10, host: 7, purpose: "VENDOR", status: "NO_SHOW", at: -4 * DAY, len: 60 },
    { who: 11, host: 1, purpose: "INTERVIEW", status: "CHECKED_OUT", at: -6 * DAY, len: 60, inAt: -6 * DAY - 10 * MIN, outAt: -6 * DAY + 55 * MIN },
    { who: 0, host: 0, purpose: "MEETING", status: "CHECKED_OUT", at: -9 * DAY, len: 90, inAt: -9 * DAY, outAt: -9 * DAY + 100 * MIN },
    { who: 9, host: 3, purpose: "MEETING", status: "CANCELLED", at: -11 * DAY, len: 60 },
    { who: 4, host: 4, purpose: "CONTRACTOR", status: "CHECKED_OUT", at: -12 * DAY, len: 240, inAt: -12 * DAY, outAt: -12 * DAY + 4 * HOUR },
  ];

  const made: Array<{ id: string; plan: Plan }> = [];
  for (const p of plans) {
    const h = host(p.host);
    const expectedAt = new Date(now.getTime() + p.at);
    const v = await prisma.visit.create({
      data: {
        tenantId: t, visitorId: visitors[p.who].id, hostEmployeeId: h.id, locationId: h.locationId,
        purpose: p.purpose, purposeNote: p.note ?? null, status: p.status, source: p.source ?? "INVITE",
        expectedAt, expectedUntil: new Date(expectedAt.getTime() + p.len * MIN),
        checkedInAt: p.inAt !== undefined ? new Date(now.getTime() + p.inAt) : null,
        checkedOutAt: p.outAt !== undefined ? new Date(now.getTime() + p.outAt) : null,
        badgeNumber: p.inAt !== undefined ? `${settings.badgePrefix}-${badge++}` : null,
        guests: p.guests ?? 0, vehicleNumber: p.vehicle ?? null,
        passCode: code(), passToken: randomBytes(24).toString("base64url"),
        cancelReason: p.status === "CANCELLED" ? "Meeting moved online" : null,
        createdBy: TAG, createdAt: new Date(expectedAt.getTime() - (p.source === "KIOSK" ? 0 : DAY)),
      },
    });
    made.push({ id: v.id, plan: p });
  }
  await prisma.vmsSettings.update({ where: { tenantId: t }, data: { nextBadgeNumber: badge } });

  await prisma.visitorWatchlist.createMany({
    data: [
      { tenantId: t, fullName: "Suresh Kadam", phone: "9845099001", reason: "Trespass and threats to staff, March 2026 (police complaint 114/26)", action: "BLOCK", createdBy: TAG },
      { tenantId: t, fullName: "Kiran Bhosle", company: "Former contractor", reason: "Contract terminated; escort at all times", action: "ALERT", createdBy: TAG },
    ],
  });

  const site = hosts[0].locationId;
  const [gate, lobby, bay] = await Promise.all([
    prisma.vmsDevice.create({ data: { tenantId: t, locationId: site, name: "Main gate camera", kind: "CAMERA", serial: "BLR-GATE-CAM-01", zone: "Main gate", punchesAttendance: true, lastSeenAt: new Date(now.getTime() - 2 * MIN) } }),
    prisma.vmsDevice.create({ data: { tenantId: t, locationId: site, name: "Lobby turnstile", kind: "ACCESS_CONTROL", serial: "BLR-LOBBY-TURN-01", zone: "Lobby", lastSeenAt: new Date(now.getTime() - 5 * MIN) } }),
    prisma.vmsDevice.create({ data: { tenantId: t, locationId: site, name: "Loading bay camera", kind: "CAMERA", serial: "BLR-BAY-CAM-02", zone: "Loading bay", lastSeenAt: new Date(now.getTime() - 9 * MIN) } }),
  ]);
  let n = 0;
  const ev = (data: Record<string, unknown>) => ({ tenantId: t, locationId: site, externalId: `${TAG}:${++n}`, ...data });
  const onSite = made.filter((m) => m.plan.status === "CHECKED_IN" || m.plan.status === "CHECKED_OUT").slice(0, 4);
  await prisma.vmsEvent.createMany({
    data: [
      ...onSite.map((m) => ev({ deviceId: lobby.id, kind: "ENTRY", occurredAt: new Date(now.getTime() + (m.plan.inAt ?? 0)), visitId: m.id, outcome: "Checked in" })),
      ev({ deviceId: gate.id, kind: "ANPR", occurredAt: new Date(now.getTime() - 82 * MIN), plate: "KA03MN4471", outcome: "Recorded" }),
      ev({ deviceId: bay.id, kind: "OCCUPANCY", occurredAt: new Date(now.getTime() - 15 * MIN), count: 4, outcome: "Recorded" }),
      ev({ deviceId: bay.id, kind: "TAILGATING", occurredAt: new Date(now.getTime() - 22 * MIN), personName: "Unidentified (2 people on one entry)", confidence: 0.88, outcome: "Security alerted" }),
      ev({ deviceId: gate.id, kind: "FACE_UNKNOWN", occurredAt: new Date(now.getTime() - 40 * MIN), confidence: 0.61, outcome: "Recorded" }),
    ],
  });
  return { visits: made.length, devices: 3, events: n };
}
