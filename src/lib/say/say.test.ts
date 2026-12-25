import { readdirSync, readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Say, SayLink } from "@/components/say/Say";
import { newHere, sayCard, type SayCard } from "./card";
import { coach, spoken, WORDS, MANNERS, type Coach } from "./coach";
import { a, LEAVE, offerTrade, the } from "./common";
import { CARDS, deal, ENDINGS, fill, isEnd, PRICES, SCENES, type Ending, type Scene } from "./practice";

const card = (o: Partial<SayCard> = {}): SayCard => ({ name: "Charizard", grader: "", grade: "", location: "on_floor", intent: "for_sale", status: "available", ...o });
const lines = (c: Coach | null) => c!.lines.map((l) => l.say);
const everything = (c: Coach | null) => [...c!.first, ...c!.lines.flatMap((l) => [l.when, l.say, l.note ?? ""]), ...c!.words.map((w) => WORDS[w].join(" "))].join("\n");

/** The other money in any sentence: what somebody saw elsewhere, asked as a question. */
const ELSEWHERE = /I saw (it goes|they go) for about \$5 elsewhere\. (Is yours|Are yours) different\?/;
/** Somebody with a present to buy says what they can spend. It is no card's price. */
const PRESENT = "It’s a present, and I have $40. ";

/** Every kind of card at every kind of table. */
const every: SayCard[] = [];
for (const location of ["on_floor", "behind_case", "off_site"] as const)
  for (const intent of ["for_sale", "for_trade", "sale_or_trade", "pc"] as const)
    for (const status of ["available", "reserved"] as const)
      for (const hold of [undefined, "yes", "asked"] as const)
        for (const lot of [undefined, 3])
          for (const away of [undefined, "10:30"])
            for (const slab of [false, true])
              for (const name of ["Charizard", "The One Ring", "Umbreon VMAX (Alternate Art Secret) #215/203", "1952 Topps Mickey Mantle Baseball Card, All-Star Edition, Reprint", "???", "ピカチュウ", "Paldea Booster Box", "Topps commons"])
                every.push(card({ name, location, intent, status, hold, lot, away, ...(slab && { grader: "PSA", grade: "9" }) }));

/** Money, shares, and anything that sounds like a way to win. */
const PRICEY = /[$€£%]|\bdollars?\b|\bpercent\b|\bhalf\b|\bdiscount|\blowball|\bdeal\b.*\bsteal\b|\bcheap|\bworth\b|\bovercharg|\boverpriced|\bmarket value|\btrick\b|\bnegotiat|\bcounter\b/i;
/** Nobody's pronouns are known. */
const GENDER = /\b(he|she|him|his|hers?|himself|herself|sir|ma’am|madam|guys?|dude|bro|buddy|man|lady|gentleman)\b/i;

