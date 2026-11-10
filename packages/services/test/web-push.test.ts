import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { createPublicKey, verify } from "node:crypto";
import {
  encryptPush, vapidToken, buildPushRequest, generateVapidKeys, vapidProblem, isAllowedPushEndpoint, validPushKeys,
  pushPayload, daytimePushTime, pushOutcome, PUSH_MAX_PLAINTEXT,
} from "../src/web-push";
import { testBrowser } from "./_push-browser";

const b = (s: string) => Buffer.from(s, "base64url");

describe("message encryption", () => {
  // RFC 8291 appendix A: the worked example, byte for byte.
  test("RFC 8291 test vector", () => {
    const body = encryptPush(
      { p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4", auth: "BTBZMqHH6r4Tts7J_aSIgg" },
      Buffer.from("When I grow up, I want to be a watermelon"),
      { salt: b("DGv6ra1nlYgDCS1FRnbzlw"), localPrivateKey: b("yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw") },
    );
    assert.equal(
      body.toString("base64url"),
      "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
    );
  });
  test("a browser can read what was sent, and each message is sealed differently", () => {
    const ua = testBrowser();
    const text = JSON.stringify({ title: "छुट्टी मंज़ूर हुई", body: "Your leave for 12 Nov was approved." });
    const one = encryptPush(ua.keys, Buffer.from(text)), two = encryptPush(ua.keys, Buffer.from(text));
    assert.equal(ua.open(one), text);
    assert.equal(ua.open(two), text);
    assert.notDeepEqual(one, two, "fresh salt and key every time");
  });
  test("another browser cannot read it", () => {
    const ua = testBrowser(), other = testBrowser();
    assert.throws(() => other.open(encryptPush(ua.keys, Buffer.from("private"))));
  });
  test("a message over the push services' limit is refused before it is sent", () => {
    const ua = testBrowser();
    assert.ok(encryptPush(ua.keys, Buffer.alloc(PUSH_MAX_PLAINTEXT)).length <= 4096);
    assert.throws(() => encryptPush(ua.keys, Buffer.alloc(PUSH_MAX_PLAINTEXT + 1)), /limit/);
  });
});

describe("server identity (VAPID)", () => {
  const keys = { ...generateVapidKeys(), subject: "mailto:it@acme.test" };
  test("generated keys are usable", () => assert.equal(vapidProblem(keys), null));
  test("the token is signed by the private key and names the push service", () => {
    const now = Date.UTC(2026, 10, 10, 9, 0, 0);
    const [head, body, sig] = vapidToken("https://fcm.googleapis.com", keys, now).split(".");
    assert.deepEqual(JSON.parse(b(head).toString()), { typ: "JWT", alg: "ES256" });
    assert.deepEqual(JSON.parse(b(body).toString()), { aud: "https://fcm.googleapis.com", exp: now / 1000 + 12 * 3600, sub: "mailto:it@acme.test" });
    const pub = b(keys.publicKey);
    const key = createPublicKey({ format: "jwk", key: { kty: "EC", crv: "P-256", x: pub.subarray(1, 33).toString("base64url"), y: pub.subarray(33).toString("base64url") } });
    assert.equal(b(sig).length, 64, "raw r||s, as JWT requires");
    assert.ok(verify("sha256", Buffer.from(`${head}.${body}`), { key, dsaEncoding: "ieee-p1363" }, b(sig)));
  });
  test("misconfiguration is named", () => {
    const other = generateVapidKeys();
    assert.match(vapidProblem({ publicKey: keys.publicKey }) ?? "", /both be set/);
    assert.match(vapidProblem({ ...keys, publicKey: other.publicKey }) ?? "", /does not belong/);
    assert.match(vapidProblem({ ...keys, publicKey: "abc" }) ?? "", /not an uncompressed/);
    assert.match(vapidProblem({ ...keys, privateKey: "abc" }) ?? "", /not a P-256 private key/);
    assert.match(vapidProblem({ ...keys, subject: "it@acme.test" }) ?? "", /mailto/);
    assert.match(vapidProblem({ ...keys, subject: "mailto:<it@acme.test>" }) ?? "", /mailto/);
    assert.equal(vapidProblem({ ...keys, subject: "https://acme.example" }), null);
  });
  test("the request carries what a push service needs", () => {
    const ua = testBrowser();
    const req = buildPushRequest({ target: { endpoint: ua.endpoint, ...ua.keys }, payload: "{\"title\":\"Hi\"}", vapid: keys, urgency: "high", ttlSeconds: 600 });
    assert.equal(req.url, ua.endpoint);
    assert.equal(req.headers["Content-Encoding"], "aes128gcm");
    assert.equal(req.headers.TTL, "600");
    assert.equal(req.headers.Urgency, "high");
    assert.match(req.headers.Authorization, new RegExp(`^vapid t=[\\w-]+\\.[\\w-]+\\.[\\w-]+, k=${keys.publicKey}$`));
    assert.equal(ua.open(req.body), "{\"title\":\"Hi\"}");
  });
});

describe("subscriptions", () => {
  test("only real push services are accepted", () => {
    for (const ok of [
      "https://fcm.googleapis.com/fcm/send/dQw4:APA91b",
      "https://updates.push.services.mozilla.com/wpush/v2/gAAAA",
      "https://wns2-pn1p.notify.windows.com/w/?token=BQYAAAD",
      "https://web.push.apple.com/QGuQyavXutnMH",
    ]) assert.equal(isAllowedPushEndpoint(ok), true, ok);
    for (const bad of [
      "http://fcm.googleapis.com/fcm/send/x",                // not https
      "https://localhost/x", "https://127.0.0.1/x", "https://169.254.169.254/latest/meta-data",
      "https://fcm.googleapis.com.evil.example/x",           // look-alike suffix
      "https://evilfcm.googleapis.com.example/x",
      "https://storage.googleapis.com/x",                    // Google, but not the push service
      "https://notfcm-googleapis.com/x",
      "https://user:pass@fcm.googleapis.com/x",              // credentials
      "https://fcm.googleapis.com:8443/x",                   // odd port
      "https://internal.acme.test/hook", "ftp://fcm.googleapis.com/x", "not a url", "",
      `https://fcm.googleapis.com/${"a".repeat(2100)}`,
    ]) assert.equal(isAllowedPushEndpoint(bad), false, bad);
  });
  test("keys must be the right shape", () => {
    const ua = testBrowser();
    assert.equal(validPushKeys(ua.keys.p256dh, ua.keys.auth), true);
    assert.equal(validPushKeys(ua.keys.p256dh, "c2hvcnQ"), false, "short secret");
    assert.equal(validPushKeys("BAAAA", ua.keys.auth), false, "short key");
    assert.equal(validPushKeys(Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 7)]).toString("base64url"), ua.keys.auth), false, "not on the curve");
    assert.equal(validPushKeys("<script>", ua.keys.auth), false);
  });
  test("what a push service's answer means", () => {
    assert.equal(pushOutcome(201), "sent");
    assert.equal(pushOutcome(200), "sent");
    assert.equal(pushOutcome(410), "gone");
    assert.equal(pushOutcome(404), "gone");
    assert.equal(pushOutcome(403), "rejected", "a signature or key problem is the server's, not the device's");
    assert.equal(pushOutcome(401), "rejected");
    assert.equal(pushOutcome(429), "retry");
    assert.equal(pushOutcome(503), "retry");
    assert.equal(pushOutcome(400), "rejected");
    assert.equal(pushOutcome(413), "rejected");
  });
});

