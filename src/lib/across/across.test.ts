import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { allNames } from "@/components/across/names";
import { facts, knownOf, nameIn, printed, type AcrossCard } from "./card";
import { LANGS, LANG_NAME, PHRASES, type Lang, type Phrase } from "./phrases";
import { CHILD, STAFF_ANSWERS, STAFF_SAYS, STAFF_TO_WORDS, TO_STAFF } from "./staff";
import { ENDS, START, TALK, TO_WORDS, WRITES, WRITTEN, answersTo, follow, fresh, opening, questions, starts, times, type Ask, type Known, type Moment } from "./talk";

const keys = Object.keys(PHRASES) as Phrase[], asks = Object.keys(TALK) as Ask[];

describe("the phrases", () => {
  it("say everything in every language, with nothing left in English by mistake", () => {
    for (const k of keys) {
      expect(Object.keys(PHRASES[k]).sort(), k).toEqual([...LANGS].sort());
      for (const l of LANGS) {
        const s = PHRASES[k][l];
        expect(s.trim(), `${k} ${l}`).toBe(s);
        expect(s.length, `${k} ${l}`).toBeGreaterThan(0);
        if (l !== "en" && k !== "no") expect(s === PHRASES[k].en && !/^1st Edition$/.test(s), `${k} ${l}`).toBe(false);
      }
    }
    for (const l of LANGS) expect(LANG_NAME[l]).toBeTruthy();
  });
  it("are written in the signs of their language", () => {
    const signs: Partial<Record<Lang, RegExp>> = { ja: /[\u3040-\u30ff\u4e00-\u9fff]/, ko: /[\uac00-\ud7af]/, "zh-Hans": /[\u4e00-\u9fff]/, "zh-Hant": /[\u4e00-\u9fff]/ };
    for (const k of keys) for (const l of LANGS) {
      const s = PHRASES[k][l];
      if (s !== "1st Edition" && signs[l]) expect(s, `${k} ${l}`).toMatch(signs[l]);
      if (l.startsWith("zh")) expect(s, `${k} ${l}`).not.toMatch(/[\u3040-\u30ff\uac00-\ud7af]/);
      if (l === "en" || l === "es" || l === "fr") expect(s, `${k} ${l}`).not.toMatch(/[\u3040-\uffef]/);
    }
    // Signs that only the other way of writing Chinese has.
    const all = (l: Lang) => keys.map((k) => PHRASES[k][l]).join("");
    expect(all("zh-Hans")).not.toMatch(/[請問張賣嗎麼換讓還類這個來們說發給謝關閉顯選點對員帶現沒寫語開慮]/);
    expect(all("zh-Hant")).not.toMatch(/[请问张卖吗么换让还类这个来们说发给谢关闭显选点对员带现没写语开虑]/);
  });
  it("keep the time where it is said, and name no other thing to fill in, no money and no figure", () => {
    for (const k of keys) for (const l of LANGS) {
      const s = PHRASES[k][l];
      expect(s.match(/[{}]/g)?.length ?? 0, `${k} ${l}`).toBe(k === "back" ? 2 : 0);
      if (k === "back") expect(s).toContain("{time}");
      expect(s, `${k} ${l}`).not.toMatch(/[$€£¥₩]|\bUSD\b/);
      expect(s.replace(/1st Edition|1ED|Édition 1|1枚/g, ""), `${k} ${l}`).not.toMatch(/\d/);
    }
  });
  it("end a question with a question mark in every language or in none", () => {
    for (const a of asks) {
      const marks = LANGS.filter((l) => l !== "es" || a !== "back").map((l) => /[?？]$/.test(PHRASES[a][l]));
      expect(new Set(marks).size, a).toBe(1);
      expect(PHRASES[a].es.includes("?"), a).toBe(PHRASES[a].es.includes("¿"));
    }
  });
  it("tell two answers to one question apart in every language", () => {
    for (const a of asks) for (const l of LANGS) {
      const said = TALK[a].answers.map(([k]) => PHRASES[k][l]);
      expect(new Set(said).size, `${a} ${l}`).toBe(said.length);
    }
  });
});

