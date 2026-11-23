import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { nps, parseCv, clientHealth, smsKeyword, mergeTemplate, normaliseMobile } from "../src/staffing-plus-math";

describe("NPS", () => {
  test("promoters minus detractors", () => {
    assert.deepEqual(nps([10, 9, 8, 7, 6, 3, 10, 10]), { nps: 25, promoters: 4, passives: 2, detractors: 2, answers: 8 });
    assert.equal(nps([]).nps, null);
    assert.equal(nps([11, -1, 5.5]).answers, 0);
  });
});

describe("CV parsing", () => {
  const cv = `RESUME
Priyanka Raman
Senior Frontend Engineer
priyanka.raman@gmail.com | +91 98450 12345 | Bengaluru, Karnataka

Summary: 6+ years of experience building React and TypeScript apps on AWS.
Skills: React, TypeScript, Node.js, PostgreSQL, Docker
Previously at Infosys, Pune.`;
  const p = parseCv(cv, ["React", "TypeScript", "Node.js", "PostgreSQL", "Docker", "Java", "AWS", "Kubernetes"]);
  test("contact details", () => {
    assert.equal(p.firstName, "Priyanka");
    assert.equal(p.lastName, "Raman");
    assert.equal(p.email, "priyanka.raman@gmail.com");
    assert.equal(p.phone, "9845012345");
  });
  test("experience, skills, city and title", () => {
    assert.equal(p.experienceYears, 6);
    assert.deepEqual(p.skills.sort(), ["AWS", "Docker", "Node.js", "PostgreSQL", "React", "TypeScript"]);
    assert.ok(!p.skills.includes("Java"), "Java is not JavaScript or TypeScript");
    assert.equal(p.city, "Bengaluru", "the first city named, not a past employer's");
    assert.equal(p.title, "Senior Frontend Engineer");
  });
  test("an alias city is normalised and a bare CV yields nulls", () => {
    assert.equal(parseCv("Ravi Kumar\nLives in Bangalore", []).city, "Bengaluru");
    const empty = parseCv("", ["React"]);
    assert.deepEqual([empty.email, empty.phone, empty.firstName, empty.experienceYears], [null, null, null, null]);
  });
});

describe("client health", () => {
  test("an active, prompt, paying, growing client is strong", () => {
    const h = clientHealth({ daysSinceActivity: 3, avgApprovalHours: 20, invoicesIssued: 6, invoicesPaid: 6, overdueInvoices: 0, activeNow: 8, active90DaysAgo: 5, fillRate: 90 });
    assert.equal(h.band, "STRONG");
    assert.ok(h.score >= 90);
    assert.ok(h.reasons.some((r) => /Growing/.test(r)));
  });
  test("a quiet, slow, unpaid, shrinking client is at risk, with the reasons", () => {
    const h = clientHealth({ daysSinceActivity: 70, avgApprovalHours: 200, invoicesIssued: 4, invoicesPaid: 1, overdueInvoices: 3, activeNow: 1, active90DaysAgo: 4, fillRate: 30 });
    assert.equal(h.band, "AT_RISK");
    assert.equal(h.reasons.length, 5);
  });
});

describe("text messaging", () => {
  test("opt-out and opt-in keywords, only on their own", () => {
    assert.equal(smsKeyword(" stop "), "STOP");
    assert.equal(smsKeyword("Unsubscribe."), "STOP");
    assert.equal(smsKeyword("YES"), "START");
    assert.equal(smsKeyword("please stop calling me after 6"), null);
  });
  test("merge fields", () => {
    assert.equal(mergeTemplate("Hi {firstName}, a {jobTitle} role at {client}?", { firstName: "Ravi", jobTitle: "Forklift operator", client: "Bluefin" }), "Hi Ravi, a Forklift operator role at Bluefin?");
    assert.equal(mergeTemplate("Hi {firstName} {oops}", { firstName: "A" }), "Hi A {oops}");
  });
  test("mobile numbers", () => {
    assert.equal(normaliseMobile("098450 12345"), "+919845012345");
    assert.equal(normaliseMobile("+91-98450-12345"), "+919845012345");
    assert.equal(normaliseMobile("12345"), null);
    assert.equal(normaliseMobile("5845012345"), null);
  });
});
