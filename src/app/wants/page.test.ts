// The want list of somebody who buys for several people: one of them chosen shows nothing of another.
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
const asks = vi.hoisted(() => ({ who: null as unknown }));
vi.mock("@/lib/auth", async (whole) => ({ ...(await whole<object>()), getCurrentUser: async () => asks.who, requireUser: async () => asks.who }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ prefetch() {}, push() {} }), usePathname: () => "/", redirect() {}, notFound() {} }));

import { createWants } from "@/lib/data";
import { freshDb, makeUser } from "@/lib/data/testkit";
import { getDb } from "@/lib/db";
import type { User } from "@/lib/types";
import Page from "./page";

let ines: User;
beforeEach(() => { freshDb(); asks.who = ines = makeUser("Ines"); });
const read = async (q: Record<string, string>) => renderToStaticMarkup(await Page({ params: Promise.resolve({}), searchParams: Promise.resolve(q) })).split("data-bought-wants")[1]?.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ") ?? "";

it("shows under one name only what was bought for them", async () => {
  createWants(ines.id, Array.from({ length: 18 }, (_, i) => ({ query: `card number ${i}`, note: ["Dana", "Shop", "Theo"][i % 3] })));
  getDb().prepare("UPDATE wants SET paused = 2 WHERE query IN ('card number 0', 'card number 1')").run();
  expect(await read({})).toMatch(/Bought: 2 .*card number 1 .*card number 0 /);
  const dana = await read({ for: "Dana" });
  expect(dana).toMatch(/Bought: 1 .*card number 0 /);
  expect(dana).not.toContain("Shop");
  expect(await read({ for: "Theo" })).toBe("");
});
