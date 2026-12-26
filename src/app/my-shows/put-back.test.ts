// What a vendor's own pages take in besides what stands on them: cards ticked in another search, and a box that comes back.
import { beforeEach, describe, expect, it, vi } from "vitest";
const asks = vi.hoisted(() => ({ who: null as unknown }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }), headers: async () => new Headers({ host: "cards.example" }) }));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Error(`sent to ${to}`); }, notFound: () => { throw new Error("not found"); } }));
vi.mock("next/server", async (whole) => ({ ...(await whole<object>()), after: () => {} }));
vi.mock("next/cache", () => ({ refresh: () => {}, revalidatePath: () => {} }));
vi.mock("@/lib/auth", async (whole) => ({ ...(await whole<object>()), getCurrentUser: async () => asks.who, requireUser: async () => asks.who }));

import { createShow, getCase, getRegistration, myDigBoxes, registerForShow, saveDigBox, saveImport, todayIso } from "@/lib/data";
import { freshDb, imported, makeUser } from "@/lib/data/testkit";
import type { Show, User } from "@/lib/types";
import { NO_PRICE, SAY_WHAT } from "@/lib/dig/boxes";
import { digBoxAction } from "./[slug]/boxes/actions";
import { addCardsAction } from "./actions";

let bree: User, show: Show;
const form = (...f: [string, string][]) => { const d = new FormData(); for (const [k, v] of f) d.append(k, v); return d; };
beforeEach(() => {
  freshDb();
  asks.who = bree = makeUser("Bree");
  show = createShow(makeUser("Org").id, { name: "Hall", starts_on: todayIso(), ends_on: todayIso() });
  registerForShow(bree.id, show.id, "A1");
});

describe("adding cards ticked in two searches", () => {
  const cards = (who: User, ...names: string[]) => saveImport(who.id, "collectr", names.map((name) => imported({ name }))).cardIds;
  const inCase = () => getCase(getRegistration(bree.id, show.id)!.id).map((c) => `${c.name} ${c.location}`).sort();
  it("puts all of them in, at the place that was chosen, and nobody else's", async () => {
    const [uta, zoro] = cards(bree, "Uta", "Zoro", "Nami"), [theirs] = cards(makeUser("Other"), "Luffy");
    await expect(addCardsAction(show.id, {}, form(["card", `${uta}`], ["also", `${zoro}`], ["also", `${theirs}`], ["also", "9999"], ["location", "behind_case"]))).rejects.toThrow("added=2");
    expect(inCase()).toEqual(["Uta behind_case", "Zoro behind_case"]);
  });
  it("puts them in beside a whole search", async () => {
    const [, , nami] = cards(bree, "Uta one", "Uta two", "Nami");
    await expect(addCardsAction(show.id, {}, form(["all", "1"], ["q", "uta"], ["also", `${nami}`], ["location", "on_floor"]))).rejects.toThrow("added=3");
  });
});

describe("a box taken off the page", () => {
  it("comes back just as it was, where it stood", async () => {
    for (const key of ["a", "b", "c"]) saveDigBox(bree.id, { key, says: key === "b" ? ["Dungeons & Dragons", "Black and White"] : "Jungle", name: "White box", kind: "binder", sort: "", from: key });
    const was = myDigBoxes(bree.id);
    expect(was[1].says).toEqual(["Dungeons & Dragons", "Black and White"]);
    expect(await digBoxAction("b", {}, form(["op", "drop"]))).toMatchObject({ message: "That box is off your page." });
    expect(myDigBoxes(bree.id).map((b) => b.key)).toEqual(["a", "c"]);
    const back = () => digBoxAction("b", {}, form(["op", "back"], ["box", JSON.stringify(was[1])], ["at", "1"]));
    expect(await back()).toEqual({ message: "It is on your page again." });
    await back();
    expect(myDigBoxes(bree.id)).toEqual(was);
  });
  it("with a price in it is offered back without, plainly and in one tap", async () => {
    const typed: [string, string][] = [["says", "4 long white boxes, a dollar a card"], ["name", "White, a dollar a"]], no = await digBoxAction("n", {}, form(...typed));
    expect(no).toMatchObject({ plain: true, error: NO_PRICE, way: { op: "plain", note: "Then it says: 4 long white boxes. And its name is “White”" } });
    expect(myDigBoxes(bree.id)).toEqual([]);
    expect((await digBoxAction("n", {}, form(...typed, ["op", "plain"]))).error).toBeUndefined();
    expect(myDigBoxes(bree.id)).toMatchObject([{ says: ["4 long white boxes"], name: "White" }]);
    const none = await digBoxAction("m", {}, form(["says", "Dollar box"]));
    expect([none.plain, none.way, none.error]).toEqual([true, undefined, `${NO_PRICE}${SAY_WHAT}`]);
    expect((await digBoxAction("m", {}, form(["says", ""]))).plain).toBeUndefined();
  });
  it("is still read like any other: no price gets in that way", async () => {
    expect((await digBoxAction("b", {}, form(["op", "back"], ["box", JSON.stringify({ key: "b", says: ["Jungle, $1 each"] })]))).error).toBeTruthy();
    expect((await digBoxAction("b", {}, form(["op", "back"], ["box", "null"]))).error).toContain("could not be put back");
    expect(myDigBoxes(bree.id)).toEqual([]);
  });
});
