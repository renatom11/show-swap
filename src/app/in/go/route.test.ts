// Two browsers, each with cookies of its own, through the route and the actions as a browser calls them.
import { beforeEach, describe, expect, it, vi } from "vitest";

const now = vi.hoisted(() => ({ jar: new Map<string, string>() }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (n: string) => (now.jar.has(n) ? { name: n, value: now.jar.get(n)! } : undefined), set: (n: string, v: string) => { now.jar.set(n, v); }, delete: (n: string) => { now.jar.delete(n); } }),
  headers: async () => new Headers(),
}));
vi.mock("next/navigation", () => ({ redirect: (url: string) => { throw new Error(`REDIRECT:${url}`); }, notFound: () => { throw new Error("NOT FOUND"); } }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

import { SESSION_COOKIE, atDesk, createSession, createUser, getCurrentUser, signIn } from "@/lib/auth";
import { claimDesk, listNotifications, makeSpareKey } from "@/lib/data";
import { freshDb } from "@/lib/data/testkit";
import { getDb } from "@/lib/db";
import { changePasswordAction, signOutOthersAction, spareKeyAction } from "../../account/actions";
import { claimAction, wayBackAction } from "../../desk/actions";
import { getInAction } from "../actions";
import { POST } from "./route";

type Jar = Map<string, string>;
const go = async (jar: Jar, body: object, site = "same-origin"): Promise<{ status: number; code?: string; number?: string; name?: string; error?: string }> => {
  now.jar = jar;
  const r = await POST(new Request("http://x/in/go", { method: "POST", headers: { "sec-fetch-site": site, "content-type": "application/json" }, body: JSON.stringify(body) }));
  expect(r.headers.get("cache-control")).toContain("no-store");
  return { ...((await r.json()) as Record<string, string>), status: r.status };
};
const who = async (jar: Jar) => { now.jar = jar; return (await getCurrentUser())?.name ?? null; };
const form = (fields: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(fields)) f.set(k, v); return f; };
const KEY = "0123456789abcdef0123456789abcdef", CLAIM = "c".repeat(48);
let a: Jar, b: Jar, dana: number;
const signedIn = (id: number): Jar => new Map([[SESSION_COOKIE, createSession(id).token]]);
beforeEach(() => {
  freshDb();
  vi.unstubAllEnvs();
  dana = createUser({ email: "dana@example.com", name: "Dana", password: "password1" }).id;
  a = signedIn(dana); b = new Map();
});
async function letIn(first: Jar, second: Jar) {
  const { code } = await go(first, { op: "show" });
  expect((await go(second, { op: "look", code })).name).toBe("Dana");
  const { number } = await go(second, { op: "ask", code, claim: CLAIM });
  expect(await go(second, { op: "wait", claim: CLAIM })).toMatchObject({ in: false });
  expect(await go(first, { op: "now" })).toMatchObject({ state: "asked" });
  expect(JSON.stringify(await go(first, { op: "now" }))).not.toContain(`"${number}"`);
  expect(await go(first, { op: "say", number })).toMatchObject({ state: "yes" });
  return go(second, { op: "wait", claim: CLAIM });
}

describe("two phones", () => {
  it("end up in one account, with a session each", async () => {
    expect(await letIn(a, b)).toMatchObject({ in: true });
    expect([await who(a), await who(b)]).toEqual(["Dana", "Dana"]);
    expect(b.get(SESSION_COOKIE)).not.toBe(a.get(SESSION_COOKIE));
    expect(await go(a, { op: "now" })).toMatchObject({ state: "done" });
    now.jar = a;
    expect((await signOutOthersAction()).message).toBe("One other device is signed out.");
    expect([await who(a), await who(b)]).toEqual(["Dana", null]);
  });
  it("never move somebody who is signed in into another account", async () => {
    const casey = signedIn(createUser({ email: "casey@example.com", name: "Casey", password: "password1" }).id), { code } = await go(a, { op: "show" });
    for (const op of [{ op: "look", code }, { op: "ask", code, claim: CLAIM }, { op: "wait", claim: CLAIM }]) expect(await go(casey, op)).toMatchObject({ status: 409, error: "You are signed in as Casey on this device. Sign out first" });
    // Signed in only after it had asked: still no.
    const { number } = await go(b, { op: "ask", code, claim: CLAIM });
    await go(a, { op: "say", number });
    expect((await go(casey, { op: "wait", claim: CLAIM })).status).toBe(409);
    expect(await who(casey)).toBe("Casey");
  });
  it("can't be made to by another site, and a phone that is signed out can't show or answer", async () => {
    for (const op of ["show", "look", "ask", "wait", "say", "link"]) expect((await go(a, { op }, "cross-site")).status).toBe(403);
    for (const op of ["show", "now", "say"]) expect((await go(b, { op })).status).toBe(401);
  });
  it("only POST exists, so no address does anything by being opened", async () => {
    expect(Object.keys(await import("./route"))).toEqual(["POST"]);
  });
});

describe("the desk", () => {
  beforeEach(() => { vi.stubEnv("SHOWSWAP_OWNERS", `dana@example.com=${KEY}`); claimDesk(dana, KEY); });
  it("does not come along to a borrowed phone, until the key is typed there", async () => {
    await letIn(a, b);
    now.jar = a; expect(await atDesk()).not.toBeNull();
    now.jar = b; expect(await atDesk()).toBeNull();
    createUser({ email: "locked@example.com", name: "Lou", password: "password1" });
    expect((await wayBackAction({}, form({ email: "locked@example.com" }))).error).toBeTruthy();
    expect((await claimAction({}, form({ key: "wrong" }))).error).toMatch(/not the key/);
    expect(await atDesk()).toBeNull();
    await expect(claimAction({}, form({ key: KEY }))).rejects.toThrow("REDIRECT:/desk");
    expect(await atDesk()).not.toBeNull();
  });
  it("does not open for a spare key either", async () => {
    const key = makeSpareKey(dana, "password1");
    now.jar = b;
    expect((await getInAction({}, form({ email: "dana@example.com", key, password: "brand-new-one" }))).key).toHaveLength(16);
    expect([await who(b), await who(a), await atDesk()]).toEqual(["Dana", null, null]);
    // Nor for the password that was set with it: signing out and in again must not turn a key on paper into the desk.
    now.jar = new Map();
    await signIn("dana@example.com", "brand-new-one");
    expect(await atDesk()).toBeNull();
    await expect(claimAction({}, form({ key: KEY }))).rejects.toThrow("REDIRECT:/desk");
    expect(await atDesk()).not.toBeNull();
  });
  it("lets somebody back in with a link, which is asked for twice", async () => {
    createUser({ email: "locked@example.com", name: "Lou", password: "password1" });
    now.jar = a;
    const first = await wayBackAction({}, form({ email: "locked@example.com" }));
    expect(first).toMatchObject({ who: { name: "Lou" } });
    expect(first.link).toBeUndefined();
    expect((await wayBackAction(first, form({ email: "locked@example.com", password: "wrong" })))).toMatchObject({ error: "That is not your password", who: { name: "Lou" } });
    const { link } = await wayBackAction(first, form({ email: "locked@example.com", password: "password1" }));
    expect(await go(b, { op: "link", link })).toMatchObject({ name: "Lou" });
    // Not into the account of the owner, or out of it.
    now.jar = a; expect((await getInAction({}, form({ link: link!, password: "brand-new-one" }))).error).toMatch(/signed in as Dana/);
    now.jar = b; expect((await getInAction({}, form({ link: link!, password: "brand-new-one" }))).key).toHaveLength(16);
    expect(await who(b)).toBe("Lou");
  });
});

it("says nothing about an email to somebody who is signed in, and lets them reset their own", async () => {
  createUser({ email: "x@example.com", name: "X", password: "password1" });
  const key = makeSpareKey(dana, "password1");
  now.jar = a;
  const other = [await getInAction({}, form({ email: "x@example.com", key, password: "brand-new-one" })), await getInAction({}, form({ email: "nobody@example.com", key, password: "brand-new-one" }))].map((s) => s.error);
  expect(other[0]).toBe(other[1]);
  expect((await getInAction({}, form({ email: "Dana@Example.com", key, password: "brand-new-one" }))).key).toHaveLength(16);
  expect(await who(a)).toBe("Dana");
});
it("no password and no key ever comes back but the new key, once", async () => {
  now.jar = a;
  expect(await spareKeyAction({}, form({ password: "wrong-one" }))).toEqual({ error: "That is not your password" });
  const made = await spareKeyAction({}, form({ password: "password1" }));
  expect(Object.keys(made)).toEqual(["key"]);
  const changed = await changePasswordAction({}, form({ old: "password1", password: "brand-new-one" }));
  expect(changed.key).toHaveLength(16);
  expect(changed.key).not.toBe(made.key);
  expect(JSON.stringify(listNotifications(dana))).not.toContain(changed.key);
  expect(JSON.stringify(getDb().prepare("SELECT * FROM account_keys").all())).not.toContain(changed.key);
});
