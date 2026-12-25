import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {}, push: () => {} }), usePathname: () => "/shows/hall/sell", useSearchParams: () => new URLSearchParams() }));
import { addCardsToCase, addToSell, askAhead, askedAhead, createCard, createShow, createWant, getShow, registerForShow, saveBuying, sellPlan } from "@/lib/data";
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
