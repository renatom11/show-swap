// "245 cards here, 6 sold or traded" in My cards, and "What went, all shows" on My table (judge 12, A4 and C3).
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const asks = vi.hoisted(() => ({ who: null as unknown }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }), headers: async () => new Headers({ host: "x" }) }));
vi.mock("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {}, refresh: () => {} }));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Error(`sent to ${to}`); }, notFound: () => { throw new Error("not found"); }, useRouter: () => ({}), usePathname: () => "/", unstable_rethrow: () => {} }));
vi.mock("next/server", async (whole) => ({ ...(await whole<object>()), after: () => {} }));
vi.mock("@/lib/auth", async (whole) => ({ ...(await whole<object>()), getCurrentUser: async () => asks.who, requireUser: async () => asks.who }));

import MyCardsPage from "@/app/cards/page";
import MyTablePage from "@/app/my-shows/page";
import WhatWentPage from "@/app/my-shows/what-went/page";
import { GET as FILE } from "@/app/my-shows/what-went.csv/route";
import {
  addCardsToCase, cardsCsv, countHere, createCard, createShow, deleteShow, getCase, getRegistration, leaveShow, listMyCards, makeLot, markGone, putBack, registerForShow, removeFromCase, sellMine, setStatus, unsell, wentAtTwo, wentByMonth, wentCount, saying } from "@/lib/data";
import { freshDb, makeUser } from "@/lib/data/testkit";
import { getDb } from "@/lib/db";
import type { Show, User } from "@/lib/types";

let hector: User, other: User, motor: Show, lakes: Show;
const ids: Record<string, number> = {};
const words = (s: string) => s.replace(/<style[^>]*>.*?<\/style>/g, " ").replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");
const html = async (page: (p: never) => Promise<ReactElement>, sp: Record<string, string> = {}) => renderToStaticMarkup(await page({ params: Promise.resolve({}), searchParams: Promise.resolve(sp) } as never));
const mine = (sp?: Record<string, string>) => html(MyCardsPage as never, sp), went = (sp?: Record<string, string>) => html(WhatWentPage as never, sp);
const entry = (name: string, show = motor) => getCase(getRegistration(hector.id, show.id)!.id).find((e) => e.id === ids[name])!.show_card_id;
const file = async (q = "") => { const r = await FILE(new Request(`http://x/my-shows/what-went.csv${q}`)); return [r.status, (await r.text()).replace("\uFEFF", "").trimEnd().split("\r\n")] as const; };
const on = (day: string) => vi.setSystemTime(new Date(`${day}T18:00:00Z`));

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2027-01-09T18:00:00Z"), toFake: ["Date"] });
  freshDb();
  [hector, other] = [makeUser("Hector"), makeUser("Other")];
  const boss = makeUser("Boss").id;
  motor = createShow(boss, { name: "Motor City", starts_on: "2027-01-09", timezone: "UTC" });
  lakes = createShow(boss, { name: "Great Lakes", starts_on: "2027-01-18", timezone: "UTC" });
  for (const [name, quantity] of [["Lugia", 1], ["Mew", 1], ["Abra", 1], ["Onix", 1], ["Snorlax", 4]] as const) ids[name] = createCard(hector.id, { name, category: "Pokemon", set_name: "Base", quantity }).id;
  for (const s of [motor, lakes]) { registerForShow(hector.id, s.id, "A1"); addCardsToCase(hector.id, s.id, Object.values(ids)); }
  asks.who = hector;
  return () => vi.useRealTimers();
});

