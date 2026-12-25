// Test helpers (not used by the app): the other end, a browser that says yes and reads what it is sent.
import { createDecipheriv, createECDH, hkdfSync, randomBytes } from "node:crypto";
import type { Browser } from "./push";

export interface Phone extends Browser { secret: string }
export function phone(endpoint: string): Phone {
  const ec = createECDH("prime256v1");
  return { endpoint, p256dh: ec.generateKeys().toString("base64url"), auth: randomBytes(16).toString("base64url"), secret: ec.getPrivateKey().toString("base64url") };
}
/** RFC 8188 and 8291 the other way round, written with other tools than ./push.ts uses, so that a mistake there does not cancel itself out here. */
export function opened(body: Uint8Array, p: Pick<Phone, "p256dh" | "auth" | "secret">): string {
  const b = Buffer.from(body), salt = b.subarray(0, 16), size = b.readUInt32BE(16), pub = b.subarray(21, 21 + b[20]), sealed = b.subarray(21 + b[20]);
  if (sealed.length > size) throw new Error("more than one record");
  const ec = createECDH("prime256v1");
  ec.setPrivateKey(Buffer.from(p.secret, "base64url"));
  const bits = (salt: Buffer, key: Uint8Array, info: Buffer | string, n: number) => Buffer.from(hkdfSync("sha256", key, salt, info, n));
  const ikm = bits(Buffer.from(p.auth, "base64url"), ec.computeSecret(pub), Buffer.concat([Buffer.from("WebPush: info\0"), Buffer.from(p.p256dh, "base64url"), pub]), 32);
  const open = createDecipheriv("aes-128-gcm", bits(salt, ikm, "Content-Encoding: aes128gcm\0", 16), bits(salt, ikm, "Content-Encoding: nonce\0", 12));
  open.setAuthTag(sealed.subarray(-16));
  const plain = Buffer.concat([open.update(sealed.subarray(0, -16)), open.final()]);
  if (plain.at(-1) !== 2) throw new Error("not the last record");
  return plain.subarray(0, -1).toString();
}
