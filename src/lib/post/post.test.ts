import { describe, expect, it } from "vitest";
import { MOST_CARDS, aboutCase, choose, swapFor, themes, whyChosen, type PostCard } from "./choose";
import { nearest } from "./nearest";
import { boothOnly, caseLine, daysText, entryLine, hallText, postText } from "./words";

let id = 0;
const card = (name: string, over: Partial<PostCard> = {}): PostCard => ({
  id: ++id, name, set_name: "Base Set", card_number: "", year: 1999, variant: "Holo", grader: "", grade: "", category: "Pokemon",
  behind: false, toSee: false, standing: 0.5, wanted: 0, alone: false, aloneByName: false, asked: false, ...over,
});
const many = (n: number, over: Partial<PostCard> = {}) => Array.from({ length: n }, (_, i) => card(`Name${i}`, { standing: i / n, ...over }));

describe("choosing", () => {
  it("prefers what people look for to what is dearest", () => {
    const cards = many(20);
    cards[2] = card("Lugia", { standing: 0.1, wanted: 5 });
    expect(choose(cards)[0].name).toBe("Lugia");
  });
  it("shows what the case is about: mostly its theme, not only that", () => {
    const cards = [...many(14, { set_name: "Fossil" }), ...many(4, { set_name: "Neo", standing: 0.6 }), card("Bolt", { set_name: "Alpha", category: "Magic", alone: true })];
    const picks = choose(cards);
    expect(picks).toHaveLength(MOST_CARDS);
    expect(picks.filter((c) => c.set_name === "Fossil").length).toBeGreaterThanOrEqual(3);
    expect(new Set(picks.map((c) => c.set_name)).size).toBeGreaterThan(1);
  });
  it("takes one card that is only to see at the most, and never as the large one", () => {
    const cards = [...many(10), card("Grail", { toSee: true, standing: 1, wanted: 9 }), card("Grail Two", { toSee: true, standing: 1, wanted: 9 })];
    const picks = choose(cards);
    expect(picks.filter((c) => c.toSee).length).toBeLessThanOrEqual(1);
    expect(picks[0].toSee).toBe(false);
  });
  it("does not fill the picture with one name", () => {
    expect(choose([...Array.from({ length: 6 }, () => card("Charizard", { standing: 1 })), ...many(8)]).filter((c) => c.name === "Charizard").length).toBeLessThanOrEqual(2);
  });
  it("copes with two cards, one and none", () => {
    expect(choose(many(2))).toHaveLength(2);
    expect(choose([card("A")])).toHaveLength(1);
    expect(choose([])).toEqual([]);
  });
  it("swaps for a card not seen before, and starts over when all were", () => {
    const cards = many(9), picks = choose(cards), seen = new Set(picks.map((c) => c.id));
    const first = swapFor(cards, picks, 1, seen)!;
    expect(picks).not.toContain(first);
    expect(swapFor(cards, picks, 1, new Set([...seen, first.id]))).not.toBe(first);
    expect(swapFor(cards, picks, 1, new Set(cards.map((c) => c.id)))).not.toBeNull();
    expect(swapFor(picks, picks, 0, seen)).toBeNull();
  });
  it("says why, with a number only for what people look for", () => {
    expect(whyChosen(card("Lugia", { wanted: 4 }), [])).toBe("4 people look for it at this show");
    expect(whyChosen(card("Lugia", { alone: true }), [])).toMatch(/No other case/);
  });
});