describe("the number in My cards", () => {
  it("is what is still here, with a link to the rest, until Undo", async () => {
    const before = words(await mine());
    expect(before).toContain("5 cards here");
    expect(before).not.toMatch(/sold or traded|None of these/);
    setStatus(hector.id, entry("Lugia"), "sold");
    const page = await mine();
    expect(words(page)).toContain("4 cards here 1 sold or traded");
    expect(page).toContain('href="/cards?gone=1"');
    expect(page).not.toContain("Select Lugia");
    expect(page).toContain("Select all 4 on this page");
    const rest = await mine({ gone: "1" });
    expect(words(rest)).toContain("1 card sold or traded 4 cards here");
    expect(rest).toContain("Select Lugia");
    expect(rest).not.toContain("Select Mew");
    setStatus(hector.id, entry("Lugia"), "available");
    expect(words(await mine())).toBe(before);
  });
  it("one of four copies sold: the card stays, with three", async () => {
    setStatus(hector.id, entry("Snorlax"), "sold");
    const page = words(await mine());
    expect(page).toContain("5 cards here");
    expect(page).toContain("1 sold, 3 left");
    expect(countHere(hector.id)).toEqual({ here: 5, gone: 0, zero: 0 });
  });
  it("a search finds what is here, and says that there is one that was sold", async () => {
    setStatus(hector.id, entry("Lugia"), "traded");
    expect(words(await mine({ q: "base" }))).toContain("4 cards of 4 here match 1 sold or traded");
    const page = await mine({ q: "lugia" });
    expect(words(page)).toContain("None of these are here any more See 1 sold or traded");
    expect(page).toContain('href="/cards?q=lugia&amp;gone=1"');
    expect(await mine({ q: "lugia", gone: "1" })).toContain("Select Lugia");
  });
  it("every way a card goes counts: sold at home, gone from the file, none left. One in a lot is here", async () => {
    makeLot(hector.id, motor.id, { name: "Two", showCardIds: [entry("Abra"), entry("Onix")] });
    expect(countHere(hector.id).here).toBe(5);
    sellMine(hector.id, ids.Lugia, 1, 1);
    getDb().prepare("UPDATE cards SET quantity = 0 WHERE id = ?").run(ids.Mew);
    expect(countHere(hector.id)).toEqual({ here: 3, gone: 2, zero: 1 });
    expect(words(await mine())).toContain("3 cards here 2 sold, traded or gone");
    expect(listMyCards(hector.id, { here: true }).map((c) => c.name)).toEqual(["Abra", "Onix", "Snorlax"]);
    // The file has them all, and what became of them.
    const lines = cardsCsv(hector.id).split("\r\n");
    expect(lines[0]).toMatch(/,Sold or traded$/);
    expect(lines.filter((l) => /^(Lugia|Mew|Abra)/.test(l)).map((l) => [l.split(",")[0], l.split(",").at(-1)])).toEqual([["Abra", ""], ["Lugia", "Sold"], ["Mew", "None left"]]);
  });
  it("goes through the collection no more often than before: twice for the page itself, and nothing by the way", async () => {
    setStatus(hector.id, entry("Lugia"), "sold");
    const db = getDb(), real = db.prepare.bind(db), asked: string[] = [];
    const spy = vi.spyOn(db, "prepare").mockImplementation(((sql: string) => { asked.push(sql); return real(sql); }) as never);
    const through = async (sp?: Record<string, string>) => { asked.length = 0; await mine(sp); return asked.filter((s) => /FROM cards c?\s*WHERE (?:c\.)?owner_id = \?/.test(s) && !/json_each|cert_number <> ''|LIMIT 1/.test(s)); };
    const plain = await through(), found = await through({ q: "mew" });
    spy.mockRestore();
    expect([plain.length, found.length]).toEqual([2, 3]);
    // What was sold is looked up among what was sold.
    const plan = (db.prepare(`EXPLAIN QUERY PLAN ${plain[0]}`).all(hector.id) as { detail: string }[]).map((r) => r.detail).join("\n");
    expect(plan).toContain("show_cards_gone (card_id=?)");
  });
});