describe("the conversation", () => {
  it("has two to four answers to every question, and one at least to what is only said", () => {
    for (const a of asks) {
      const n = TALK[a].answers.length;
      expect(n, a).toBeGreaterThanOrEqual(ENDS.includes(a) ? 1 : 2);
      expect(n, a).toBeLessThanOrEqual(4);
    }
    expect(TO_WORDS).toHaveLength(4);
  });
  it("goes on from every answer or has come to its end, and a goodbye can be reached from everywhere", () => {
    const next = (a: Ask) => TALK[a].answers.flatMap(([, n]) => n);
    // Nothing in particular follows: the list from the start, which has them all.
    const ends = new Set<Ask>([...ENDS, ...asks.filter((a) => TALK[a].answers.some(([, n]) => !n.length))]);
    for (let grew = true; grew;) {
      grew = false;
      for (const a of asks) if (!ends.has(a) && next(a).some((n) => ends.has(n))) { ends.add(a); grew = true; }
    }
    expect(asks.filter((a) => !ends.has(a))).toEqual([]);
  });
  const sides: [string, Omit<Moment, "asked">][] = [
    ["visitor", { side: "visitor", card: null, same: false }], ["vendor", { side: "vendor", card: null, same: true }],
    ...(["for_sale", "for_trade", "sale_or_trade", "pc", undefined] as Known["intent"][]).map((intent): [string, Omit<Moment, "asked">] => [`visitor, ${intent}`, { side: "visitor", card: { intent }, same: false }]),
    ...(["yes", "asked"] as const).map((hold): [string, Omit<Moment, "asked">] => [`visitor, hold ${hold}`, { side: "visitor", card: { intent: "for_sale", hold }, same: false }]),
  ];
  it.each(sides)("never asks the same thing twice and always comes to an end: %s", (_, start) => {
    let paths = 0;
    const walk = (ask: Ask, asked: Ask[], depth: number) => {
      for (const [answer] of TALK[ask].answers) {
        const at = { ...start, asked: [...asked, ask] }, next = follow(ask, answer, at);
        paths++;
        expect(next.length).toBeLessThanOrEqual(3);
        for (const n of next) if (!TALK[n].again) expect(at.asked).not.toContain(n);
        if (ENDS.includes(ask)) expect(next).toEqual([]);
        // The one question that may come again is an answer to "later would be better", and it always has a goodbye beside it.
        if (next.includes("back") && asked.includes("back")) expect(next.some((n) => ENDS.includes(n)) || questions(at).some((n) => ENDS.includes(n))).toBe(true);
        if (depth) next.forEach((n) => walk(n, at.asked, depth - 1));
      }
    };
    for (const a of questions({ ...start, asked: [] })) walk(a, [], 4);
    expect(paths).toBeGreaterThan(500);
  });
  it("keeps each side to its own questions", () => {
    const of = (side: Moment["side"], card: Known | null) => questions({ side, card, same: false, asked: [] });
    // "Could you write it down?" makes sense only after a price: it follows, and is on no list.
    const vendor = new Set(of("vendor", null)), visitor = new Set<Ask>([...of("visitor", {}), "write", "holding", "askedHold"]);
    for (const a of asks) for (const [, next] of TALK[a].answers) for (const n of next) {
      if (vendor.has(a) && !visitor.has(a)) expect(vendor.has(n), `${a} -> ${n}`).toBe(true);
      if (visitor.has(a) && !vendor.has(a)) expect(visitor.has(n), `${a} -> ${n}`).toBe(true);
    }
    expect([...vendor].filter((a) => visitor.has(a)).sort()).toEqual(["deaf", "speak"]);
    // Every question can be found.
    expect(asks.filter((a) => !vendor.has(a) && !visitor.has(a))).toEqual([]);
  });
  it("offers somebody who does not hear no answer by voice, and writing first", () => {
    for (const a of asks) {
      const all = TALK[a].answers.map(([k]) => k), got = answersTo(a, true);
      expect(answersTo(a, false)).toEqual(all);
      expect(got.length, a).toBeGreaterThan(0);
      expect(got, a).not.toContain("tellYou");
      if (all.includes(WRITES)) expect(got[0], a).toBe(WRITES);
      expect([...got].sort()).toEqual(all.filter((k) => k !== "tellYou").sort());
    }
  });
  it.each(sides)("has “I cannot hear you” among the first four until it is on: %s", (_, start) => {
    const now = starts({ ...start, asked: [] });
    expect([now.length, now.includes("deaf")]).toEqual([START, true]);
    expect(starts({ ...start, asked: [], deaf: true })).not.toContain("deaf");
    expect(starts({ ...start, asked: [], deaf: true })).toHaveLength(START);
  });
  it.each(sides)("lets every question be asked again from the list, and suggests none twice: %s", (_, start) => {
    const all = questions({ ...start, asked: [] }), at = { ...start, asked: all };
    expect(questions(at)).toEqual(all);
    expect(fresh(at).filter((a) => !TALK[a].again)).toEqual([]);
  });
  it("follows an answer as people do", () => {
    const at = (asked: Ask[], card: Known = {}): Moment => ({ side: "visitor", card, same: false, asked });
    expect(follow("sale", "notSale", at(["sale"])).slice(0, 2)).toEqual(["trade", "binder"]);
    expect(follow("sale", "yesSale", at(["sale"]))[0]).toBe("see");
    expect(follow("see", "ofCourse", at(["sale", "see"]))).toEqual(["first", "tongue", "damage"]);
  });
  it("comes to “Would you take less?” first where a number was asked for or written", () => {
    const at = (asked: Ask[]): Moment => ({ side: "visitor", card: { intent: "for_sale" }, same: true, asked, deaf: true });
    expect(follow("price", "offer", at(["price"]))).toEqual(["less", "binder", "think"]);
    for (const a of ["price", "write"] as const) expect(follow(a, WRITES, at([a]))).toEqual(["less", "take", "think"]);
    // 45, "52", 50, "Yes", "I would like to take it, please": as often as they like, and nobody speaks.
    expect(answersTo("less", true)).toEqual(["agree", "refuse", "writeNumber", "moment"]);
    for (const answer of answersTo("less", true)) expect(follow("less", answer, at(["price", "less", "less", "less"]))).toEqual(["take", "less", "think"]);
    expect([PHRASES.lessMine.en, PHRASES.less.en, PHRASES.another.en, PHRASES.agree.en, PHRASES.refuse.en]).toEqual(["Would you take less?", "Would you take this for it?", "Another number", "Yes", "No"]);
  });
  it("asks for less only where a card can be bought, and only as a visitor", () => {
    const has = (card: Known | null, side: Moment["side"] = "visitor") => questions({ side, card, same: true, asked: [] }).includes("less");
    expect([has({ intent: "for_sale" }), has({ intent: "sale_or_trade" }), has({}), has(null)]).toEqual([true, true, true, true]);
    expect([has({ intent: "for_trade" }), has({ intent: "pc" }), has(null, "vendor")]).toEqual([false, false, false]);
    expect(follow("price", "offer", { side: "visitor", card: { intent: "for_trade" }, same: true, asked: ["price"] })).not.toContain("less");
  });
  it("does not ask what the listing says already", () => {
    const q = (card: Known, same = false) => questions({ side: "visitor", card, same, asked: [] });
    expect(q({ intent: "for_sale", tongue: true, first: true })).not.toEqual(expect.arrayContaining(["sale"]));
    for (const gone of ["sale", "tongue", "first"]) expect(q({ intent: "for_sale", tongue: true, first: true })).not.toContain(gone);
    for (const gone of ["price", "take", "hold"]) expect(q({ intent: "pc" })).not.toContain(gone);
    expect(q({ intent: "for_trade" }).slice(0, 2)).toEqual(["see", "binder"]);
    expect(q({}, true)).not.toContain("speak");
    expect(q({ sports: true })).not.toContain("tongue");
  });
  it("says that a card is held for them, and only what is true: kept, or asked for", () => {
    const q = (card: Known, side: Moment["side"] = "visitor") => questions({ side, card, same: true, asked: [] });
    expect(opening({ hold: "yes" })).toBe("holding"); expect(opening({ hold: "asked" })).toBe("askedHold"); expect([opening({}), opening(null)]).toEqual([null, null]);
    expect(q({ intent: "sale_or_trade", hold: "yes" }).slice(0, 2)).toEqual(["holding", "see"]);
    for (const gone of ["askedHold", "hold", "sale"]) expect(q({ intent: "for_sale", hold: "yes" })).not.toContain(gone);
    for (const none of ["holding", "askedHold"]) { expect(q({ intent: "for_sale" })).not.toContain(none); expect(q({ hold: "yes" }, "vendor")).not.toContain(none); }
    for (const a of ["holding", "askedHold"] as const) expect(answersTo(a, true).map((k) => PHRASES[k].en)).toEqual(["Yes, here it is", "One moment, please", "Sorry, I am not holding it"]);
    expect([PHRASES.holding.en, PHRASES.askedHold.en]).toEqual(["You are holding this for me.", "I asked you to hold this."]);
  });
  it("offers the next eight half hours, none of them now", () => {
    const at = times(new Date("2026-03-14T14:25:00Z")).map((d) => d.toISOString().slice(11, 16));
    expect(at).toEqual(["15:00", "15:30", "16:00", "16:30", "17:00", "17:30", "18:00", "18:30"]);
  });
});