describe("the text", () => {
  const line = (cards: PostCard[], picks = cards.slice(0, 5)) => caseLine(aboutCase(cards), cards, picks);
  it("counts what is in the case", () => {
    const cards = [...many(11), card("Lugia", { set_name: "Neo", behind: true })];
    expect(themes(cards)[0].words).toBe("Base Set holos");
    expect(line(cards, [cards[11], cards[0]])).toBe("Eleven Base Set holos, a Lugia behind the case, and a Name0. Ask.");
  });
  it("names every card of a small case, with the right article", () => {
    expect(line([card("Umbreon"), card("Espeon", { grader: "PSA", grade: "9", behind: true })])).toBe("Two cards so far: an Umbreon and a PSA 9 Espeon behind the case. Ask.");
    expect(line([card("Blaine's Charizard")])).toBe("One card so far: Blaine's Charizard. Come and look.");
  });
  it("has the days, the booth and the link, and no price", () => {
    const text = postText({ line: "One.", booth: "A12", show: "Expo", from: "2027-01-16", to: "2027-01-17", live: false, url: "https://x.example/p/abc" });
    expect(text).toBe("One.\nBooth A12 at Expo, Sat, Jan 16 and Sun, Jan 17.\nWhat’s still there: https://x.example/p/abc");
    expect(postText({ line: "One.", booth: "", show: "Expo", from: "", to: "", live: true, url: "u" })).toContain("\nExpo, on now.");
    expect(daysText("2027-01-15", "2027-01-17").replace(/\u00a0/g, " ")).toBe("Fri, Jan 15 to Sun, Jan 17");
    expect(boothOnly("Booth A12")).toBe("A12");
    expect(hallText({ vendors: 1, cards: 0, show: "Expo", place: "", from: "2027-01-16", to: "2027-01-16", live: false, url: "u" })).toBe("Expo, Sat, Jan 16.\n1 vendor is on ShowSwap so far.\nIs your card coming? u");
  });
  it("announces a show before the first vendor, with all that is known", () => {
    const p = { vendors: 0, cards: 0, show: "Plano Show", venue: "Plano Centre", address: "2000 E Spring Creek Pkwy", place: "Plano, TX", from: "2027-01-17", to: "2027-01-17", live: false, url: "https://x.example/shows/plano" };
    expect(hallText({ ...p, hours: "9 AM to 3 PM", entry: entryLine("$5", "Free under 12") })).toBe(
      "Plano Show, Sun, Jan 17, Plano Centre, 2000 E Spring Creek Pkwy, Plano, TX.\nDoors: 9 AM to 3 PM. Entry: $5, children free under 12.\nSee which cards are coming, as the vendors list them: https://x.example/shows/plano");
    expect(hallText({ ...p, venue: "", address: "" })).toBe("Plano Show, Sun, Jan 17, Plano, TX.\nSee which cards are coming, as the vendors list them: https://x.example/shows/plano");
  });
  it("says how large the show is before anything else, and where to park", () => {
    const p = { tables: 35, vendors: 2, cards: 3, show: "Expo", place: "Novi, MI", hours: "9 AM to 3 PM", parking: "Free behind the hall.", from: "2027-01-16", to: "2027-01-16", live: false, url: "u" };
    expect(hallText(p)).toBe("About 35 tables. 2 are on ShowSwap so far, with 3 cards you can look up.\nExpo, Sat, Jan 16, Novi, MI.\nDoors: 9 AM to 3 PM. Parking: Free behind the hall.\nIs your card coming? u");
    expect(hallText({ ...p, vendors: 0, cards: 0 })).toBe("Expo, Sat, Jan 16, Novi, MI.\nAbout 35 tables. Doors: 9 AM to 3 PM. Parking: Free behind the hall.\nSee which cards are coming, as the vendors list them: u");
    // Nobody has said how large it is: two vendors do not come first, they would say that it is small.
    expect(hallText({ ...p, tables: 0 })).toBe("Expo, Sat, Jan 16, Novi, MI.\nDoors: 9 AM to 3 PM. Parking: Free behind the hall.\n2 vendors are on ShowSwap so far, with 3 cards you can look up.\nIs your card coming? u");
  });
  it("says that a show is called off, and asks nobody to come", () => {
    const text = hallText({ vendors: 33, cards: 4011, show: "Expo", place: "Novi, MI", hours: "9 AM to 3 PM", from: "2027-01-16", to: "2027-01-16", live: false, off: true, url: "u" });
    expect(text).toBe("Called off: Expo, Sat, Jan 16, Novi, MI.\nThe show does not take place, so please do not come. u");
  });
  it("says that sold cards are left out, where some are sold", () => {
    const p = { vendors: 33, cards: 4011, show: "Expo", place: "", from: "2027-01-16", to: "2027-01-16", live: true, url: "u" };
    expect(hallText({ ...p, sold: 1 })).toMatch(/^33 vendors are on ShowSwap, with 4,011 cards still there \(sold ones left out\)\.\nExpo, on now/);
    expect(hallText(p)).toMatch(/^33 vendors are on ShowSwap, with 4,011 cards you can look up\./);
  });
});

describe("the nearest card", () => {
  const like = (name: string, set_name = "Base Set", category = "Pokemon") => ({ ...card(name), set_name, category });
  it("goes from the same card to the same name to the same set", () => {
    const [a, b, c] = [like("Gengar", "Fossil"), like("Dark Gengar", "Neo"), like("Muk", "Fossil")];
    expect(nearest(like("Gengar", "Fossil"), [c, b, a])).toEqual({ card: a, how: "another Gengar" });
    expect(nearest(like("Gengar", "Fossil"), [c, b])).toEqual({ card: b, how: "the closest to it" });
    expect(nearest(like("Gengar", "Fossil"), [c])).toEqual({ card: c, how: "also from Fossil" });
  });
  it("finds nothing rather than something far off, and does not mix up people with one name in common", () => {
    expect(nearest(like("Gengar", "Fossil"), [like("Muk", "Neo")])).toBeNull();
    expect(nearest(like("Michael Jordan", "Fleer", "Basketball"), [like("Michael Porter", "Prizm", "Basketball"), like("Michael Jordan", "Fleer", "Baseball")])).toBeNull();
  });
});
