import { describe, expect, it } from "vitest";
import { importCsv, parseCsv, withoutPrices } from "./index";
import { aboutLines, plainList } from "./plain-list";

/** As the import page does it with a pasted text. */
function paste(text: string, loose = true) {
  const list = plainList(text, loose);
  const r = importCsv(withoutPrices(list?.text ?? text).text, list ? "generic" : undefined);
  return { list, ...r, brief: r.cards.map((c) => [c.name, c.set_name, c.card_number, c.condition || `${c.grader} ${c.grade}`.trim(), c.quantity].join("|")) };
}
const JIN = ["umbreon vmax alt evolving skies nm", "gengar vmax alt fusion strike lp", "2x greninja ex sir 214/167", "charizard ex 199/165", "iono sir", "mew vmax alt", "gardevoir ex sir nm", "rayquaza v alt evolving skies"];

describe("a list from somebody's notes", () => {
  it("eight lines are eight cards, whichever of them is the first", () => {
    for (let i = 0; i < JIN.length; i++) {
      const r = paste([...JIN.slice(i), ...JIN.slice(0, i)].join("\n"));
      expect(r.cards, JIN[i]).toHaveLength(8);
      expect(r.list!.skipped).toEqual([]);
      expect(r.brief).toContain("umbreon vmax alt evolving skies|||NM|1");
      expect(r.brief).toContain("greninja ex sir||214/167||2");
      expect([r.warnings, r.question]).toEqual([[], undefined]);
    }
  });
  it("no first line is lost, whatever words are in it", () => {
    for (const first of ["pikachu card, base set", "gold card, nm", "umbreon vmax alt, evolving skies, nm", "Umbreon", "charizard base set psa graded card", "card of the year 2020", "umbreon, foil, trade", "mint condition player edition set", "number 1 pikachu"]) {
      const r = paste([first, "mew vmax alt", "iono sir"].join("\n"));
      expect(r.cards, first).toHaveLength(3);
    }
  });
  it("reads how many there are, and leaves the name clean", () => {
    const text = "2x greninja ex\nx3 mew\nabra x4\nabra 5x lp\nzubat (2)\n3 ditto\n1999 charizard\nmega charizard x\n151 mew\n12X onix, jungle";
    expect(paste(text).brief).toEqual(["greninja ex||||2", "mew||||3", "abra||||4", "abra|||LP|5", "zubat||||2", "ditto||||3", "charizard||||1", "mega charizard x||||1", "151 mew||||1", "onix|jungle|||12"]);
  });
  it("takes bullets, numbers and ticks off", () => {
    expect(paste("- umbreon\n• 2x mew\n☐ iono\n[x] ditto\n* abra").brief.map((b) => b.split("|")[0])).toEqual(["umbreon", "mew", "iono", "ditto", "abra"]);
    expect(paste("1. umbreon\n2. mew\n3) iono").brief.map((b) => b.split("|")[0])).toEqual(["umbreon", "mew", "iono"]);
  });
  it("reads what is between commas", () => {
    expect(paste("Charizard,Base Set,4/102,PSA 9\nMew, Fossil, 8/62, NM\nKen Griffey Jr., 1989 Upper Deck, #1, PSA 10").brief).toEqual(["Charizard|Base Set|4/102|PSA 9|1", "Mew|Fossil|8/62|NM|1", "Ken Griffey Jr.|1989 Upper Deck|1|PSA 10|1"]);
    expect(paste("1986 Fleer, Michael Jordan #57, PSA 5\nmew").cards[0]).toMatchObject({ card_number: "57", grader: "PSA", grade: "5", year: 1986 });
  });
  it("shows every line it does not take, word for word", () => {
    const r = paste("My trade binder\n\numbreon\nPokemon:\n-----\n0x mew\nTotal 12\n215/203");
    expect(r.brief).toEqual(["umbreon||||1"]);
    expect(r.list!.skipped).toEqual(["My trade binder", "Pokemon:", "-----", "0x mew", "Total 12", "215/203"]);
  });
  it("sends no price of theirs", () => {
    const r = paste("umbreon $1,200 obo\nmew nm asking $80\nabra paid 40\nditto 25 bucks");
    expect(r.brief).toEqual(["umbreon||||1", "mew|||NM|1", "abra||||1", "ditto||||1"]);
    expect(r.list!.prices).toBe(4);
    expect(r.list!.text).not.toMatch(/200|80|40|25/);
  });
  it("keeps two slabs with a cert apart", () => {
    expect(paste("luka doncic prizm #280 psa 10 cert 45880177\nluka doncic prizm #280 psa 10 cert 45880178").cards.map((c) => [c.name, c.cert_number, c.quantity])).toEqual([["luka doncic prizm", "45880177", 1], ["luka doncic prizm", "45880178", 1]]);
  });
  it("speaks of lines, and counts them as they were pasted", () => {
    const r = paste("umbreon\n\nmew\numbreon");
    expect(r.warnings.map(aboutLines)).toEqual(["Line 4: umbreon matches an earlier line, quantities were added together"]);
    expect(aboutLines("7 rows match (rows 17, 35, 71 and 4 more)")).toBe("7 rows match (lines 16, 34, 70 and 4 more)");
  });
});

describe("a table stays a table", () => {
  it.each([
    "Name,Set,Card Number,Grade\nCharizard,Base Set,4/102,PSA 9", "Name,Price\nMew,12", "Player,Year\nCurry,2009", "Pokemon,Set,Number,Qty\nMew,Fossil,8/62,2",
    "Mew\tFossil\t8/62\nAbra\tBase\t43/102", "My list\nCard Name,Set\nMew,Fossil", "sep=;\nName;Set\nMew;Fossil", "Pokemon Card Name,Set,Paid\nMew,Fossil,4",
  ])("%j", (text) => expect(plainList(text, true)).toBeNull());
  it("a real CSV does not turn its headings into a card", () => {
    expect(paste("Name,Set,Card Number,Grade\nCharizard,Base Set,4/102,PSA 9").brief).toEqual(["Charizard|Base Set|4/102|PSA 9|1"]);
    expect(paste("Card Name\numbreon vmax alt\n2x mew").brief).toEqual(["umbreon vmax alt||||1", "mew||||2"]);
  });
  it("a file with columns is one without headings too, and says what it took for headings", () => {
    expect(plainList("Charizard,Base Set,4/102\nMew,Fossil,8/62", false)).toBeNull();
    expect(plainList("umbreon vmax alt\n2x mew", false)).not.toBeNull();
    const { rows } = parseCsv("umbreon vmax alt evolving skies nm\nmew\niono");
    expect(rows).toHaveLength(3);
    expect(importCsv("umbreon alt,evolving skies,nm\nmew,fossil,8/62\nabra,base,43/102").warnings).toEqual(["Row 1 was read as the headings, not as a card: “umbreon alt, evolving skies, nm”"]);
  });
});

it("is quick with a text made to keep it busy", () => {
  const start = performance.now();
  for (const line of ["$1 ".repeat(100), "x".repeat(299), "paid ".repeat(59), " ".repeat(290) + "x", "1 ".repeat(149), "(".repeat(299), "cert ".repeat(59)]) plainList(`${line}\n`.repeat(5000), true);
  plainList("[ ] ".repeat(400_000), true);
  expect(performance.now() - start).toBeLessThan(8000);
});