const card = (o: Partial<AcrossCard> = {}): AcrossCard => ({ name: "Charizard ex", category: "Pokemon", set_name: "Shiny Treasure ex", card_number: "115/190", year: 2023, variant: "Japanese Double Rare", condition: "NM", grader: "", grade: "", image_url: "", intent: "sale_or_trade", ...o });

describe("the card between them", () => {
  it("has its facts in the reader's language, and only what the listing says", () => {
    expect(facts(card(), "ja")).toEqual(["状態: NM", "日本語版", "販売・トレード可"]);
    expect(facts(card({ grader: "PSA", grade: "10", variant: "1st Edition", intent: "pc" }), "es")).toEqual(["PSA 10", "Primera edición", "No está a la venta"]);
    expect(facts(card({ variant: "", condition: "" }), "fr")).toEqual(["À vendre ou à échanger"]);
    expect(printed(card())).toBe("2023 Shiny Treasure ex · #115/190");
    expect(knownOf(card())).toEqual({ intent: "sale_or_trade", tongue: true, first: true, sports: false });
    expect(knownOf(card({ year: 1999, variant: "Holo" }))).toMatchObject({ tongue: false, first: false });
    expect(knownOf(card({ category: "Basketball" })).sports).toBe(true);
  });
  it("has the name it goes by in that language, from the table that search has", () => {
    const n = (name: string, lang: Lang = "ja") => nameIn(name, lang, allNames());
    expect([n("Charizard ex"), n("Leafeon VMAX"), n("Mew"), n("Mewtwo"), n("Dark Charizard"), n("Alolan Vulpix"), n("Tapu Koko ex"), n("Mr. Mime")]).toEqual(["リザードン ex", "リーフィア VMAX", "ミュウ", "ミュウツー", "わるいリザードン", "アローラ ロコン", "カプ・コケコ ex", "バリヤード"]);
    expect([n("Charizard", "fr"), n("Charizard", "ko"), n("Charizard", "zh-Hans"), n("Charizard", "zh-Hant")]).toEqual(["Dracaufeu", "리자몽", "喷火龙", "噴火龍"]);
  });
  it("keeps the English name when it is not sure", () => {
    for (const name of ["Pikachu & Zekrom GX", "Clefairy Doll", "Schoolboy", "Nidoran", "LeBron James", "Blaine's Charizard"]) expect(nameIn(name, "ja", allNames()), name).toBeNull();
    expect(nameIn("Charizard", "en", allNames())).toBeNull();
  });
});