describe("what went, all shows", () => {
  const sell = () => {
    setStatus(hector.id, entry("Lugia"), "sold"); setStatus(hector.id, entry("Snorlax"), "sold"); setStatus(hector.id, entry("Snorlax"), "sold");
    on("2027-01-12"); // Between the shows, in no case.
    for (const s of [motor, lakes]) removeFromCase(hector.id, entry("Abra", s));
    sellMine(hector.id, ids.Abra, 1, 1);
    on("2027-01-18");
    setStatus(hector.id, entry("Mew", lakes), "traded");
  };
  it("is linked from My table only after sales at two shows", async () => {
    const link = async () => (await html(MyTablePage as never)).includes("/my-shows/what-went");
    expect(await link()).toBe(false);
    setStatus(hector.id, entry("Lugia"), "sold");
    // It is marked in the other case too, and that is no sale there.
    expect([await link(), wentAtTwo(hector.id)]).toEqual([false, false]);
    sellMine(hector.id, createCard(hector.id, { name: "Home" }).id, 1, 1);
    expect(await link()).toBe(false);
    setStatus(hector.id, entry("Mew", lakes), "sold");
    expect(await link()).toBe(true);
    leaveShow(hector.id, lakes.id);
    expect(await link()).toBe(true);
    asks.who = other;
    expect(await link()).toBe(false);
  });
  it("has each card once, under the show where it went, and the sum is the month", async () => {
    sell();
    const [january, ...no] = wentByMonth(hector.id);
    expect(no).toEqual([]);
    expect(january.at.map((a) => [a.show?.name ?? "", wentCount(a), a.lines.map((l) => `${l.day} ${l.copies} ${l.title}`)])).toEqual([
      ["Great Lakes", "1 traded", ["2027-01-18 1 Mew"]], ["Motor City", "3 sold", ["2027-01-09 2 Snorlax", "2027-01-09 1 Lugia"]], ["", "1 sold", ["2027-01-12 1 Abra"]],
    ]);
    expect(january).toMatchObject({ month: "2027-01", sold: 4, traded: 1, gone: 0, shows: 2 });
    const page = words(await went());
    expect(page).toContain("January 2027: 4 sold, 1 traded, 2 shows");
    expect(page).toContain("Without a show: 1 sold");
    unsell(hector.id, ids.Abra);
    setStatus(hector.id, entry("Mew", lakes), "available");
    expect(wentByMonth(hector.id)[0]).toMatchObject({ sold: 3, traded: 0, shows: 1 });
  });
  it("names no amount and leaves no place for one, and is the vendor's alone", async () => {
    sell();
    const [status, lines] = await file("?month=2027-01");
    expect([status, lines]).toEqual([200, ["Date,Show,Card,Sold or traded,Copies", "2027-01-09,Motor City,Snorlax · Base,Sold,2", "2027-01-09,Motor City,Lugia · Base,Sold,1", "2027-01-12,,Abra · Base,Sold,1", "2027-01-18,Great Lakes,Mew · Base,Traded,1"]]);
    expect(await went()).not.toMatch(/\$|price|value|amount|total/i);
    expect([(await file("?month=2026-12"))[0], (await file("?month=x"))[0]]).toEqual([404, 404]);
    asks.who = other;
    expect([(await file())[0], words(await went())]).toEqual([404, expect.stringContaining("Nothing is marked sold yet")]);
    asks.who = null;
    expect((await file())[0]).toBe(401);
  });
  it("keeps a sale whose show was left or deleted, and says of “Sold or gone” no more than that", async () => {
    const own = createShow(hector.id, { name: "Own", starts_on: "2027-01-09", timezone: "UTC" });
    registerForShow(hector.id, own.id, "A1"); saying({ do: "later" }, () => addCardsToCase(hector.id, own.id, [ids.Onix]));
    setStatus(hector.id, entry("Onix", own), "sold");
    setStatus(hector.id, entry("Lugia"), "sold");
    leaveShow(hector.id, motor.id); leaveShow(hector.id, lakes.id); deleteShow(hector.id, own.id);
    on("2027-02-02");
    markGone(hector.id, [ids.Snorlax]);
    expect(wentByMonth(hector.id).map((m) => [m.month, wentCount(m), m.shows, m.at.map((a) => a.show?.name ?? "")])).toEqual([["2027-02", "4 sold or gone", 0, [""]], ["2027-01", "2 sold", 1, ["Motor City", ""]]]);
    expect(words(await went())).toContain("Other months January 2027: 2 sold, 1 show");
    putBack(hector.id, [ids.Snorlax]);
    expect(wentByMonth(hector.id)).toHaveLength(1);
  });
  it("no show can take its address", () => {
    expect(createShow(hector.id, { name: "What went", starts_on: "2027-03-01" }).slug).toBe("what-went-2");
  });
});
