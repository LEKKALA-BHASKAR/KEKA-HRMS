import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  base32Encode, base32Decode, hotp, totpAt, totpStep, verifyTotp, otpauthUri, newRecoveryCodes, hashRecoveryCode,
  normaliseRecoveryCode, looksLikeRecoveryCode,
} from "../src/totp";

// RFC 6238 appendix B: the SHA-1 secret is the ASCII string "12345678901234567890".
const RFC_SECRET = Buffer.from("12345678901234567890", "ascii");

describe("RFC test vectors", () => {
  test("HOTP (RFC 4226 appendix D)", () => {
    const expected = ["755224", "287082", "359152", "969429", "338314", "254676", "287922", "162583", "399871", "520489"];
    expected.forEach((code, counter) => assert.equal(hotp(RFC_SECRET, counter), code, `counter ${counter}`));
  });
  test("TOTP (RFC 6238 appendix B, 8 digits)", () => {
    const cases: Array<[number, string]> = [[59, "94287082"], [1111111109, "07081804"], [1111111111, "14050471"], [1234567890, "89005924"], [2000000000, "69279037"], [20000000000, "65353130"]];
    for (const [t, code] of cases) assert.equal(totpAt(RFC_SECRET, t * 1000, 8), code, `T=${t}`);
  });
});

describe("base32 secrets", () => {
  test("round-trip, case and spaces forgiven", () => {
    const b = Buffer.from([0, 1, 2, 250, 251, 252, 253, 254, 255, 9]);
    const s = base32Encode(b);
    assert.deepEqual(base32Decode(s), b);
    assert.deepEqual(base32Decode(s.toLowerCase().replace(/(.{4})/g, "$1 ")), b);
    assert.equal(base32Encode(RFC_SECRET), "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
  });
  test("a non-base32 secret is refused", () => assert.throws(() => base32Decode("not!base32")));
});

describe("verifying a typed code", () => {
  const now = 1_760_000_000_000;
  const code = totpAt(RFC_SECRET, now);
  test("the current code works", () => assert.deepEqual(verifyTotp(RFC_SECRET, code, { now }), { ok: true, step: totpStep(now) }));
  test("one step of clock drift either way is forgiven, two is not", () => {
    assert.equal(verifyTotp(RFC_SECRET, totpAt(RFC_SECRET, now - 30_000), { now }).ok, true);
    assert.equal(verifyTotp(RFC_SECRET, totpAt(RFC_SECRET, now + 30_000), { now }).ok, true);
    assert.equal(verifyTotp(RFC_SECRET, totpAt(RFC_SECRET, now - 90_000), { now }).ok, false);
  });
  test("a code cannot be used twice", () => {
    const first = verifyTotp(RFC_SECRET, code, { now });
    assert.ok(first.ok);
    assert.equal(verifyTotp(RFC_SECRET, code, { now, lastStep: first.ok ? first.step : null }).ok, false);
  });
  test("only six digits are accepted; spaces are fine", () => {
    assert.equal(verifyTotp(RFC_SECRET, `${code.slice(0, 3)} ${code.slice(3)}`, { now }).ok, true);
    assert.equal(verifyTotp(RFC_SECRET, "12345", { now }).ok, false);
    assert.equal(verifyTotp(RFC_SECRET, "abcdef", { now }).ok, false);
  });
});

describe("enrolment and recovery", () => {
  test("the QR payload names the issuer and account", () => {
    const uri = otpauthUri({ issuer: "BOSS HR", account: "meera@acme.test", secret: RFC_SECRET });
    assert.ok(uri.startsWith("otpauth://totp/BOSS%20HR%3Ameera%40acme.test?"));
    assert.ok(uri.includes("secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ") && uri.includes("issuer=BOSS+HR") && uri.includes("digits=6"));
  });
  test("recovery codes are unique, formatted, and only their hashes are kept", () => {
    const { codes, hashes } = newRecoveryCodes();
    assert.equal(codes.length, 10);
    assert.equal(new Set(codes).size, 10);
    for (const c of codes) assert.match(c, /^[a-z0-9]{4}-[a-z0-9]{4}$/);
    assert.equal(hashes[0], hashRecoveryCode(codes[0].toUpperCase()), "case and dash do not matter");
    assert.ok(!hashes.includes(codes[0]));
    assert.equal(normaliseRecoveryCode(" K7MQ-2XFP "), "k7mq2xfp");
    assert.equal(looksLikeRecoveryCode("k7mq-2xfp"), true);
    assert.equal(looksLikeRecoveryCode("123456"), false);
  });
});