describe("the message", () => {
  test("carries the notification, cut to fit", () => {
    const p = JSON.parse(pushPayload({ id: "n1", kind: "LEAVE", title: "T".repeat(300), body: "B".repeat(2000), link: "/inbox?x=1" }));
    assert.equal(p.id, "n1");
    assert.equal(p.kind, "LEAVE");
    assert.equal(p.title.length, 120);
    assert.equal(p.body.length, 400);
    assert.equal(p.link, "/inbox?x=1");
  });
  test("always fits, even in a three-byte script", () => {
    const json = pushPayload({ id: "n", kind: "ENGAGE", title: "सूचना".repeat(100), body: "विवरण".repeat(400), link: `/${"a".repeat(499)}` });
    assert.ok(Buffer.byteLength(json) <= PUSH_MAX_PLAINTEXT);
  });
  test("never opens another site", () => {
    for (const link of ["https://evil.example/", "//evil.example/", "javascript:alert(1)", "inbox", `/${"a".repeat(600)}`]) {
      assert.equal(JSON.parse(pushPayload({ id: "n", kind: "X", title: "t", link })).link, null, link);
    }
    assert.equal(JSON.parse(pushPayload({ id: "n", kind: "X", title: "t" })).link, null);
  });
});

describe("scheduled notifications keep to the day", () => {
  const ist = (h: number, m = 0, day = 10) => new Date(Date.UTC(2026, 10, day, h, m) - 330 * 60_000);
  test("daytime: at once", () => {
    for (const h of [7, 9, 13, 20]) assert.equal(daytimePushTime(ist(h, 30)).getTime(), ist(h, 30).getTime(), `${h}:30`);
    assert.equal(daytimePushTime(ist(7, 0)).getTime(), ist(7, 0).getTime());
  });
  test("late evening: seven the next morning", () => {
    assert.equal(daytimePushTime(ist(21, 0)).getTime(), ist(7, 0, 11).getTime());
    assert.equal(daytimePushTime(ist(23, 45)).getTime(), ist(7, 0, 11).getTime());
  });
  test("small hours (the nightly jobs): seven the same morning", () => {
    assert.equal(daytimePushTime(ist(1, 30)).getTime(), ist(7, 0).getTime());
    assert.equal(daytimePushTime(ist(6, 59)).getTime(), ist(7, 0).getTime());
  });
});
