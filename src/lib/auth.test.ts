import { beforeEach, describe, expect, it, vi } from "vitest";

const jar = new Map<string, string>();
const setOptions: Record<string, unknown>[] = [];
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
    set: (name: string, value: string, options: Record<string, unknown>) => { jar.set(name, value); setOptions.push(options); },
    delete: (name: string) => { jar.delete(name); },
  }),
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => { throw new Error(`REDIRECT:${url}`); },
}));

import { getDb, resetDb } from "@/lib/db";
import {
  AuthError, SESSION_COOKIE, authenticate, createSession, createUser, deleteSession, getCurrentUser, hashPassword,
  requireUser, safeNext, signIn, signOut, signUp, userFromToken, verifyPassword,
} from "@/lib/auth";
import { addCardsToCase, addToWalk, createShow, getCase, getRegistration, getWalk, registerForShow, reopenStop, saveImport, todayIso } from "@/lib/data";
import { imported } from "@/lib/data/testkit";
import { TICKS_COOKIE, packTicks } from "@/lib/pocket/names";

beforeEach(() => {
  process.env.SHOWSWAP_DB = ":memory:";
  resetDb();
  jar.clear();
  setOptions.length = 0;
});

describe("password hashing", () => {
  it("hashes with a random salt and verifies", () => {
    const a = hashPassword("showswap");
    const b = hashPassword("showswap");
    expect(a).toMatch(/^[0-9a-f]{32}:[0-9a-f]{128}$/);
    expect(a).not.toBe(b);
    expect(verifyPassword("showswap", a)).toBe(true);
    expect(verifyPassword("showswaq", a)).toBe(false);
    expect(verifyPassword("showswap", "garbage")).toBe(false);
    expect(verifyPassword("showswap", "ab:cd")).toBe(false);
  });
});

describe("accounts and sessions (pure)", () => {
  it("creates users, rejects bad input and duplicate emails (case-insensitive)", () => {
    const u = createUser({ email: " Vendor@Example.com ", name: " Slab City ", password: "password1" });
    expect(u).toMatchObject({ email: "vendor@example.com", name: "Slab City", bio: "" });
    expect(u).not.toHaveProperty("password_hash");
    expect(() => createUser({ email: "VENDOR@example.com", name: "x", password: "password1" })).toThrow(AuthError);
    expect(() => createUser({ email: "nope", name: "x", password: "password1" })).toThrow(AuthError);
    expect(() => createUser({ email: "a@b.co", name: "x", password: "short" })).toThrow(AuthError);
    expect(() => createUser({ email: "a@b.co", name: " ", password: "password1" })).toThrow(AuthError);
  });

  it("authenticates by email and password", () => {
    const u = createUser({ email: "a@b.co", name: "A", password: "password1" });
    expect(authenticate("A@B.co", "password1")).toEqual(u);
    expect(authenticate("a@b.co", "wrong")).toBeNull();
    expect(authenticate("nobody@b.co", "password1")).toBeNull();
  });

  it("resolves, expires and deletes sessions", () => {
    const u = createUser({ email: "a@b.co", name: "A", password: "password1" });
    const s = createSession(u.id);
    expect(s.token).toMatch(/^[0-9a-f]{64}$/);
    expect(s.expiresAt.getTime() - Date.now()).toBeGreaterThan(29 * 86_400_000);
    expect(userFromToken(s.token)).toEqual(u);
    expect(userFromToken("nope")).toBeNull();
    expect(userFromToken(undefined)).toBeNull();

    const expired = createSession(u.id, -1);
    expect(userFromToken(expired.token)).toBeNull();
    expect(getDb().prepare("SELECT COUNT(*) AS n FROM sessions WHERE token = ?").get(expired.token)).toEqual({ n: 0 });

    deleteSession(s.token);
    expect(userFromToken(s.token)).toBeNull();
  });
});

