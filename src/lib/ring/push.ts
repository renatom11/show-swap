// Standard Web Push, with what the platform has (WebCrypto works the same in Node and on Cloudflare) and nothing installed:
//   RFC 8291 + 8188  what a phone is sent is encrypted for that browser alone, "aes128gcm" in one record. The push service in between reads nothing
//   RFC 8292         VAPID: this site signs who it is, with a key pair of its own (ES256). Its contact is the site's address, never an e-mail
//   RFC 8030         TTL (how long it is worth delivering), Urgency, and Topic (a newer one replaces one that still waits)
// ./push.test.ts checks this against the example printed in RFC 8291.

type Bytes = Uint8Array<ArrayBuffer>;
/** One browser, as it gave itself. */
export interface Browser { endpoint: string; p256dh: string; auth: string }
/** This site's own pair. `d` is the secret half: it never leaves src/lib/data/ring.ts. */
export interface Keys { pub: string; d: string }
export interface Sending { ttl: number; urgency: "normal" | "high"; topic: string }

const text = (s: string): Bytes => new TextEncoder().encode(s) as Bytes;
export const toB64 = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b as ArrayBuffer))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export function fromB64(s: string): Bytes {
  if (!/^[A-Za-z0-9_-]*$/.test(s)) throw new Error("not base64url");
  return Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)) as Bytes;
}
const join = (...parts: Uint8Array[]): Bytes => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out as Bytes;
};

// ---------------------------------------------------------------- where it may be sent

/** The push services of the browsers there are: Chrome, Edge on Android, Samsung and Opera (Google), Firefox, Safari, Edge on Windows. */
const HOSTS = ["fcm.googleapis.com"], UNDER = [".push.services.mozilla.com", ".push.apple.com", ".notify.windows.com"];
/** For a test on this computer: "127.0.0.1:3299". Not in a production build and not on Cloudflare, whatever the environment says. */
const testHost = () => (process.env.NODE_ENV !== "production" && globalThis.navigator?.userAgent !== "Cloudflare-Workers" && process.env.SHOWSWAP_PUSH_TEST_HOST) || "";
/**
 * The address comes from whoever is signed in, and the server is going to call it. So it is one of the services above or nothing: https, their
 * usual port, no name and password in it. Asked when it is saved and again before each sending.
 */
export function pushAddress(endpoint: unknown): string | null {
  if (typeof endpoint !== "string" || endpoint.length > 1000) return null;
  let url: URL;
  try { url = new URL(endpoint); } catch { return null; }
  if (url.username || url.password || url.hash) return null;
  const test = testHost();
  if (test && url.protocol === "http:" && url.host === test) return url.href;
  // A name with a dot at its end is another way to write the same host, and another key for the same browser.
  return url.protocol === "https:" && !url.port && (HOSTS.includes(url.hostname) || UNDER.some((u) => url.hostname.endsWith(u))) ? url.href : null;
}
/** Safari counts every push that shows nothing, and takes the permission away for it. */
export const mustShow = (endpoint: string) => { try { return new URL(endpoint).hostname.endsWith(".push.apple.com"); } catch { return false; } };

/** What a browser gives as its keys: a point on P-256, not compressed, and 16 bytes. */
export async function goodKeys({ p256dh, auth }: Pick<Browser, "p256dh" | "auth">): Promise<boolean> {
  try {
    const pub = fromB64(p256dh);
    if (pub.length !== 65 || pub[0] !== 4 || fromB64(auth).length !== 16) return false;
    await crypto.subtle.importKey("raw", pub, { name: "ECDH", namedCurve: "P-256" }, false, []);
    return true;
  } catch { return false; }
}

// ---------------------------------------------------------------- RFC 8291: what is in it

