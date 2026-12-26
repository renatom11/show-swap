// A list pasted where one line was asked for: read, saved, and with one tap on what its owner sells at the show (GRACE-12, GRACE-13).
import { beforeEach, expect, it, vi } from "vitest";
const asks = vi.hoisted(() => ({ who: null as unknown }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }), headers: async () => new Headers({ host: "cards.example" }) }));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Error(`sent to ${to}`); }, notFound: () => { throw new Error("not found"); } }));
vi.mock("next/server", async (whole) => ({ ...(await whole<object>()), after: () => {} }));
vi.mock("next/cache", () => ({ refresh: () => {}, revalidatePath: () => {}, revalidateTag: () => {} }));
vi.mock("@/lib/auth", async (whole) => ({ ...(await whole<object>()), getCurrentUser: async () => asks.who }));

import { POST as save } from "@/app/cards/import/save/route";
import type { ImportSaved } from "@/app/cards/import/types";
import { createShow, myDigBoxes, sellPlan, todayIso } from "@/lib/data";
import { freshDb, makeUser } from "@/lib/data/testkit";
import type { Show, User } from "@/lib/types";
import { addCardsAction } from "./actions";

let grace: User, show: Show;
const form = (...f: [string, string][]) => { const d = new FormData(); for (const [k, v] of f) d.append(k, v); return d; };
const read = async (more: object) => (await save(new Request("http://x/cards/import/save", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ csv: "Card Name,Year,Set\nAl Kaline,1970,Topps\nWade Boggs,1983,Topps", source: "generic", typed: true, lines: true, ...more }) }))).json() as Promise<ImportSaved>;
const names = () => Object.values(sellPlan(grace.id, show.id)!.cards).map((c) => c.name).sort();
beforeEach(() => {
  freshDb();
  asks.who = grace = makeUser("Grace");
  show = createShow(makeUser("Org").id, { name: "Hall", starts_on: todayIso(), ends_on: todayIso() });
});

it("puts the cards that were just saved on the list, with a box as a line, and nothing on a table", async () => {
  const { ids } = await read({ sell: true });
  expect(ids).toHaveLength(2);
  const add = form(["fresh", "1"], ...ids!.map((id): [string, string] => ["card", `${id}`]), ["box", "2 shoe boxes, 90s hockey"]);
  await expect(addCardsAction(show.id, {}, add)).rejects.toThrow("sent to /shows/hall/sell");
  expect(names()).toEqual(["2 shoe boxes, 90s hockey", "Al Kaline", "Wade Boggs"]);
  expect(myDigBoxes(grace.id)).toEqual([]);
  // The same list again: they are on it, and that is as good.
  await expect(addCardsAction(show.id, {}, add)).rejects.toThrow("sent to /shows/hall/sell");
  expect(names()).toHaveLength(3);
});
it("says which box is not on it, and why", async () => {
  const { ids } = await read({ sell: true });
  expect(await addCardsAction(show.id, {}, form(["fresh", "1"], ["card", `${ids![0]}`], ["box", "white box"]))).toMatchObject({ message: expect.stringContaining("“white box” is not on it") });
  expect(names()).toHaveLength(1);
});
it("names no cards for a list that is not to be sold", async () => {
  expect((await read({})).ids).toEqual([]);
});