describe("cookie flow", () => {
  it("signUp sets an httpOnly 30 day cookie and getCurrentUser reads it", async () => {
    expect(await getCurrentUser()).toBeNull();
    const u = await signUp({ email: "a@b.co", name: "A", password: "password1" });
    expect(jar.get(SESSION_COOKIE)).toMatch(/^[0-9a-f]{64}$/);
    expect(setOptions[0]).toMatchObject({ httpOnly: true, path: "/", sameSite: "lax", maxAge: 30 * 24 * 60 * 60 });
    expect(await getCurrentUser()).toEqual(u);
  });

  it("signIn / signOut", async () => {
    const u = createUser({ email: "a@b.co", name: "A", password: "password1" });
    await expect(signIn("a@b.co", "wrong")).rejects.toThrow(AuthError);
    expect(jar.size).toBe(0);
    expect(await signIn("a@b.co", "password1")).toEqual(u);
    const token = jar.get(SESSION_COOKIE)!;
    await signOut();
    expect(jar.has(SESSION_COOKIE)).toBe(false);
    expect(userFromToken(token)).toBeNull();
    expect(await getCurrentUser()).toBeNull();
  });

  it("requireUser redirects to /signin with a safe next", async () => {
    await expect(requireUser("/shows/x?q=1")).rejects.toThrow("REDIRECT:/signin?next=%2Fshows%2Fx%3Fq%3D1");
    await expect(requireUser()).rejects.toThrow("REDIRECT:/signin");
    await expect(requireUser("https://evil.example")).rejects.toThrow("REDIRECT:/signin?next=%2F");
    const u = await signUp({ email: "a@b.co", name: "A", password: "password1" });
    expect(await requireUser("/x")).toEqual(u);
    expect(safeNext("//evil.example")).toBe("/");
    expect(safeNext("/inventory")).toBe("/inventory");
  });

  it("safeNext refuses anything a browser would resolve off-site", () => {
    expect(safeNext("/\t/evil.com")).toBe("/");
    expect(safeNext("/\n/evil.com")).toBe("/");
    expect(safeNext("//evil.com")).toBe("/");
    expect(safeNext("/\\evil.com")).toBe("/");
    expect(safeNext("/a\\b")).toBe("/");
    expect(safeNext("https://evil.com")).toBe("/");
    expect(safeNext("javascript:alert(1)")).toBe("/");
    expect(safeNext("shows/x")).toBe("/");
    expect(safeNext("")).toBe("/");
    expect(safeNext(null, "/cards")).toBe("/cards");
    expect(safeNext("/shows/x?q=1#a")).toBe("/shows/x?q=1#a");
    expect(safeNext("/shows/motor-city/cards/12")).toBe("/shows/motor-city/cards/12");
  });

  it("does the password work for an unknown email too, so timing does not reveal accounts", () => {
    createUser({ email: "known@example.com", name: "Known", password: "password1" });
    authenticate("warmup@example.com", "password1"); // the dummy hash is made on first use
    const time = (email: string) => {
      const t = performance.now();
      expect(authenticate(email, "wrong-password")).toBeNull();
      return performance.now() - t;
    };
    const known = time("known@example.com");
    const unknown = time("nobody@example.com");
    expect(unknown).toBeGreaterThan(known / 4);
  });
});

describe("a tick that waited on the phone", () => {
  it("counts with the first page that opens, once, and only for whoever made it", async () => {
    const fan = createUser({ email: "fan@b.co", name: "Fan", password: "password1" }), v = createUser({ email: "v@b.co", name: "V", password: "password1" });
    const show = createShow(v.id, { name: "Hall", starts_on: todayIso(), timezone: "UTC" });
    registerForShow(v.id, show.id, "A1");
    addCardsToCase(v.id, show.id, saveImport(v.id, "generic", [imported({ name: "Lugia" })]).cardIds, "on_floor");
    const stop = getRegistration(v.id, show.id)!.id;
    addToWalk(fan.id, getCase(stop)[0].show_card_id);
    const left = () => getWalk(fan.id, show.id).stops.map((s) => s.show_vendor_id);
    const tick = (who: number) => jar.set(TICKS_COOKIE, packTicks([{ who, slug: show.slug, stop, say: "done", tap: "0123456789abcdef01234567", at: Date.now() }]));
    jar.set(SESSION_COOKIE, createSession(fan.id).token);
    tick(v.id); await getCurrentUser(); expect(left()).toEqual([stop]);
    tick(fan.id); expect((await getCurrentUser())!.id).toBe(fan.id); expect(left()).toEqual([]);
    // They want to go back, and the cookie is still there.
    reopenStop(fan.id, show.id, stop); await getCurrentUser(); expect(left()).toEqual([stop]);
  });
});
