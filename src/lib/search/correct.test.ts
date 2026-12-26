import { describe, expect, it } from "vitest";
import { normalizeText } from "@/lib/db/text";
import "./all";
import { meantAmong } from "./correct";
import { edits } from "./edits";
import { properLabel } from "./label";
import { lookIn } from "./look";
import { matchesNeedles, searchNeedles, tokenize } from "./match";
import { properWords } from "./meaning";

const card = (name: string, set_name = "", variant = "", category = "") => ({ name, set_name, variant, category });
const textOf = (c: ReturnType<typeof card>) => ` ${normalizeText(Object.values(c).join(" "))} `;
const meant = (q: string, ...cards: ReturnType<typeof card>[]) => meantAmong(q, cards, cards.map(textOf));

describe("a slip of the thumb", () => {
  it("counts a swap of two letters as one", () => {
    expect([edits("leborn", "lebron", 2), edits("charzard", "charizard", 2), edits("mew", "mewtwo", 2)]).toEqual([1, 1, 3]);
  });
  it("is read as what is there, and only when nothing else is as close", () => {
    expect(meant("charzard", card("Charizard"))).toEqual({ q: "charizard", found: true });
    expect(meant("charizard", card("Charizard"))).toBeNull();
    expect(meant("wembxnyama", card("Wembanyama"), card("Wembenyama"))).toBeNull();
  });
  it("leaves numbers, grades and certs alone, also next to a slip", () => {
    const c = card("Charizard 4 102 psa 9");
    expect(meant("charzard psa 8", c)).toEqual({ q: "charizard psa 8", found: false });
    expect(meant("charzard 5/102", c)).toEqual({ q: "charizard 5 102", found: false });
    expect(meant("charzard psa 9", c)?.q).toBe("charizard psa 9");
    expect(meant("12345678", card("12345679"))).toBeNull();
  });
  it("does not say that nobody has it because of a word that is on no card", () => {
    expect(meant("raw charizard", card("Charizard"))).toEqual({ q: "charizard", found: true });
    expect(meant("raw charzard", card("Charizard"))).toEqual({ q: "charizard", found: true });
    expect(meant("psa 9 slabs", card("Charizard psa 9"))).toEqual({ q: "psa 9", found: true });
    expect(meant("raw power", card("Raw Power"))).toBeNull();
    expect(meant("slabs", card("Charizard"))).toBeNull();
  });
  it("does not turn one player into another", () => {
    expect(meant("jordon", card("Michael Jordan"))).toBeNull();
    expect(meant("beth", card("Seth Rollins"))).toBeNull();
    expect(meant("jaylin williams", card("Jalen Williams"))).toBeNull();
    expect(meant("jovic", card("Nikola Jokic"))).toBeNull();
    expect(meant("binder", card("Chief Bender"))).toBeNull();
    expect(meant("jim bradey", card("Tom Brady"))).toBeNull();
    // It sounds the same, and the page says what is shown.
    expect(meant("bradey", card("Tom Brady"))?.q).toBe("brady");
    expect(meant("tom bradey", card("Tom Brady"))?.q).toBe("tom brady");
  });
  it("names the Pokemon even when nobody has it", () => {
    expect(meant("charmelon", card("Pikachu"))).toEqual({ q: "charmeleon", found: false });
    // Nearer to Charmeleon than to what is here.
    expect(meant("charmeleo", card("Charmander"))?.found ?? false).toBe(false);
  });
  it("hears through a whole sentence", () => {
    expect(meant("do you have charzard", card("Charizard"))?.q).toBe("charizard");
  });
  it("survives any typing", () => {
    for (const q of ["", " ", "???", "🎴", "a", "\u0000", "'; DROP", "x".repeat(500), "ー", "ex ex ex", "1 2 3 4 5 6 7 8 9 10 11 12"]) expect(() => meant(q, card("Charizard"))).not.toThrow();
  });
});

describe("a search box on the phone", () => {
  const items = [card("Charizard", "Base Set"), card("Umbreon VMAX", "Evolving Skies")];
  it("shows exact answers, then guesses, and goes back", () => {
    expect(lookIn(items, textOf, "")).toEqual({ found: items, meant: "", nothing: false });
    expect(lookIn(items, textOf, "zard")).toEqual({ found: [items[0]], meant: "", nothing: false });
    expect(lookIn(items, textOf, "charzard")).toEqual({ found: [items[0]], meant: "charizard", nothing: true });
    expect(lookIn(items, textOf, "charzard", false)).toEqual({ found: [], meant: "", nothing: true });
  });
});

describe("what is meant", () => {
  const proper = (q: string) => properWords(tokenize(q)).join(" ");
  it("has one proper name for one thing", () => {
    for (const q of ["zard", "リザードン", "ﾘｻﾞｰﾄﾞﾝ", "Dracaufeu", "glurak", "리자몽", "喷火龙"]) expect([q, proper(q)]).toEqual([q, "charizard"]);
    expect(proper("zard evs 215 psa 10")).toBe("charizard evolving skies 215 psa 10");
    expect(proper("mew 205")).toBe("mew 205");
  });
  it("finds one printing by its nickname", () => {
    const has = (q: string, text: string) => matchesNeedles(` ${text} `, searchNeedles(q));
    expect(has("moonbreon", "umbreon vmax evolving skies 215 203 alternate art")).toBe(true);
    expect(has("moonbreon", "umbreon vmax evolving skies 095 203")).toBe(false);
    expect(has("bubble mew", "mew ex paldean fates 232 091")).toBe(true);
    expect(has("bubble mew", "mew ex scarlet violet 151 151 165")).toBe(false);
  });
  it("never needs more values than the database allows", () => {
    const worst = "eeveelutions ltr moonbreon zard bewd rpa sir 1st edition opc eeveelution";
    expect(searchNeedles(worst)!.flat(3).length).toBeLessThanOrEqual(60);
  });
  it("reads well", () => expect(properLabel("charizard psa 10")).toBe("Charizard PSA 10"));
});
