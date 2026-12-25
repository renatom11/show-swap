import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { encrypt, fromB64, goodKeys, mustShow, newKeys, pushAddress, send, toB64, vapid } from "./push";
import { opened, phone } from "./testkit";

/** RFC 8291, section 5 and appendix A. */
const RFC = {
  plain: "When I grow up, I want to be a watermelon", auth: "BTBZMqHH6r4Tts7J_aSIgg", salt: "DGv6ra1nlYgDCS1FRnbzlw",
  p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4", secret: "q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94",
  mine: { pub: "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8", d: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw" },
  body: "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
};
const FCM = "https://fcm.googleapis.com/fcm/send/abc:def";

describe("what is sent", () => {
  it("is byte for byte the example of RFC 8291", async () => {
    expect(toB64(await encrypt(RFC.plain, RFC, RFC.mine, fromB64(RFC.salt)))).toBe(RFC.body);
    expect(opened(fromB64(RFC.body), RFC)).toBe(RFC.plain);
  });
  it("opens on the phone it is for and on no other, and is another one each time", async () => {
    const a = phone(FCM), b = phone(FCM), one = await encrypt("Your turn: “7”", a), two = await encrypt("Your turn: “7”", a);
    expect(opened(one, a)).toBe("Your turn: “7”");
    expect(() => opened(one, b)).toThrow();
    expect(toB64(one)).not.toBe(toB64(two));
    expect(toB64(one.slice(0, 86))).not.toBe(toB64(two.slice(0, 86)));
  });
  it("is one record, and what does not fit in it is refused", async () => {
    const a = phone(FCM);
    expect(opened(await encrypt("x".repeat(3993), a), a)).toHaveLength(3993);
    expect((await encrypt("x".repeat(3993), a)).length).toBe(4096);
    await expect(encrypt("x".repeat(3994), a)).rejects.toThrow("too long");
  });
});

describe("who says it is from (RFC 8292)", () => {
  it("is signed with the site's key, for one push service, for half a day, with an address and no e-mail", async () => {
    const keys = await newKeys(), now = 1_900_000_000_000, header = await vapid(`${FCM}?x=1`, keys, "https://showswap.example", now);
    const [, t, k] = /^vapid t=([\w-]+\.[\w-]+\.[\w-]+), k=([\w-]+)$/.exec(header)!, [head, claims, signature] = t.split(".");
    expect(JSON.parse(Buffer.from(head, "base64url").toString())).toEqual({ typ: "JWT", alg: "ES256" });
    expect(JSON.parse(Buffer.from(claims, "base64url").toString())).toEqual({ aud: "https://fcm.googleapis.com", exp: 1_900_000_000 + 12 * 3600, sub: "https://showswap.example" });
    expect(k).toBe(keys.pub);
    expect(fromB64(signature)).toHaveLength(64);
    const pub = await crypto.subtle.importKey("raw", fromB64(k), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
    const ok = (what: string) => crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, pub, fromB64(signature), new TextEncoder().encode(what));
    expect([await ok(`${head}.${claims}`), await ok(`${head}.${claims}x`)]).toEqual([true, false]);
    expect(header).not.toContain(keys.d);
  });
});

describe("where it may go", () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
  it("to the push services of the browsers there are", () => {
    for (const ok of [FCM, "https://updates.push.services.mozilla.com/wpush/v2/gAAA", "https://web.push.apple.com/QGu", "https://wns2-by3p.notify.windows.com/w/?token=x", "https://fcm.googleapis.com:443/fcm/send/a"]) expect(pushAddress(ok), ok).toBeTruthy();
  });
  it("and nowhere else, whatever somebody types", () => {
    for (const no of [
      "http://fcm.googleapis.com/fcm/send/a", "https://fcm.googleapis.com:8443/x", "https://fcm.googleapis.com.evil.example/x", "https://evil.example/fcm.googleapis.com", "https://evilpush.apple.com/x", "https://push.apple.com.evil.example/",
      "https://notify.windows.com/", "https://x.fcm.googleapis.com/", "https://storage.googleapis.com/x", "https://fcm.googleapis.com@evil.example/", "https://user:pw@fcm.googleapis.com/x", "https://evil.example#.push.apple.com", "https://evil.example?.push.apple.com",
      "https://evil.example\\.push.apple.com", "https://fcm.googleapis.com./x", "https://web.push.apple.com./x", "https://127.0.0.1/", "https://[::1]/", "https://localhost/", "https://169.254.169.254/latest/meta-data", "http://127.0.0.1:3299/x", "file:///etc/passwd", "data:text/plain,x", "javascript:1",
      "//fcm.googleapis.com/x", "fcm.googleapis.com/x", "", "https://", `${FCM}#x`, `https://fcm.googleapis.com/${"a".repeat(1000)}`, null, undefined, 7, {}, [FCM],
    ]) expect(pushAddress(no), String(no)).toBeNull();
  });
  it("to a server on this computer only when a test says so, and never in production or on Cloudflare", () => {
    vi.stubEnv("SHOWSWAP_PUSH_TEST_HOST", "127.0.0.1:3299");
    expect(pushAddress("http://127.0.0.1:3299/a")).toBeTruthy();
    expect(pushAddress("http://127.0.0.1:3298/a")).toBeNull();
    expect(pushAddress("https://evil.example/")).toBeNull();
    vi.stubEnv("NODE_ENV", "production");
    expect(pushAddress("http://127.0.0.1:3299/a")).toBeNull();
    vi.stubEnv("NODE_ENV", "development");
    vi.stubGlobal("navigator", { userAgent: "Cloudflare-Workers" });
    expect(pushAddress("http://127.0.0.1:3299/a")).toBeNull();
  });
  it("takes only keys a browser would give", async () => {
    const p = phone(FCM), off = fromB64(p.p256dh);
    off[40] ^= 1; // not on the curve any more
    expect(await goodKeys(p)).toBe(true);
    for (const bad of [{ ...p, p256dh: toB64(off) }, { ...p, p256dh: "" }, { ...p, p256dh: "!!" }, { ...p, auth: "" }, { ...p, auth: toB64(new Uint8Array(15)) }, { ...p, p256dh: p.p256dh.slice(0, 40) }]) expect(await goodKeys(bad)).toBe(false);
  });
  it("knows who counts pushes that show nothing", () => {
    expect([mustShow("https://web.push.apple.com/x"), mustShow(FCM), mustShow("nonsense")]).toEqual([true, false, false]);
  });
});

