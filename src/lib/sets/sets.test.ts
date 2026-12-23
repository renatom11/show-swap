import { describe, expect, it } from "vitest";
import { compareSlots, missingText, parseChecklist, shortList } from "./checklist";
import { fitsPrinting, identify, parseNumber, setLabel } from "./identify";

const card = (set_name: string, card_number: string, over: Record<string, unknown> = {}) => ({
  name: "Card", category: "Pokemon", set_name, card_number, year: null, variant: "", grader: "", grade: "", condition: "", cert_number: "", ...over,
});
const key = (...a: Parameters<typeof card>) => { const s = identify(card(...a)); return s && `${s.set_key} ${s.slot}/${s.total}`; };

describe("reading a card number", () => {
  it.each([
    ["4/102", "4", 102], ["004/102", "4", 102], ["#280", "280", null], ["TG12/TG30", "tg12", 30], ["SV045/SV122", "sv45", 122], ["215/203", "215", 203],
    ["No. 7", "7", null], ["4 of 102", "4", 102], ["#4 / 102", "4", 102], ["83T", "83t", null], ["US175", "us175", null], ["BCP-1", "bcp1", null],
    ["CPA-RG", "cpa-rg", null], ["SWSH123", "swsh123", null], ["SV45/68", "sv45", null], ["234/091", "234", 91], ["4/1", "4", null],
  ])("%s", (raw, slot, total) => expect(parseNumber(raw)).toMatchObject({ slot, total }));
  it.each(["", "#", "000", "promo", "12345", "/102"])("%j says nothing", (raw) => expect(parseNumber(raw)).toBeNull());
  it("drops a set code in front only for trading card games", () => {
    expect(parseNumber("OP01-024", true)?.slot).toBe("24");
    expect(parseNumber("LOB-EN001", true)?.slot).toBe("1");
  });
});

describe("which set a card is from", () => {
  it("is one set however Base Set is written", () => {
    for (const name of ["Base Set", "Base", "base set", "1999 Pokemon Base Set", "Base Set (Shadowless)", "Base Set 1st Edition", "Base Unlimited", "Pokémon Base Set"]) {
      expect(key(name, "4/102"), name).toBe("pokemon:base set 4/102");
    }
    expect(key("Base", "4/102", { category: "" })).toBe("pokemon:base set 4/102");
    expect(key("Base Set 2", "4/130")).toBe("pokemon:base set 2 4/130");
    expect(key("Expedition Base Set", "4/165")).toBe("pokemon:expedition 4/165");
  });
  it("knows other spellings, galleries and languages", () => {
    expect(key("SWSH07: Evolving Skies", "215/203")).toBe("pokemon:evolving skies 215/203");
    expect(key("Brilliant Stars", "TG12/TG30")).toBe("pokemon:brilliant stars~tg tg12/30");
    expect(key("Brilliant Stars Trainer Gallery", "TG12")).toBe("pokemon:brilliant stars~tg tg12/null");
    expect(key("Shining Fates: Shiny Vault", "SV045/SV122")).toBe(key("Shining Fates", "SV45/SV122"));
    expect(key("Base Set", "4/102", { variant: "Japanese Holo" })).toMatch(/^pokemon-japanese:/);
  });
  it("keeps sports years and sports apart, and does not take a print run for a count", () => {
    expect(key("Prizm", "280", { category: "Basketball", year: 2018 })).toBe("basketball:2018:prizm 280/null");
    expect(key("2018-19 Panini Prizm Basketball", "#280", { category: "Basketball" })).toBe("basketball:2018:prizm 280/null");
    expect(key("Prizm", "280", { category: "Football", year: 2018 })).toBe("football:2018:prizm 280/null");
    expect(key("Topps Chrome", "12/99", { category: "Baseball", year: 2020 })).toBe("baseball:2020:topps chrome 12/null");
  });
  it("leaves out what fills no pocket", () => {
    expect(key("Base Set", "")).toBeNull();
    expect(key("", "4/102")).toBeNull();
    expect(key("Fossil", "1", { name: "Booster Pack", variant: "Sealed" })).toBeNull();
  });
  it("names a set for people", () => {
    expect(setLabel("pokemon:base set", "Base (Shadowless)", 1999)).toBe("Base Set");
    expect(setLabel("pokemon:brilliant stars~tg", "Brilliant Stars", 2022)).toBe("Brilliant Stars Trainer Gallery");
    expect(setLabel("basketball:2018:prizm", "Prizm", 2018)).toBe("2018 Prizm");
  });
  it("tells printings apart", () => {
    expect(fitsPrinting("Holo 1st Edition", "first")).toBe(true);
    expect(fitsPrinting("Holo 1st Edition", "unlimited")).toBe(false);
    expect(fitsPrinting("Reverse Holo", "reverse")).toBe(true);
    expect(fitsPrinting("Holo", "reverse")).toBe(false);
  });
});

describe("typed checklists", () => {
  const n = (t: string) => { const r = parseChecklist(t); return r.slots ? shortList(r.slots) : r.error; };
  it.each([
    ["1-132, not 45", "1-44, 46-132"], ["1–10", "1-10"], ["1 to 10 and 12", "1-10, 12"], ["132", "1-132"], ["7", "7"], ["US1-US5", "US1-US5"], ["RC1-5, 1-3", "1-3, RC1-RC5"],
    ["1-10 except 2, 4\n12", "1, 3, 5-10, 12"], ["1-5; not 2 plus 9", "1, 3-5, 9"], ["#1\n#2\n4/102", "1, 2, 4"], ["001-003", "1-3"], ["all 20 cards", "1-20"], ["83T, 84T", "83T, 84T"], ["No. 12, no. 14", "12, 14"],
  ])("%j", (typed, out) => expect(n(typed)).toBe(out));
  it("says what it could not read", () => {
    expect(n("hello")).toMatch(/Could not read “hello”/);
    expect(n("10-1")).toMatch(/not a range/);
    expect(n("1-9999")).toMatch(/more than/);
    expect(n("")).toMatch(/Say which numbers/);
    expect(n("not 4")).toMatch(/Say which numbers/);
  });
  it("sorts and writes a list to paste", () => {
    expect(["tg2", "10", "9", "tg1", "9a"].sort(compareSlots)).toEqual(["9", "9a", "10", "tg1", "tg2"]);
    expect(missingText({ name: "Base Set", have: 99, size: 102, missing: [{ slot: "1", name: "Alakazam" }, { slot: "2", name: "Blastoise" }, { slot: "58", name: "" }] }))
      .toBe("Base Set: 99 of 102, missing 3\n1, 2, 58\n\n1 Alakazam\n2 Blastoise\n58");
  });
});