describe("what to say about a card", () => {
  it("makes sense in every situation", () => {
    expect(every.length).toBeGreaterThan(2000);
    for (const live of [true, false]) for (const c of every) {
      const got = coach(c, live), text = everything(got).replace(PRESENT, "").replace(ELSEWHERE, ""), at = JSON.stringify([c, live]);
      expect(text, at).not.toMatch(/undefined|null|NaN|\[object|\{|\}| {2}|\?\?\?|\bthe the\b|\ba the\b|\bthe a\b| ,| \./i);
      expect(text, at).not.toMatch(PRICEY);
      expect(text.replace(/One Ring|Mantle/g, ""), at).not.toMatch(GENDER);
      // Figures belong to the card or to the clock.
      expect(text.replace(/PSA 9|10:30/g, ""), at).not.toMatch(/\d/);
      expect(got!.lines[got!.lines.length - 1].when, at).toBe("To leave");
      expect(got!.lines.length, at).toBeLessThanOrEqual(10);
      expect(new Set(lines(got)).size, at).toBe(got!.lines.length);
      for (const l of got!.lines) { expect(l.say, at).toMatch(/^[A-Z].*[.!?]$/); expect(l.say.length, at).toBeLessThanOrEqual(130); }
      expect(got!.lines.find((l) => l.when === "Say hello")!.say, at).toMatch(/^Hi!/);
      // What the page says and the sentences go together.
      const priced = /asking for|cash|spend/.test(lines(got).join(" "));
      if (c.intent === "pc" || c.intent === "for_trade" || c.location === "off_site" || (c.status === "reserved" && c.hold !== "yes")) expect(priced, at).toBe(false);
      else expect(priced, at).toBe(true);
      if (c.intent === "for_sale") expect(text, at).not.toMatch(/\btrade\b/i);
      if (c.location === "off_site") expect(text, at).not.toMatch(/pick (it|anything) up|take a (quick )?look/);
      if (c.lot && c.intent !== "pc") { expect(text, at).toMatch(/\blot\b/); expect(text, at).not.toMatch(/another one with it/); }
      expect(got!.first.some((f) => f.includes("10:30")), at).toBe(live && Boolean(c.away) && c.location !== "off_site");
      expect(got!.first.some((f) => f.includes("isn’t open yet")), at).toBe(!live);
      // The price is asked about once.
      expect(text.match(/Is there any room on/g)?.length ?? 0, at).toBeLessThanOrEqual(1);
    }
  });
  it("says each kind the way people do", () => {
    const hello = (o: Partial<SayCard>) => lines(coach(card(o)))[0];
    expect(hello({})).toBe("Hi! Could I take a look at the Charizard, please?");
    expect(hello({ grader: "PSA", grade: "9" })).toBe("Hi! Could I take a look at the PSA 9 Charizard, please?");
    expect(hello({ grader: "SGC", grade: "10", location: "behind_case" })).toBe("Hi! ShowSwap says you have an SGC 10 Charizard behind the case. Could I see it, please?");
    expect(hello({ grader: "TAG", grade: "9.5", location: "behind_case" })).toContain("a TAG 9.5 Charizard");
    expect(hello({ grader: "PSA", grade: "Authentic Altered" })).toContain("the Charizard,");
    expect(hello({ name: "The One Ring", location: "behind_case" })).toContain("you have The One Ring behind");
    expect(hello({ lot: 4 })).toBe("Hi! Could I take a look at the lot with the Charizard in it, please?");
    expect(hello({ intent: "pc" })).toBe("Hi! I know the Charizard isn’t for sale. Could I just take a look?");
    expect(hello({ status: "reserved" })).toBe("Hi! I’m here about the Charizard. I know it’s on hold for somebody.");
    expect(hello({ status: "reserved", hold: "yes" })).toBe("Hi! You’re holding the Charizard for me on ShowSwap. Could I see it, please?");
    expect(hello({ away: "10:30" })).toBe("Hi! I’ll come back when they’re here. Around 10:30, right?");
    expect(hello({ location: "off_site" })).toBe("Hi! ShowSwap says you have a Charizard, but not at this show. Could I see it another time?");
    expect(lines(coach(card({ other: "Gengar" })))).toContain("If I took the Gengar, too, what would they be together?");
    expect(lines(coach(card({ other: "Charizard" })))).toContain("If I took another one with it, what would they be together?");
  });
  it("points at the phone when nobody could say the name", () => {
    const c = coach(card({ name: "???" }))!;
    expect(c.lines[0]).toMatchObject({ say: "Hi! Could I take a look at a card I saw on ShowSwap, please?", note: expect.stringMatching(/^Show them the card on this page\./) });
    expect([spoken("Pikachu (Promo) #58"), spoken("Blaine’s Charizard"), spoken("x".repeat(40)), spoken("#12"), spoken("Captain Hook, Thinking a Happy Thought"), spoken("Hunger of the Ancient One - Exquisite Blood")]).toEqual(["Pikachu", "Blaine’s Charizard", "", "", "Captain Hook", "Hunger of the Ancient One"]);
  });
  it("has the two things somebody new wants to ask: is it real, and what for a present", () => {
    const real = "Is this a real one? How can I tell?";
    expect(lines(coach(null))).toEqual(expect.arrayContaining([real, `${PRESENT}What would you pick?`]));
    expect(lines(coach(card()))).toEqual(expect.arrayContaining([real, `${PRESENT}Is there something like it for that?`]));
    expect(lines(coach(card({ name: "Topps commons" })))).toContain("Are these real? How can I tell?");
    // One that is not for cash is still asked about, and no present is bought with it.
    expect(lines(coach(card({ intent: "for_trade" }))).join()).toMatch(/real one/);
    for (const o of [{ intent: "for_trade" }, { intent: "pc" }, { location: "off_site" }, { status: "reserved" }] as const) expect(lines(coach(card(o))).join()).not.toMatch(/present/);
  });
  it("does not stumble over odd names", () => {
    const hello = (name: string, o: Partial<SayCard> = {}) => lines(coach(card({ name, ...o })))[0], back = { location: "behind_case" } as const;
    expect(["[Japanese] Pikachu", "Pikachu（日本語）", "ピカチュウ Pikachu", "Pikachu 025/165", "Charizard ★", "Umbreon ☆ Gold", "ピカチュウ", "Лугия", "Lugia $40", "Lugia 40 bucks", "💎🔥"].map(spoken))
      .toEqual(["Pikachu", "Pikachu", "Pikachu", "Pikachu", "Charizard", "Umbreon Gold", "", "", "", "", ""]);
    expect(hello("ピカチュウ", { grader: "PSA", grade: "9" })).toBe("Hi! Could I take a look at a card I saw on ShowSwap, please?");
    expect(hello("N's Zoroark", back)).toContain("you have an N’s Zoroark behind");
    expect(hello("Misty's Tears", back)).toContain("you have a Misty’s Tears behind the case. Could I see it, please?");
    expect(hello("Miss Fortune Sisters")).toContain("the Miss Fortune Sisters, please?");
    expect(hello("Topps commons", back)).toBe("Hi! ShowSwap says you have Topps commons behind the case. Could I see them, please?");
    expect(lines(coach(card({ name: "Topps commons" })))).toEqual(expect.arrayContaining(["What are you asking for them?", "I’ll take them, thanks! Do you want cash, or is an app okay?"]));
    expect(hello("Topps commons", { intent: "pc" })).toContain("the Topps commons aren’t for sale");
  });
  it("does not take a sealed box for a raw card with edges", () => {
    for (const name of ["Evolving Skies Booster Box", "Paldea Evolved Elite Trainer Box", "Sealed 1999 Fleer pack", "Celebrations ETB"]) {
      const c = coach(card({ name }))!;
      expect(everything(c), name).not.toMatch(/edges/);
      expect(c.words, name).not.toContain("raw");
    }
    expect(everything(coach(card({ name: "Boxer Pack Mule" })))).toMatch(/edges/);
  });
  it("has nothing for a card that is gone, and something for any table", () => {
    expect([coach(card({ status: "sold" })), coach(card({ status: "traded" }))]).toEqual([null, null]);
    for (const live of [true, false]) { const t = everything(coach(null, live)).replace(PRESENT, "").replace(ELSEWHERE, ""); expect(t).not.toMatch(PRICEY); expect(t).toContain(LEAVE); expect(t).toContain("Do you buy or trade?"); }
    expect(MANNERS).not.toMatch(PRICEY);
  });
  it("has a polite sentence for whoever saw another number, and nobody is told to put the phone away", () => {
    for (const live of [true, false]) for (const c of [coach(card(), live), coach(null, live)]) expect(lines(c)).toContain("I saw it goes for about $5 elsewhere. Is yours different?");
    for (const c of every) {
      const got = coach(c, true);
      expect(everything(got), JSON.stringify(c)).not.toMatch(/\bphone\b/);
      if (c.intent === "pc" || c.intent === "for_trade" || c.location === "off_site") expect(everything(got), JSON.stringify(c)).not.toMatch(ELSEWHERE);
    }
    expect(everything(coach(null, true))).not.toMatch(/\bphone\b|\bfair\b/);
  });
  it("explains only words with one line each, and only where they belong", () => {
    for (const [word, means] of Object.values(WORDS)) { expect(means.length, word).toBeLessThan(80); expect(means).toMatch(/\.$/); }
    expect(coach(card({ intent: "pc" }))!.words).toEqual([]);
    expect(coach(card({ intent: "pc", grader: "PSA", grade: "9" }))!.words).toEqual([]);
    expect([coach(card())!.words.at(-1), coach(card({ grader: "PSA", grade: "9" }))!.words.at(-1)]).toEqual(["raw", "slab"]);
    expect(coach(card({ lot: 2 }))!.words).toContain("lot");
    expect(coach(card())!.words).not.toContain("lot");
  });
  it("shares its words with the other pages that say one", () => {
    expect([a("Umbreon"), a("Unicorn"), a("One Piece Luffy"), a("Eevee"), a("Eureka"), a("The One Ring"), the("Gengar"), the("the Hulk")]).toEqual(["an Umbreon", "a Unicorn", "a One Piece Luffy", "an Eevee", "a Eureka", "The One Ring", "the Gengar", "the Hulk"]);
    expect(offerTrade(["Gengar"], "Lugia")).toBe("Hi, I have a Gengar. Would you trade your Lugia for it?");
  });
});

it("is in sight for an account of the last two weeks, or none", () => {
  const now = Date.parse("2026-05-20T12:00:00Z");
  expect([null, { created_at: "2026-05-20T11:00:00Z" }, { created_at: "2026-05-07T00:00:00Z" }, { created_at: "2026-05-01T00:00:00Z" }].map((u) => newHere(u, now))).toEqual([true, true, true, false]);
  expect(sayCard({ ...card(), id: 7, vendor_name: "Vintage Vault" } as SayCard, { lot: 1 })).toEqual(card());
});

// ---- The practice round ----

interface Step { they: string; say?: string; why?: string }
export interface Way { steps: Step[]; end: Ending }
function ways(scene: Scene, key = "start", steps: Step[] = []): Way[] {
  const t = scene.talk[key];
  if (!t) throw new Error(`${scene.id}: nothing at ${key}`);
  if (steps.length > 6) throw new Error(`${scene.id}: goes round`);
  if (isEnd(t)) return [{ steps: [...steps, { they: t.they }], end: t.end }];
  return t.replies.flatMap(([say, why, to]) => ways(scene, to, [...steps, { they: t.they, say, why }]));
}
const linesOf = (s: Scene) => [s.setup, ...Object.values(s.talk).flatMap((t) => [t.they, ...(isEnd(t) ? [] : t.replies.flatMap(([say, why]) => [say, why]))])];

describe("the practice round", () => {
  it.each(SCENES.map((s) => [s.id, s] as const))("ends well whatever they say, and never says a thing twice: %s", (_, scene) => {
    const all = ways(scene);
    expect(all.length).toBeGreaterThan(20);
    for (const { steps, end } of all) {
      const said = steps.flatMap((s) => [s.they, s.say, s.why].filter((x) => x !== undefined)), at = said.join(" / "), replies = steps.filter((s) => s.say).length;
      expect(replies, at).toBeGreaterThanOrEqual(3);
      expect(replies, at).toBeLessThanOrEqual(5);
      expect(new Set(said).size, at).toBe(said.length);
      expect(ENDINGS[end], at).toBeDefined();
      // A price is named, and no other price of the same card after it.
      expect((at.match(/\{n\}/g) ?? []).length, at).toBeLessThanOrEqual(1);
    }
    // Several ways to end, and nothing written that nobody can get to.
    expect(new Set(all.map((w) => w.end)).size).toBeGreaterThanOrEqual(3);
    const met = new Set(all.flatMap((w) => w.steps.map((s) => s.they)));
    for (const [key, t] of Object.entries(scene.talk)) expect(met.has(t.they), key).toBe(true);
    for (const t of Object.values(scene.talk)) if (!isEnd(t)) expect(new Set(t.replies.map((r) => r[0])).size).toBe(3);
  });
  it("has all four endings, eight situations, and lines short enough to say", () => {
    expect(SCENES.length).toBe(8);
    expect(new Set(SCENES.flatMap((s) => ways(s).map((w) => w.end)))).toEqual(new Set(["bought", "traded", "walked", "later"]));
    for (const l of SCENES.flatMap(linesOf)) { expect(l.length, l).toBeLessThanOrEqual(100); expect(l, l).toMatch(/^[A-Z{].*[.!?]$/); }
  });
  it("takes nobody for somebody with cards to trade", () => {
    for (const s of SCENES) expect(s.setup, s.id).not.toMatch(/binder|you brought|your cards?\b/i);
    const trade = SCENES.find((s) => s.id === "a trade")!, start = trade.talk.start;
    if (isEnd(start)) throw new Error("over before it began");
    const [, , to] = start.replies.find(([say]) => say === "No, I didn’t bring any cards.")!;
    const without = ways(trade, to);
    expect(new Set(without.map((w) => w.end))).toEqual(new Set(["bought", "walked", "later"]));
    for (const w of without) expect(w.steps.map((s) => s.say).join(" ")).not.toMatch(/trade|swap/i);
  });
  it("teaches no way to get a price down, no gender, no money but buttons, and explains each word where it comes up", () => {
    const text = [...SCENES.flatMap(linesOf), ...Object.values(ENDINGS).flat()];
    for (const l of text) { expect(l, l).not.toMatch(PRICEY); expect(l, l).not.toMatch(GENDER); expect(l.replace(/\{\w+\}/g, ""), l).not.toMatch(/\d/); }
    for (const s of SCENES) for (const t of Object.values(s.talk)) if (!isEnd(t)) {
      for (const [w, r] of [["comps", /\bcomps\b/], ["firm", /\bfirm\b/], ["lot", /\bthe lot\b/], ["see", /see it at/]] as const) if (r.test(t.they)) expect(t.words, t.they).toContain(w);
      for (const [say, , , word] of t.replies) { if (/best on it/.test(say)) expect(word).toBe("best"); if (/any room/.test(say)) expect(word).toBe("room"); }
    }
  });
  it("puts in made-up cards and numbers, another situation each time", () => {
    const seen: string[] = [];
    for (let i = 0; i < 40; i++) {
      const r = deal(seen);
      expect(seen.slice(-(SCENES.length - 1))).not.toContain(r.scene.id);
      seen.push(r.scene.id);
      expect(r.cards[0]).not.toBe(r.cards[1]);
      expect(r.prices[0]).not.toBe(r.prices[1]);
      for (const l of linesOf(r.scene)) expect(fill(l, r)).not.toMatch(/undefined|[{}]/);
    }
    expect(new Set(seen).size).toBe(SCENES.length);
    expect(deal([], () => 0.9999999).scene).toBeDefined();
    expect(fill("{A} and {the2}: {n}, {m}.", { cards: ["Turnip Knight", "Sock Dragon"], prices: ["twelve", "sixty"] })).toBe("A Turnip Knight and the Sock Dragon: twelve buttons, sixty buttons.");
  });
  it("never has the name of a real card or a table in it", () => {
    // Every card and table of the demo, and every Pokémon.
    const real = ["src/lib/demo", "src/lib/search/data"].flatMap((d) => readdirSync(d).filter((f) => f.endsWith(".ts")).map((f) => readFileSync(`${d}/${f}`, "utf8"))).join("\n").toLowerCase();
    expect(real).toContain("charizard");
    for (const name of CARDS) expect(real, name).not.toContain(name.toLowerCase());
    expect(PRICES.join()).not.toMatch(/\d/);
    // It cannot: the round is dealt without being told where it is opened.
    expect(readFileSync("src/components/say/Practice.tsx", "utf8")).not.toMatch(/SayCard|props\.card|vendor_name|slug/);
  });
});

describe("where it lives", () => {
  const files = [...readdirSync("src/components/say").map((f) => `src/components/say/${f}`), "src/lib/say/coach.ts", "src/lib/say/practice.ts", "src/lib/say/card.ts", "src/lib/say/common.ts"];
  it("nothing is sent or kept", () => {
    for (const f of files) expect(readFileSync(f, "utf8"), f).not.toMatch(/\bfetch\(|sendBeacon|XMLHttpRequest|localStorage|sessionStorage|document\.cookie|"use server"|indexedDB/);
  });
  it("the sentences stay out of the Worker: only the phone's parts import them", () => {
    const config = readFileSync("next.config.ts", "utf8");
    expect(config).toMatch(/\["Coach", "Practice"\][^\n]+say\/none\.ts/);
    const who: string[] = [];
    const walk = (dir: string) => { for (const e of readdirSync(dir, { withFileTypes: true })) { const p = `${dir}/${e.name}`; if (e.isDirectory()) walk(p); else if (/\.tsx?$/.test(p) && !p.includes(".test.") && /say\/(coach|practice)"|from "\.\/(coach|practice)"/.test(readFileSync(p, "utf8"))) who.push(p); } };
    walk("src");
    expect(who.sort()).toEqual(["src/components/say/Coach.tsx", "src/components/say/Practice.tsx", "src/lib/say/practice.ts"]);
  });
  it("draws nothing before the tap, and a plain link", () => {
    expect(renderToStaticMarkup(createElement(Say, { slug: "x", live: true, card: card() }))).toBe("");
    expect(renderToStaticMarkup(createElement(SayLink))).toMatch(/^<a href="#say"[^>]*>What do I say\?<\/a>$/);
  });
});