const jwk = (k: Keys, d = true) => {
  const pub = fromB64(k.pub);
  return { kty: "EC", crv: "P-256", x: toB64(pub.slice(1, 33)), y: toB64(pub.slice(33)), ...(d && { d: k.d }) };
};
async function hkdf(salt: Bytes, key: Bytes, info: Bytes, bytes: number): Promise<Bytes> {
  const k = await crypto.subtle.importKey("raw", key, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, k, bytes * 8));
}
export async function newKeys(use: "ECDH" | "ECDSA" = "ECDSA"): Promise<Keys> {
  const pair = await crypto.subtle.generateKey({ name: use, namedCurve: "P-256" }, true, use === "ECDH" ? ["deriveBits"] : ["sign", "verify"]) as CryptoKeyPair;
  const k = await crypto.subtle.exportKey("jwk", pair.privateKey) as JsonWebKey;
  return { pub: toB64(join(Uint8Array.of(4), fromB64(k.x!), fromB64(k.y!))), d: k.d! };
}
const RECORD = 4096;
/** `mine` and `salt` are new for every message. Only the test gives them. */
export async function encrypt(what: string, to: Pick<Browser, "p256dh" | "auth">, mine?: Keys, salt: Bytes = crypto.getRandomValues(new Uint8Array(16))): Promise<Bytes> {
  const plain = text(what), theirs = fromB64(to.p256dh), me = mine ?? await newKeys("ECDH"), pub = fromB64(me.pub);
  // One record: what is said, the mark that nothing follows, and 16 bytes of the cipher's own.
  if (plain.length > RECORD - 86 - 17) throw new Error("too long for a push message");
  const ec = { name: "ECDH", namedCurve: "P-256" };
  const secret = await crypto.subtle.deriveBits(
    { name: "ECDH", public: await crypto.subtle.importKey("raw", theirs, ec, false, []) }, await crypto.subtle.importKey("jwk", jwk(me), ec, false, ["deriveBits"]), 256,
  );
  const ikm = await hkdf(fromB64(to.auth), new Uint8Array(secret), join(text("WebPush: info\0"), theirs, pub), 32);
  const key = await crypto.subtle.importKey("raw", await hkdf(salt, ikm, text("Content-Encoding: aes128gcm\0"), 16), "AES-GCM", false, ["encrypt"]);
  const iv = await hkdf(salt, ikm, text("Content-Encoding: nonce\0"), 12);
  const sealed = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, join(plain, Uint8Array.of(2)));
  return join(salt, Uint8Array.of(0, 0, RECORD >> 8, RECORD & 255, pub.length), pub, new Uint8Array(sealed));
}

// ---------------------------------------------------------------- RFC 8292: who sends it

const HOURS_12 = 12 * 3600;
/** The Authorization header for one push service. Good for half a day; the RFC allows a day at most. */
export async function vapid(endpoint: string, keys: Keys, contact: string, now: number): Promise<string> {
  const part = (o: object) => toB64(text(JSON.stringify(o)));
  const what = `${part({ typ: "JWT", alg: "ES256" })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + HOURS_12, sub: contact })}`;
  const key = await crypto.subtle.importKey("jwk", jwk(keys), { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  return `vapid t=${what}.${toB64(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, text(what)))}, k=${keys.pub}`;
}

// ---------------------------------------------------------------- RFC 8030: sending it

const WAIT_MS = 5000;
/** "gone": this browser takes no more. "again": worth another try in a moment. "no": the service does not want this one. */
export type Sent = "ok" | "gone" | "again" | "no";
/** Never throws, never follows a redirect, never reads the answer, and never waits longer than five seconds. */
export async function send(to: Browser, what: string, how: Sending, authorization: string): Promise<Sent> {
  const url = pushAddress(to.endpoint);
  if (!url) return "gone";
  try {
    const body = await encrypt(what, to);
    const res = await fetch(url, {
      method: "POST", body, redirect: "manual", signal: AbortSignal.timeout(WAIT_MS),
      headers: { authorization, ttl: String(how.ttl), urgency: how.urgency, topic: how.topic, "content-encoding": "aes128gcm", "content-type": "application/octet-stream" },
    });
    void res.body?.cancel().catch(() => {});
    return res.status >= 200 && res.status < 300 ? "ok" : res.status === 404 || res.status === 410 ? "gone" : res.status === 429 || res.status >= 500 ? "again" : "no";
  } catch { return "again"; }
}
