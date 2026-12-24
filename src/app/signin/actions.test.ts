import { afterEach, beforeEach, expect, it, vi } from "vitest";

const jar = vi.hoisted(() => new Map<string, string>());
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined), set: (name: string, value: string) => { jar.set(name, value); }, delete: (name: string) => { jar.delete(name); } }),
  headers: async () => new Headers(),
}));
vi.mock("next/navigation", () => ({ redirect: (url: string) => { throw new Error(`REDIRECT:${url}`); } }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

import { SESSION_COOKIE, createSession, createUser, getCurrentUser, userFromToken } from "@/lib/auth";
import { freshDb } from "@/lib/data/testkit";
import { signInAction } from "./actions";

const send = (fields: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(fields)) f.set(k, v); return signInAction({}, f); };
const casey = { next: "/shows", instead: "1", email: "fan@showswap.test", password: "a-demo-password" };
let mine = "";
beforeEach(() => {
  freshDb(); jar.clear();
  process.env.SHOWSWAP_DEMO = "1";
  createUser({ email: "fan@showswap.test", name: "Casey", password: casey.password });
  createUser({ email: "other@example.com", name: "Other", password: casey.password });
  mine = createSession(createUser({ email: "me@example.com", name: "Me", password: "my-own-password" }).id).token;
  jar.set(SESSION_COOKIE, mine);
});
afterEach(() => { delete process.env.SHOWSWAP_DEMO; });
const who = async () => (await getCurrentUser())?.name;

it("goes from an own account into the demo's when the page has said so, and ends the old session", async () => {
  await expect(send(casey)).rejects.toThrow("REDIRECT:/shows");
  expect(await who()).toBe("Casey");
  expect(userFromToken(mine)).toBeNull();
});
it("leaves somebody signed in after a wrong password", async () => {
  expect((await send({ ...casey, password: "wrong-password" })).message).toBeTruthy();
  expect(await who()).toBe("Me");
});
it("never does it unasked, into another account, or on a site that is not the demo", async () => {
  await expect(send({ ...casey, instead: "" })).rejects.toThrow("REDIRECT");
  await expect(send({ ...casey, email: "other@example.com" })).rejects.toThrow("REDIRECT");
  delete process.env.SHOWSWAP_DEMO;
  await expect(send(casey)).rejects.toThrow("REDIRECT");
  expect(await who()).toBe("Me");
});
