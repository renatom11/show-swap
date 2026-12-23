import { describe, expect, it } from "vitest";
import { isLocalHost, sameOrigin, siteOrigin } from "./origin";

const from = (h: Record<string, string>, configured?: string) => siteOrigin(new Headers(h), configured ?? "");

describe("siteOrigin", () => {
  it("uses the host the page was asked for", () => {
    expect(from({ host: "showswap.example", "x-forwarded-proto": "https" })).toBe("https://showswap.example");
    expect(from({ host: "ShowSwap.example" })).toBe("https://showswap.example");
    expect(from({ host: "localhost:3000" })).toBe("http://localhost:3000");
    expect(from({ host: "192.168.1.20:3000", "x-forwarded-proto": "http" })).toBe("http://192.168.1.20:3000");
  });
  it("ignores a forwarded host and odd schemes", () => {
    expect(from({ host: "showswap.example", "x-forwarded-host": "evil.example" })).toBe("https://showswap.example");
    expect(from({ host: "showswap.example", "x-forwarded-proto": "javascript" })).toBe("https://showswap.example");
  });
  it("refuses anything that is not a plain host name", () => {
    for (const host of ["", "evil.example/path", "user@evil.example", "a b", "evil.example?x", "evil.example#", "a..b", "-a.com", "x:999999", "x:99999", `${"a".repeat(260)}.com`]) {
      expect(siteOrigin({ get: (n) => (n === "host" ? host : null) }, ""), host).toBeNull();
    }
  });
  it("prefers the configured address", () => {
    expect(from({ host: "internal:8080" }, "https://showswap.example/")).toBe("https://showswap.example");
    expect(from({ host: "showswap.example" }, "not a url")).toBe("https://showswap.example");
    expect(from({ host: "showswap.example" }, "ftp://x.example")).toBe("https://showswap.example");
  });
});

it("knows an address that only works on this computer", () => {
  expect(["localhost:3000", "127.0.0.1", "a.localhost"].every(isLocalHost)).toBe(true);
  expect(["showswap.example", "192.168.1.2", "localhost.evil.example"].some(isLocalHost)).toBe(false);
});

describe("sameOrigin", () => {
  const ok = (h: Record<string, string>, configured = "") => sameOrigin(new Headers({ host: "showswap.example", ...h }), configured);
  it("takes the browser's word, or the origin it names, and nothing else", () => {
    expect(ok({ "sec-fetch-site": "same-origin" })).toBe(true);
    expect(ok({ "sec-fetch-site": "cross-site", origin: "https://showswap.example" })).toBe(false);
    expect(ok({ "sec-fetch-site": "none" })).toBe(false);
    expect(ok({ origin: "https://showswap.example" })).toBe(true);
    expect(ok({ host: "192.168.1.20:3000", origin: "http://192.168.1.20:3000" })).toBe(true);
    for (const origin of ["https://evil.example", "https://showswap.example.evil.example", "null"]) expect(ok({ origin }), origin).toBe(false);
    expect(ok({})).toBe(false);
  });
  it("knows its public address behind a proxy that rewrites Host", () => {
    expect(ok({ host: "internal:8080", origin: "https://showswap.example" }, "https://showswap.example")).toBe(true);
  });
});
