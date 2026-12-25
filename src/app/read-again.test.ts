// Cards that were typed as lines before lines were read as they are now, in a database that is opened by this code for the first time.
import { beforeEach, describe, expect, it, vi } from "vitest";

const asks = vi.hoisted(() => ({ who: null as unknown }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }), headers: async () => new Headers({ host: "x" }) }));
vi.mock("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {}, refresh: () => {} }));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Error(`sent to ${to}`); }, notFound: () => { throw new Error("not found"); } }));
vi.mock("next/server", async (whole) => ({ ...(await whole<object>()), after: () => {} }));
vi.mock("@/lib/auth", async (whole) => ({ ...(await whole<object>()), getCurrentUser: async () => asks.who }));

import { readAgainAction } from "@/app/my-shows/actions";
import { createShow, getCard, listShowCategories, readAgainFor, registerForShow, saveImport, saveQuick, searchShow, todayIso, updateCard } from "@/lib/data";
import { freshDb, imported, makeUser } from "@/lib/data/testkit";
import { getDb } from "@/lib/db";
import { readAgain } from "@/lib/db/read-again";
import { betterOf, type Read } from "@/lib/tables/better";
import type { Show, User } from "@/lib/types";

let hal: User, show: Show, ids: Record<string, number>;
/** As the site before kept such a line. */
const OLD: [string, Partial<Read>][] = [
  ["mars", { name: "Mars Attacks The Invasion Begins", category: "Yu-Gi-Oh!", year: 1962, card_number: "1" }],
  ["wacky", { name: "Wacky Packages 1st series Band-Ache", category: "Magic", year: 1973 }],
  ["picked", { name: "Mars Attacks checklist", category: "Football", year: 1962 }],
  ["unitas", { name: "Topps Johnny Unitas raw VG-EX", category: "Baseball", year: 1957, card_number: "138" }],
  ["mantle", { name: "Bowman Mickey Mantle", category: "Baseball", year: 1952, card_number: "101", grader: "PSA", grade: "2" }],
  ["munson", { name: "71 Munson Ex+", category: "Baseball", set_name: "Topps", card_number: "5", condition: "EX" }],
  ["ruth", { name: "Babe Ruth SGC Authentic", set_name: "Goudey", year: 1933, card_number: "181" }],
  ["brown", { name: "Jim Brown", category: "Football", set_name: "Topps", year: 1958, card_number: "62", condition: "VG-EX" }],
];
const open = () => { getDb().exec("DELETE FROM db_state WHERE key = 'read_again'"); readAgain(getDb() as Parameters<typeof readAgain>[0]); };
const answer = (op: string) => { const f = new FormData(); f.set("op", op); for (const o of readAgainFor(hal.id)?.offers ?? []) f.append("card", o.key); return readAgainAction({}, f); };
const card = (key: string) => getCard(ids[key])!;

beforeEach(() => {
  freshDb();
  hal = makeUser("Hal");
  show = createShow(makeUser("Org").id, { name: "Hall", starts_on: todayIso(), timezone: "UTC" });
  registerForShow(hal.id, show.id, "C9");
  saveQuick(hal.id, show.id, OLD.map(([key], i) => ({ key: `${key}-key`, text: `1990 Topps Somebody ${i}` })));
  const kept = JSON.parse((getDb().prepare("SELECT lines FROM quick_tables").get() as { lines: string }).lines) as Record<string, number>;
  ids = Object.fromEntries(OLD.map(([key]) => [key, kept[`${key}-key`]]));
  const put = getDb().prepare("UPDATE cards SET name = ?, category = ?, set_name = ?, card_number = ?, year = ?, variant = '', condition = ?, grader = ?, grade = ?, updated_at = created_at WHERE id = ?");
  for (const [key, c] of OLD) put.run(c.name, c.category ?? "", c.set_name ?? "", c.card_number ?? "", c.year ?? null, c.condition ?? "", c.grader ?? "", c.grade ?? "", ids[key]);
  // Tapped on the page with the lines, which came after the card.
  getDb().prepare("UPDATE cards SET updated_at = '2099-01-01T00:00:00.000Z' WHERE id = ?").run(ids.picked);
  open();
  asks.who = hal;
});

describe("without asking", () => {
  it("puts a kind right that the site guessed, for customers too, and says so once", async () => {
    expect([card("mars").category, card("wacky").category]).toEqual(["Non-sport", "Non-sport"]);
    expect(searchShow(show.id, { category: "Non-sport" }).map((c) => c.id).sort()).toEqual([ids.mars, ids.wacky].sort());
    expect(listShowCategories(show.id).map((c) => c.category)).not.toContain("Yu-Gi-Oh!");
    expect(readAgainFor(hal.id)!.moved).toEqual(["Mars Attacks The Invasion Begins", "Wacky Packages 1st series Band-Ache"]);
    await answer("seen");
    expect(readAgainFor(hal.id)).toMatchObject({ moved: [], offers: { length: 4 } });
  });
  it("never moves a kind that was picked by hand, however often the database is opened", () => {
    updateCard(hal.id, ids.mars, { category: "Magic" });
    getDb().prepare("UPDATE cards SET updated_at = '2099-01-01T00:00:00.000Z' WHERE id = ?").run(ids.mars);
    open();
    readAgain(getDb() as Parameters<typeof readAgain>[0]);
    expect([card("picked").category, card("mars").category]).toEqual(["Football", "Magic"]);
  });
  it("shows customers the condition that stood only in the name, and leaves the name", () => {
    expect(searchShow(show.id, { q: "unitas vg-ex" }).map((c) => [c.name, c.condition])).toEqual([["Topps Johnny Unitas raw VG-EX", "VG-EX"]]);
    expect([card("ruth").name, card("ruth").grader, card("ruth").grade]).toEqual(["Babe Ruth SGC Authentic", "SGC", "Authentic"]);
  });
});

describe("offered", () => {
  it("shows before and after, and changes nothing without the yes", () => {
    for (const [key, c] of OLD) expect(card(key).name).toBe(c.name);
    expect(readAgainFor(hal.id)!.offers.map((o) => [o.was, o.is])).toEqual([
      [{ name: "Topps Johnny Unitas raw VG-EX", about: "1957 #138, VG-EX" }, { name: "Johnny Unitas", about: "1957 Topps #138, VG-EX" }],
      [{ name: "Bowman Mickey Mantle", about: "1952 #101, PSA 2" }, { name: "Mickey Mantle", about: "1952 Bowman #101, PSA 2" }],
      [{ name: "71 Munson Ex+", about: "Topps #5, EX" }, { name: "Munson", about: "1971 Topps #5, EX" }],
      [{ name: "Babe Ruth SGC Authentic", about: "1933 Goudey #181, SGC Authentic" }, { name: "Babe Ruth", about: "1933 Goudey #181, SGC Authentic" }],
    ]);
  });
  it("changes them with one tap, and is gone", async () => {
    expect(await answer("yes")).toEqual({ said: "4 cards changed" });
    expect([card("munson").name, card("munson").year, card("unitas").set_name, card("unitas").condition, card("brown").name]).toEqual(["Munson", 1971, "Topps", "VG-EX", "Jim Brown"]);
    expect(readAgainFor(hal.id)).toBeNull();
  });
  it("leaves them after a no, and does not ask again", async () => {
    expect(await answer("no")).toEqual({ said: "They stay as you wrote them" });
    readAgain(getDb() as Parameters<typeof readAgain>[0]);
    expect([readAgainFor(hal.id), card("munson").name]).toEqual([null, "71 Munson Ex+"]);
  });
  it("is a yes only to what was on the screen, and only for one's own cards", async () => {
    const f = new FormData();
    f.set("op", "yes");
    for (const o of readAgainFor(hal.id)!.offers) f.append("card", o.key);
    updateCard(hal.id, ids.mantle, { name: "Fleer Willie Mays" });
    asks.who = makeUser("Rudy");
    expect(await readAgainAction({}, f)).toEqual({ said: "0 cards changed" });
    asks.who = hal;
    expect(await readAgainAction({}, f)).toEqual({ said: "3 cards changed" });
    expect(card("mantle").name).toBe("Fleer Willie Mays");
  });
  it("is nothing for a card that would lose a word, or that is right", () => {
    const c: Read = { name: "", category: "", set_name: "", card_number: "", year: null, variant: "", condition: "", grader: "", grade: "" };
    expect(betterOf({ ...c, name: "Topps Mickey Mantle", set_name: "Bowman" })).toBeNull();
    expect(betterOf({ ...c, name: "Mickey Mantle PSA 4", grader: "PSA", grade: "5" })).toBeNull();
    expect(betterOf({ ...c, name: "Mickey Mantle", set_name: "Topps", year: 1956 })).toBeNull();
    expect(betterOf({ ...c, name: "Ernie Banks -FR", set_name: "Topps", year: 1954, condition: "PR" })).toMatchObject({ name: "Ernie Banks", set_name: "Topps", year: 1954 });
  });
  it("is a name that still has the sport in it too, also from the long list, once and without what was answered before", async () => {
    await answer("no");
    const make = (name: string, category: string) => saveImport(hal.id, "generic", [imported({ name, category, set_name: "Topps", year: 1970, card_number: "150", condition: "GD" })]).cardIds[0];
    const bradshaw = make("Bradshaw football", "Football"), largent = make("Largent football", ""), wrong = make("Aaron football", "Baseball"), ball = make("Baseball Greats", "Baseball");
    getDb().exec("DELETE FROM db_state WHERE key = 'read_again_sport'");
    readAgain(getDb() as Parameters<typeof readAgain>[0]);
    expect(readAgainFor(hal.id)!.offers.map((o) => [o.was.name, o.is.name, o.is.about])).toEqual([["Bradshaw football", "Bradshaw", "1970 Topps #150, GD"], ["Largent football", "Largent", "1970 Topps #150, GD, Football"]]);
    expect(getCard(bradshaw)!.name).toBe("Bradshaw football");
    expect(await answer("yes")).toEqual({ said: "2 cards changed" });
    expect([bradshaw, largent, wrong, ball].map((id) => [getCard(id)!.name, getCard(id)!.category])).toEqual([["Bradshaw", "Football"], ["Largent", "Football"], ["Aaron football", "Baseball"], ["Baseball Greats", "Baseball"]]);
    readAgain(getDb() as Parameters<typeof readAgain>[0]);
    expect(readAgainFor(hal.id)).toBeNull();
  });
});
