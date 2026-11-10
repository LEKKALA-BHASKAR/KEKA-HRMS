import assert from "node:assert/strict";
import { createDecipheriv, createECDH, hkdfSync, randomBytes, type ECDH } from "node:crypto";

/**
 * A stand-in for a browser that subscribed to push, for tests: it has the
 * key pair and secret a real one would, and can read a message sent to it.
 * `open` is the inverse of encryptPush, written from RFC 8291 section 3.
 */
export interface TestBrowser {
  endpoint: string;
  keys: { p256dh: string; auth: string };
  /** The body of a push request, back to the text that was sent. Throws if it was not meant for this browser. */
  open(body: Uint8Array): string;
}

export function testBrowser(endpoint = `https://fcm.googleapis.com/fcm/send/test-${randomBytes(8).toString("hex")}`): TestBrowser {
  const ecdh: ECDH = createECDH("prime256v1");
  ecdh.generateKeys();
  const publicKey = ecdh.getPublicKey(), auth = randomBytes(16);
  return {
    endpoint,
    keys: { p256dh: publicKey.toString("base64url"), auth: auth.toString("base64url") },
    open(raw) {
      const body = Buffer.from(raw);
      const salt = body.subarray(0, 16), keyLen = body[20];
      const asPublic = body.subarray(21, 21 + keyLen), sealed = body.subarray(21 + keyLen);
      const ikm = Buffer.from(hkdfSync("sha256", ecdh.computeSecret(asPublic), auth, Buffer.concat([Buffer.from("WebPush: info\0"), publicKey, asPublic]), 32));
      const cek = Buffer.from(hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16));
      const nonce = Buffer.from(hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: nonce\0"), 12));
      const d = createDecipheriv("aes-128-gcm", cek, nonce);
      d.setAuthTag(sealed.subarray(sealed.length - 16));
      const plain = Buffer.concat([d.update(sealed.subarray(0, sealed.length - 16)), d.final()]);
      assert.equal(plain[plain.length - 1], 2, "last-record delimiter");
      return plain.subarray(0, plain.length - 1).toString("utf8");
    },
  };
}
