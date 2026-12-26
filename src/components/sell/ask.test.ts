import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {}, push: () => {} }), usePathname: () => "/shows/hall/sell", useSearchParams: () => new URLSearchParams() }));
import { addCardsToCase, addSellLine, addToSell, answerAhead, askAhead, askedAhead, createCard, createShow, createWant, getShow, registerForShow, saveBuying, sellPlan } from "@/lib/data";
import { getDb } from "@/lib/db";
import { freshDb, makeUser } from "@/lib/data/testkit";
import { showToday } from "@/lib/format";
import { askedFor } from "@/lib/sell/plan";
import type { User } from "@/lib/types";
import { SellRound } from "./SellRound";
import { ShowCards } from "./ShowCards";

let fan: User, slabs: User, show: number, reg: number;
const card = (name: string, u = fan) => createCard(u.id, { name, category: "Basketball", set_name: "Prizm", year: 2021, grader: "PSA", grade: "10" }).id;
beforeEach(() => {
  freshDb();
  slabs = makeUser("Hardwood Slabs"); fan = makeUser("Victor");
  show = createShow(makeUser("Org").id, { name: "Hall", starts_on: showToday(null) }).id;
  reg = registerForShow(slabs.id, show, "C03").id;
  addCardsToCase(slabs.id, show, Array.from({ length: 10 }, (_, i) => card(`Rookie ${i}`, slabs)));
});
const plan = () => sellPlan(fan.id, show)!, table = () => plan().tables[0];
const act = async () => ({});
const page = () => renderToStaticMarkup(createElement(SellRound, { who: fan.id, slug: "hall", plan: plan(), acts: { ask: act, takeBack: act, say: act } }));
const ask = () => /<details[^>]*data-ask-ahead[\s\S]*?<\/details>/.exec(page())![0];
const ticks = () => [...ask().matchAll(/<input type="checkbox"[^>]*>[\s\S]*?<b>(.*?)<\/b>/g)].map((m) => [m[1], m[0].includes("checked")]);
const words = () => ask().replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("“Ask them first”", () => {
  it("ticks only what the table asked for, names it, and the vendor sees no other card", () => {
    saveBuying(slabs.id, { says: { kinds: ["basketball"], line: "Cade Cunningham first. Anybody else, I will look" } });
    addToSell(fan.id, show, [card("Michael Jordan"), card("Cade Cunningham"), card("Jalen Green")]);
    expect(ticks()).toEqual([["Cade Cunningham PSA 10", true], ...ticks().slice(1)]);
    expect(ticks().slice(1).map((t) => t[1])).toEqual([false, false]);
    expect(words()).toContain("Hardwood Slabs then sees your name and: Cade Cunningham PSA 10 .");
    askAhead(fan.id, reg, askedFor(table()));
    expect(askedAhead(slabs.id, getShow(show)!)[0].cards.map((c) => c.name)).toEqual(["Cade Cunningham"]);
  });
  it("needs no extra tap when they asked for every one of them", () => {
    saveBuying(slabs.id, { says: { kinds: ["basketball"], line: "" } });
    const names = ["Cade Cunningham", "Jalen Green", "Evan Mobley", "Scottie Barnes", "Franz Wagner", "Josh Giddey"];
    for (const n of names) createWant(slabs.id, { query: n });
    addToSell(fan.id, show, names.map((n) => card(n)));
    expect(ticks().filter((t) => t[1])).toHaveLength(6);
    expect(ask()).toContain("Ask if I should bring them over");
  });
  it("ticks nothing at a table that asked for nothing in particular, and waits for a tick", () => {
    addToSell(fan.id, show, [card("Michael Jordan"), card("Cade Cunningham")]);
    expect(askedFor(table())).toEqual([]);
    expect(ticks().map((t) => t[1])).toEqual([false, false]);
    expect(ask()).toMatch(/<button[^>]*disabled[^>]*>Tick a card to ask about it/);
    expect(ask()).not.toContain("then sees your name and");
  });
  it("shows them the same cards first, and the others after one tap", () => {
    addToSell(fan.id, show, [card("Michael Jordan"), card("Cade Cunningham"), card("Jalen Green")]);
    const cards = Object.values(plan().cards), cade = cards.find((c) => c.name.startsWith("Cade"))!;
    const screen = (first: string[]) => renderToStaticMarkup(createElement(ShowCards, { vendor: "Hardwood Slabs", cards, first, onClose: () => {}, onSold: () => {}, onNothing: () => {} }));
    expect(screen([cade.key])).toContain("Cade Cunningham");
    expect(screen([cade.key])).not.toContain("Michael Jordan");
    expect(screen([cade.key])).toContain("Show the others too");
    expect(screen([])).toContain("Michael Jordan");
  });
});