describe("sending", () => {
  const p = phone(FCM), how = { ttl: 300, urgency: "high", topic: "abc" } as const;
  let calls: [string, RequestInit][], answer: () => Response | Promise<Response>;
  beforeEach(() => { calls = []; answer = () => new Response(null, { status: 201 }); vi.stubGlobal("fetch", async (url: string, init: RequestInit) => { calls.push([url, init]); return answer(); }); });
  afterEach(() => { vi.unstubAllGlobals(); });
  it("says how long it is worth delivering, how urgent it is and what it replaces, and follows nobody elsewhere", async () => {
    expect(await send(p, "hello", how, "vapid t=x, k=y")).toBe("ok");
    const [url, init] = calls[0];
    expect(url).toBe(FCM);
    expect(init).toMatchObject({ method: "POST", redirect: "manual", headers: { ttl: "300", urgency: "high", topic: "abc", "content-encoding": "aes128gcm", authorization: "vapid t=x, k=y" } });
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(opened(init.body as Uint8Array, p)).toBe("hello");
  });
  it("tells apart what is gone, what may work in a moment and what is not wanted", async () => {
    const got: string[] = [];
    for (const status of [200, 404, 410, 429, 500, 503, 400, 403, 413, 302]) { answer = () => new Response(null, { status }); got.push(await send(p, "x", how, "")); }
    answer = () => { throw new TypeError("no network"); };
    got.push(await send(p, "x", how, ""));
    expect(got).toEqual(["ok", "gone", "gone", "again", "again", "again", "no", "no", "no", "no", "again"]);
  });
  it("does not call an address that got into the database some other way", async () => {
    expect(await send({ ...p, endpoint: "http://169.254.169.254/latest" }, "x", how, "")).toBe("gone");
    expect(calls).toEqual([]);
  });
});
