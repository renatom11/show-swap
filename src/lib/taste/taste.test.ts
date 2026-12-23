// The learner against people whose taste is known, in a made-up hall. No database.
import { describe, expect, it } from "vitest";
import {
  FEWEST_CARDS, Learner, LONGEST, SHORTEST, dealDeck, indexCards, portrait, reasonFor, roundLength, sameDesign, traitsOf, wantIdeas, whoOf,
  type Answer, type Facet, type TasteCard,
} from "./index";

/** Repeatable "random" numbers (mulberry32). */
function dice(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
let id = 0;
const card = (over: Partial<TasteCard>): TasteCard => ({
  id: ++id, name: "Pikachu", category: "Pokemon", set_name: "Base Set", card_number: String(id), year: 1999, variant: "", grader: "", grade: "", cents: 20_00, ...over,
});

/** A hall of cards from several games and sports, as mixed as a real one. */
function hall(size: number, seed = 1): TasteCard[] {
  const roll = dice(seed);
  const pick = <T,>(list: readonly T[]): T => list[Math.floor(roll() * list.length)];
  const shelves: { category: string; names: string[]; sets: [string, number][]; variants: string[] }[] = [
    { category: "Pokemon", names: ["Charizard", "Blastoise", "Gengar", "Lugia", "Umbreon", "Mewtwo", "Dark Charizard", "Snorlax"], sets: [["Base Set", 1999], ["Jungle", 1999], ["Fossil", 1999], ["Neo Genesis", 2000]], variants: ["Holo", "Holo 1st Edition", "Unlimited"] },
    { category: "Pokemon", names: ["Charizard ex", "Umbreon VMAX", "Gengar VMAX", "Lugia V", "Pikachu ex", "Rayquaza VMAX", "Mew ex"], sets: [["Evolving Skies", 2021], ["151", 2023], ["Obsidian Flames", 2023], ["Silver Tempest", 2022]], variants: ["Alternate Art", "Special Illustration Rare", ""] },
    { category: "Basketball", names: ["Cade Cunningham", "Luka Doncic", "Victor Wembanyama", "Jalen Duren", "Ja Morant", "LeBron James"], sets: [["Prizm", 2021], ["Donruss Optic", 2018], ["Select", 2022]], variants: ["Silver", "Rookie", "Base"] },
    { category: "Basketball", names: ["Michael Jordan", "Larry Bird", "Isiah Thomas", "Magic Johnson"], sets: [["Fleer", 1986], ["Hoops", 1990]], variants: ["Rookie", ""] },
    { category: "Football", names: ["Barry Sanders", "Aidan Hutchinson", "Josh Allen", "Joe Burrow", "Patrick Mahomes II"], sets: [["Prizm", 2020], ["Score", 1989], ["Topps Chrome", 2005]], variants: ["Silver", "Rookie", "Auto"] },
    { category: "Baseball", names: ["Ken Griffey Jr.", "Derek Jeter", "Shohei Ohtani", "Tarik Skubal", "Mike Trout"], sets: [["Upper Deck", 1989], ["Topps Chrome", 2018], ["Bowman Chrome", 2011]], variants: ["Rookie", "Refractor", ""] },
  ];
  return Array.from({ length: size }, (_, i) => {
    const s = pick(shelves), [set_name, year] = pick(s.sets), graded = roll() < 0.5;
    return {
      id: 1000 + i, name: pick(s.names), category: s.category, set_name, year, card_number: String(1 + Math.floor(roll() * 200)), variant: pick(s.variants),
      grader: graded ? "PSA" : "", grade: graded ? pick(["8", "9", "10"]) : "", cents: pick([null, 8_00, 25_00, 90_00, 240_00, 700_00, 2500_00]),
    };
  });
}

const has = (c: TasteCard, ...keys: string[]) => keys.every((k) => (["cat", "era", "set", "who", "town", "look", "form", "band"] as Facet[]).some((f) => traitsOf(c)[f].some((t) => t.key === k)));
type Taste = (c: TasteCard) => boolean;
const PEOPLE: [who: string, likes: Taste][] = [
  ["Charizard", (c) => has(c, "who:charizard")],
  ["Umbreon", (c) => has(c, "who:umbreon")],
  ["vintage holos", (c) => has(c, "era:pokemon:old", "look:pokemon:holo")],
  ["modern Pokemon", (c) => has(c, "era:pokemon:new")],
  ["Detroit", (c) => has(c, "town:Detroit")],
  ["baseball", (c) => has(c, "cat:baseball")],
  ["graded basketball", (c) => has(c, "cat:basketball", "form:graded")],
  ["rookie cards", (c) => has(c, "look:sports:rookie")],
  ["Evolving Skies", (c) => has(c, "set:pokemon:evolving skies")],
  ["vintage holos and Detroit", (c) => has(c, "era:pokemon:old", "look:pokemon:holo") || has(c, "town:Detroit")],
  ["Charizard and football", (c) => has(c, "who:charizard") || has(c, "cat:football")],
  ["Umbreon and baseball", (c) => has(c, "who:umbreon") || has(c, "cat:baseball")],
];

function play(deck: readonly TasteCard[], likes: Taste, cards = LONGEST, choose?: (l: Learner) => TasteCard | null): Learner {
  const l = new Learner(deck);
  while (l.answers.length < cards) {
    const c = choose ? choose(l) : l.next(deck);
    if (!c) break;
    l.answer(c, likes(c));
  }
  return l;
}
/** How well the cards they were not shown are put in order: 1 when every card they like comes before every other. */
function order(l: Learner, cards: readonly TasteCard[], likes: Taste): number {
  const asked = new Set(l.answers.map((a) => a.card.id));
  const ranked = cards.filter((c) => !asked.has(c.id)).map((c) => ({ p: l.score(c), like: likes(c), id: c.id })).sort((a, b) => b.p - a.p || a.id - b.id);
  let hits = 0, sum = 0;
  ranked.forEach((r, i) => { if (r.like) sum += ++hits / (i + 1); });
  return hits ? sum / hits : 1;
}
const mean = (n: readonly number[]) => n.reduce((a, b) => a + b, 0) / n.length;
/** The same learner, shown cards in no particular order. */
function shuffled(deck: readonly TasteCard[], likes: Taste, seed: number, n = LONGEST): Learner {
  const roll = dice(seed);
  const pile = deck.map((c) => ({ c, r: roll() })).sort((a, b) => a.r - b.r).map((x) => x.c);
  return play(deck, likes, n, (l) => pile[l.answers.length] ?? null);
}

describe("reading a card", () => {
  it("knows a character or player by every name they go by", () => {
    for (const n of ["Charizard", "Dark Charizard", "Blaine's Charizard", "Charizard ex", "Charizard VSTAR", "Shining Charizard", "Charizard-GX", "Charizard ex (Alternate Art)"]) expect(whoOf(n, false)?.key, n).toBe("charizard");
    expect(whoOf("Ken Griffey Jr.", true)?.key).toBe("ken griffey");
    expect(whoOf("Patrick Mahomes II", true)?.key).toBe("patrick mahomes");
    expect(whoOf("Amon-Ra St. Brown", true)?.key).toBe("amon ra st brown");
  });
  it("finds the town of a player, and guesses none", () => {
    expect(traitsOf(card({ name: "C.J. Stroud", category: "Football" })).town.map((t) => t.label)).toEqual(["Houston"]);
    expect(traitsOf(card({ name: "Some Rookie", category: "Football" })).town).toEqual([]);
    expect(traitsOf(card({ name: "Larry Bird", category: "Pokemon" })).town).toEqual([]);
  });
  it("tells eras by the hobby: 2002 is vintage for Pokemon and not for basketball", () => {
    expect(traitsOf(card({ year: 2002 })).era[0].label).toBe("vintage");
    expect(traitsOf(card({ year: 2002, category: "Basketball", name: "Yao Ming" })).era[0].label).toBe("2000s");
    expect(traitsOf(card({ year: null })).era).toEqual([]);
  });
  it("survives a card with next to nothing on it", () => {
    const bare = card({ name: "?", category: "", set_name: "", card_number: "", year: null, cents: null });
    expect(() => { const l = new Learner([bare, card({})]); l.answer(bare, true); l.score(bare); portrait(l.answers); }).not.toThrow();
  });
});

describe("choosing the next card", () => {
  const cards = hall(400), deck = dealDeck(cards);

  it("gives the same card for the same answers", () => {
    const run = () => play(deck, PEOPLE[9][1]).answers.map((a) => a.card.id);
    expect(run()).toEqual(run());
  });
  it("never asks about the same card twice, whatever its grade, nor about boxes", () => {
    const twins = [...cards.map((c, i) => ({ ...c, id: 5000 + i, grader: "BGS", grade: "9.5" })), ...cards, card({ name: "Booster Box", variant: "Sealed" })];
    for (const [, likes] of PEOPLE) {
      const asked = play(twins, likes).answers.map((a) => sameDesign(a.card));
      expect(new Set(asked).size).toBe(asked.length);
      expect(asked.some((d) => d.includes("booster"))).toBe(false);
    }
  });
  it("looks round the whole room while the answer is no", () => {
    const first = play(deck, () => false, 6).answers.map((a) => traitsOf(a.card));
    expect(new Set(first.map((t) => t.cat[0].key)).size).toBeGreaterThanOrEqual(4);
    expect(new Set(first.map((t) => t.era[0].key)).size).toBeGreaterThanOrEqual(4);
    expect(new Set(first.map((t) => t.form[0].key)).size).toBe(2);
    expect(new Set(first.map((t) => t.who[0].key)).size).toBe(6);
  });
  it("after a yes, asks which part of the card it was", () => {
    const l = play(deck, PEOPLE[0][1], 1);
    const zard = deck.find((c) => has(c, "who:charizard", "era:pokemon:old") && !l.answers.some((a) => a.card.id === c.id))!;
    l.answer(zard, true);
    const next: TasteCard[] = [];
    for (let i = 0; i < 4; i++) { const c = l.next(deck)!; next.push(c); l.answer(c, has(c, "who:charizard")); }
    // It shares something with the Charizard, and is not the same in everything.
    expect(has(next[0], "cat:pokemon")).toBe(true);
    expect(next.some((c) => has(c, "who:charizard") && !has(c, "era:pokemon:old")) || next.some((c) => !has(c, "who:charizard") && has(c, "era:pokemon:old"))).toBe(true);
  });
  it("stops early only when there is nothing much left to learn", () => {
    const l = new Learner(deck);
    while (l.answers.length < SHORTEST) { const c = l.next(deck)!; l.answer(c, has(c, "who:charizard")); }
    const c = l.next(deck, true);
    if (c) expect(l.gain(c)).toBeGreaterThanOrEqual(0.2);
  });
});

describe("people with a known taste", () => {
  const halls = [1, 2, 3, 4].map((s) => hall(400, s)).map((cards) => ({ cards, deck: dealDeck(cards) }));

  // One name or one set in a hall with dozens of them: fifteen cards cannot show every one.
  const NARROW = new Set(["Charizard", "Umbreon", "Evolving Skies"]);

  it.each(PEOPLE.filter(([who]) => !NARROW.has(who)))("finds out within a round: %s", (_who, likes) => {
    for (const { cards, deck } of halls) expect(order(play(deck, likes), cards, likes)).toBeGreaterThan(0.8);
  });
  it.each(PEOPLE.filter(([who]) => NARROW.has(who)))("needs to have shown them one of theirs, and then finds out: %s", (_who, likes) => {
    for (const { cards, deck } of halls) {
      const l = new Learner(deck);
      l.answer(deck.find(likes)!, true);
      while (l.answers.length < LONGEST) { const c = l.next(deck)!; l.answer(c, likes(c)); }
      expect(order(l, cards, likes)).toBeGreaterThan(0.8);
    }
  });

  it.each([8, LONGEST])("does so clearly better than cards in random order, with %i cards", (n) => {
    const chosen: number[] = [], random: number[] = [];
    for (const { cards, deck } of halls) {
      for (const [, likes] of PEOPLE) {
        chosen.push(order(play(deck, likes, n), cards, likes));
        for (let s = 1; s <= 4; s++) random.push(order(shuffled(deck, likes, s, n), cards, likes));
      }
    }
    const found = (list: number[]) => list.filter((x) => x > 0.8).length / list.length;
    expect(mean(chosen) - mean(random)).toBeGreaterThan(0.08);
    // Those it did not find out about are at most half as many.
    expect(1 - found(chosen)).toBeLessThan((1 - found(random)) * (n === LONGEST ? 0.5 : 0.75));
    if (n === LONGEST) expect(found(chosen)).toBeGreaterThan(0.85);
  }, 30_000);

  it("forgives a slip of the thumb now and then", () => {
    const chosen: number[] = [], random: number[] = [];
    halls.forEach(({ cards, deck }, h) => PEOPLE.forEach(([, likes], p) => {
      for (let s = 0; s < 2; s++) {
        const shaky = () => { const roll = dice(h * 100 + p * 10 + s); return (c: TasteCard) => (roll() < 0.07 ? !likes(c) : likes(c)); };
        chosen.push(order(play(deck, shaky()), cards, likes));
        random.push(order(shuffled(deck, shaky(), s + 1), cards, likes));
      }
    }));
    expect(mean(chosen)).toBeGreaterThan(0.75);
    expect(mean(chosen) - mean(random)).toBeGreaterThan(0.08);
  }, 30_000);
});

describe("dealing the deck", () => {
  it("keeps the few hockey cards of a hall full of Pokemon", () => {
    const many = [...Array.from({ length: 900 }, (_, i) => card({ name: `Mon ${i}` })), card({ name: "Connor McDavid", category: "Hockey", year: 2015 })];
    const deck = dealDeck(many);
    expect(deck.length).toBe(140);
    expect(deck.some((c) => c.category === "Hockey")).toBe(true);
  });
  it("has one of each design, the one with a photo", () => {
    const a = { ...card({ card_number: "4/102" }), image_url: "" }, b = { ...a, id: 9001, grader: "PSA", image_url: "https://example.com/a.jpg" };
    expect(dealDeck([a, b]).map((c) => c.id)).toEqual([9001]);
  });
  it("shortens the round at a show with few cards", () => {
    expect(roundLength(200)).toEqual({ least: SHORTEST, most: LONGEST });
    expect(roundLength(10)).toEqual({ least: 6, most: 6 });
    expect(roundLength(FEWEST_CARDS)).toEqual({ least: 3, most: 3 });
    expect(roundLength(FEWEST_CARDS - 1).most).toBe(0);
  });
  it("works out a round on a big hall quickly", () => {
    const cards = hall(5000, 9);
    const at = performance.now();
    const l = play(dealDeck(cards), PEOPLE[9][1]);
    const whole = new Learner(cards, l.answers);
    for (const c of cards) whole.score(c);
    expect(performance.now() - at).toBeLessThan(3000);
    expect(order(whole, cards, PEOPLE[9][1])).toBeGreaterThan(0.9);
  });
});

describe("saying it", () => {
  const holo = (over: Partial<TasteCard> = {}) => card({ variant: "Holo Unlimited", ...over });
  const said = (yes: TasteCard[], no: TasteCard[]): Answer[] => [...yes.map((c) => ({ card: c, liked: true })), ...no.map((c) => ({ card: c, liked: false }))];
  const luka = card({ name: "Luka Doncic", category: "Basketball", set_name: "Prizm", year: 2018, variant: "Silver" });
  const modern = card({ name: "Charizard ex", set_name: "Obsidian Flames", year: 2023, variant: "Special Illustration Rare" });

  it("a vintage holo person with a soft spot for Detroit sports", () => {
    const p = portrait(said(
      [holo({ name: "Charizard" }), holo({ name: "Gengar", set_name: "Fossil" }), holo({ name: "Lugia", set_name: "Neo Genesis", year: 2000 }),
        card({ name: "Cade Cunningham", category: "Basketball", set_name: "Prizm", year: 2021 }), card({ name: "Barry Sanders", category: "Football", set_name: "Score", year: 1989 })],
      [luka, modern, card({ name: "Josh Allen", category: "Football", set_name: "Prizm", year: 2018 }), card({ name: "Weedle", variant: "Unlimited" }), card({ name: "Mew ex", set_name: "151", year: 2023 })],
    ));
    expect(p.title).toBe("You’re a vintage holo person with a soft spot for Detroit sports");
    expect(p.because[0]).toBe("You said yes to all three vintage holos we showed you.");
    expect(p.because).toContain("Yes to the 1999 Base Set Charizard, no to the 2023 Obsidian Flames Charizard ex: it’s the era, not the name.");
  });
  it("names the one sport when it was only one", () => {
    const hoops = (name: string, year: number) => card({ name, category: "Basketball", set_name: "Prizm", year });
    const p = portrait(said([hoops("Cade Cunningham", 2021), hoops("Jalen Duren", 2022), hoops("Isiah Thomas", 1986)], [luka, modern, hoops("Larry Bird", 1986)]));
    expect(p.title).toBe("You’re a Detroit basketball person");
  });
  it("claims nothing from one yes, and says which card it was", () => {
    const p = portrait(said([luka], [modern, holo(), holo({ name: "Gengar" })]));
    expect(p).toMatchObject({ kind: "some", likings: [], yes: 1 });
    expect(p.because[0]).toContain("2018 Prizm Luka Doncic");
  });
  it("is straight about no yes at all, and about yes to everything", () => {
    expect(portrait(said([], [luka, modern])).kind).toBe("none");
    expect(portrait(said([luka, modern, holo(), holo({ name: "Gengar" }), card({ category: "Baseball", name: "Al Kaline" }), card({ category: "Hockey", name: "Bobby Orr" })], [])).kind).toBe("all");
    expect(portrait([]).because).toEqual([]);
  });
  it("counts right in every sentence: nobody is told of a yes they did not give", () => {
    const deck = dealDeck(hall(300, 5));
    for (const [, likes] of PEOPLE) {
      const { answers } = play(deck, likes);
      for (const l of portrait(answers).likings) {
        const on = answers.filter((a) => l.interest.traits.every((t) => has(a.card, t.key)));
        expect([l.shown, l.yes]).toEqual([on.length, on.filter((a) => a.liked).length]);
        expect(l.yes).toBeGreaterThanOrEqual(2);
      }
    }
  });
  it("can say why a card was asked", () => {
    const zard = holo({ name: "Charizard" });
    expect(reasonFor([], zard)).toMatch(/first card/);
    expect(reasonFor(said([zard], []), modern)).toBe("Same name as the 1999 Base Set Charizard, different era, to see which one it was.");
    expect(reasonFor(said([zard], []), luka)).toMatch(/Something else/);
  });
});

describe("wants to offer", () => {
  const cards = [card({ name: "Charizard", variant: "Holo" }), card({ name: "Charizard ex", set_name: "151", year: 2023 }), card({ name: "Dark Charizard", set_name: "Team Rocket", year: 2000 }), card({ name: "Weedle" }), card({ name: "Gengar", set_name: "Fossil" })];
  const answers = cards.map((c) => ({ card: c, liked: has(c, "who:charizard") }));
  it("offers the name when it is about the name", () => {
    const ideas = wantIdeas(new Learner(cards, answers), portrait(answers).likings, () => 3);
    expect(ideas[0]).toMatchObject({ query: "charizard", form: "any", matches: 3 });
    expect(new Set(ideas.map((i) => i.query)).size).toBe(ideas.length);
  });
  it("offers nothing that finds nothing, and at most three", () => {
    expect(wantIdeas(new Learner(cards, answers), portrait(answers).likings, () => 0)).toEqual([]);
    const all = cards.map((c) => ({ card: c, liked: true }));
    expect(wantIdeas(new Learner(cards, all), [], () => 1).length).toBeLessThanOrEqual(3);
  });
});

it("thinks the same with an index that many people share, whatever they answered elsewhere", () => {
  const cards = hall(900, 5), index = indexCards(cards);
  const elsewhere = hall(200, 9).map((c, i) => ({ ...c, id: 90_000 + i }));
  const roll = dice(3);
  for (let person = 0; person < 6; person++) {
    const answers: Answer[] = Array.from({ length: 14 }, (_, i) => {
      const from = person % 2 && i % 2 ? elsewhere : cards;
      return { card: from[Math.floor(roll() * from.length)], liked: roll() < 0.5 };
    });
    const alone = new Learner(cards, answers), shared = new Learner(index, answers);
    expect(shared.interests.map((i) => i.key)).toEqual(alone.interests.map((i) => i.key));
    for (const c of cards) expect(shared.score(c)).toBeCloseTo(alone.score(c), 10);
  }
});