// Grace has a found box and writes three lines, each a little more honest than the one before.
describe("one more line does not cost a good table", () => {
  const LINES = ["About 600 baseball and football cards, 1970s to 1990s, four shoe boxes", "1986 Fleer Michael Jordan PSA 6", "300 baseball cards, 1980s"];
  const regs: Record<string, number> = {};
  beforeEach(() => {
    addCardsToCase(slabs.id, show, [createCard(slabs.id, { name: "Michael Jordan", category: "Basketball", set_name: "1986 Fleer", year: 1986, grader: "PSA", grade: "8" }).id]);
    const hall: [string, string, string[], string[], string][] = [
      ["Honolulu Blue", "C14", ["football"], ["Lions", "Barry Sanders"], "Lions, any year, any shape. Other quarterbacks if they are slabbed."],
      ["Northville", "H21", ["football"], ["Barry Sanders"], "Football before 2000. I am filling the last pages of forty years."],
      ["Diamond", "D21", ["football", "baseball"], ["Lions", "Tigers"], "Lions and Tigers first. Rookies and autos of anybody else, I will look."],
      ["Gridiron", "D22", ["football"], ["Lions"], "Lions first. Rookies of anybody else, I will look."],
    ];
    for (const [name, booth, kinds, names, line] of hall) { const u = makeUser(name); regs[name] = registerForShow(u.id, show, booth).id; saveBuying(u.id, { says: { kinds, names, line } }); }
  });
  const write = (i: number) => { addSellLine(fan.id, show, LINES[i]); return plan(); };
  const at = (p: ReturnType<typeof plan>, name: string) => p.tables.find((t) => t.id === regs[name]);
  it("the one that wants a line, and the only one for baseball, stay", () => {
    for (const i of [0, 1, 2]) {
      const p = write(i);
      expect(at(p, "Northville"), LINES[i]).toMatchObject({ named: ["l1"] });
      expect(at(p, "Diamond"), LINES[i]).toBeTruthy();
      expect(p.tables).toHaveLength(3);
    }
    expect(at(plan(), "Honolulu Blue") ?? at(plan(), "Gridiron")).toBeUndefined(); // a third "will have a look" is what goes
  });
  it("a table that was asked stays with its question, also when it only has a look, and after a no", () => {
    write(0);
    const asked = plan().tables.find((t) => t.id !== regs.Northville && t.id !== regs.Diamond)!;
    askAhead(fan.id, asked.id, ["l1"]);
    for (const i of [1, 2]) expect(write(i).tables.find((t) => t.id === asked.id)).toMatchObject({ ask: "asked" });
    expect(page()).toContain("You asked. No answer yet");
    const vendor = getDb().prepare("SELECT user_id AS id FROM show_vendors WHERE id = ?").get(asked.id) as { id: number }, note = askedAhead(vendor.id, getShow(show)!)[0].id;
    answerAhead(vendor.id, note, false);
    expect(plan().tables.find((t) => t.id === asked.id)).toMatchObject({ ask: "no" });
    expect([at(plan(), "Northville"), at(plan(), "Diamond")].every(Boolean)).toBe(true);
  });
  it("says how many more there are, and one tap shows them", () => {
    [0, 1, 2].forEach(write);
    const p = plan(), html = page();
    expect(p.tables.length + p.others!.length).toBe(5);
    expect(html).toContain("Show the other 2 tables that might want these");
    for (const o of p.others!) expect(html).toMatch(new RegExp(`vendors/${o.id}"[^>]*>${o.vendor}</a><p[^>]*>They will have a look`));
  });
});