describe("to the staff of the show", () => {
  it("says four things in English, and lets staff write first and never answer with the voice alone", () => {
    expect(STAFF_SAYS.map((s) => TO_STAFF[s])).toEqual(["I am looking for my child.", "I lost something.", "Somebody is sick or hurt.", "Somebody is bothering me. Please stay with me."]);
    expect(CHILD).toBe("Name, age, clothes");
    for (const all of [STAFF_ANSWERS, STAFF_TO_WORDS]) { expect(all[0]).toBe(WRITES); expect(all).not.toContain("tellYou"); expect(all.length).toBeLessThanOrEqual(4); }
  });
  it("says “I cannot hear you” in English, and the old sentence where nobody has read the new one", () => {
    expect([PHRASES.deaf.en, PHRASES.deafMine.en]).toEqual(["I cannot hear you. Could you answer on this phone, please?", "I cannot hear you"]);
    expect([PHRASES.deafMine.es, PHRASES.deafMine.fr, PHRASES.deafMine.ja]).toEqual(["No oigo bien", "J’entends mal", "耳が聞こえにくいです"]);
  });
});

describe("what it must never do", () => {
  const source = ["components/across/Screen.tsx", "components/across/Across.tsx", "components/across/names.ts", "lib/across/staff.ts", "lib/across/talk.ts", "lib/across/card.ts"].map((f) => readFileSync(`src/${f}`, "utf8")).join("\n");
  it("sends nothing, and stores only the two languages and the day somebody said that they do not hear", () => {
    expect(source).not.toMatch(/\bfetch\(|sendBeacon|XMLHttpRequest|WebSocket|EventSource|use server|indexedDB|sessionStorage|document\.cookie/);
    expect(source.match(/localStorage\.setItem\([^;]*/g)).toEqual(["localStorage.setItem(KEPT, JSON.stringify(now))"]);
    expect(source).toContain("const now = { me, them, deaf: since, ...next };");
  });
  it("fills in no number, and forgets the last one with the screen", () => {
    expect(source).toContain('const [number, setNumber] = useState(""), [theirs, setTheirs] = useState("");');
    expect(source.match(/setNumber\([^)]*\)/g)).toEqual(['setNumber("")']);
  });
  it("remembers nothing of what was shown to the staff", () => {
    // `keep` is the only one that writes, and nothing on that screen calls it: no language to choose, no switch, no "I cannot hear you" to tap.
    expect(source).toContain('staff ? { me: "en", them: "en", deaf: today() } : keptAtStart()');
    expect(source.match(/<Pick /g)).toHaveLength(3);
    expect(source.match(/\{!staff && (?:!?mineFirst && )?<Pick /g)).toHaveLength(3);
    expect(source).toContain("const globe = !staff && (");
    expect(source).toContain("{deaf && !staff && panel");
  });
  it("has one field, for words, and brings no market value", () => {
    expect(source.match(/<(input|textarea)\b/g)).toEqual(["<textarea"]);
    expect(source).not.toMatch(/type="number"|MarketValue|market_cents|formatPrice/);
    // With the number keys alone nobody can write "small crease on the back". What is written is in the memory of the open page alone.
    // Only "Your number", what the visitor would pay, has them.
    expect(source.match(/inputMode=\{[^}]*\}/g)).toEqual(['inputMode={number ? "decimal" : undefined}']);
    expect(source.match(/<Words id="[^"]*"[^>]*\bnumber\b(?!\})[^>]*/g)).toHaveLength(1);
    expect(source).toMatch(/<Words id="across-number"[^\n]* number large \/>/);
    // Room for two sentences on either side, and a word when it is full.
    expect(source.match(/maxLength=\{[^}]*\}/g)).toEqual(["maxLength={room}"]);
    expect(source).toContain("const room = number ? NUMBER_ROOM : ROOM;");
    expect(Number(/const ROOM = (\d+)/.exec(source)![1])).toBeGreaterThanOrEqual(160);
    expect(source).toContain('{value.length >= room ? full : ""}');
    expect(asks.filter((a) => TALK[a].answers.some(([k]) => WRITTEN.includes(k)))).toEqual(["price", "write", "less"]);
  });
});
