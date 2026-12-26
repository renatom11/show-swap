import { describe, expect, it } from "vitest";
import { cardWords } from "@/lib/sell/typed";
import { conditionCode, isWorn, sameCondition } from "@/lib/shape";
import { plainList } from "@/lib/importers/plain-list";
import { readWhole } from "./card";
import { conditionsFor, lineHasPrice, readCard, readLine, withName } from "./line";
import { cardsShown, hallLine, isFull, isShopName, lookedForLine, notHereLine } from "./hall";
import { kindCards, knockLine } from "./words";
import { KINDS } from "@/lib/sell/kinds";

const parts = (text: string) => Object.fromEntries(Object.entries(readLine(text)).filter(([, v]) => v));

describe("a line typed behind a table", () => {
  it.each([
    ["charizard base psa 6", { name: "Charizard Base", grader: "PSA", grade: "6" }],
    ["Charizard Base Set 4/102 PSA 9", { name: "Charizard Base Set", card_number: "4/102", grader: "PSA", grade: "9" }],
    ["1986 fleer michael jordan #57 sgc 5.5", { name: "Fleer Michael Jordan", year: 1986, card_number: "57", grader: "SGC", grade: "5.5" }],
    ["charizard p s a six", { name: "Charizard", grader: "PSA", grade: "6" }],
    ["Barry Sanders Score number 257 bgs nine point five", { name: "Barry Sanders Score", card_number: "257", grader: "BGS", grade: "9.5" }],
    ["umbreon vmax tg23/tg30 near mint", { name: "Umbreon VMAX", card_number: "TG23/TG30", condition: "NM" }],
    ["blastoise lp", { name: "Blastoise", condition: "LP" }],
    ["PSA 10 Luka Doncic Prizm 2018-19", { name: "Luka Doncic Prizm", year: 2018, grader: "PSA", grade: "10" }],
    ["lugia psa 6.", { name: "Lugia", grader: "PSA", grade: "6" }],
    ["one piece luffy", { name: "One Piece Luffy" }],
    // Not a grade out of ten.
    ["psa 100 jordan", { name: "PSA 100 Jordan" }],
    ["1999", { name: "1999" }],
    ["psa 6", { grader: "PSA", grade: "6" }],
    ["   ", {}],
  ])("%s", (text, want) => expect(parts(text)).toEqual(want));
  it("knows a price when it sees one, and a card number is none", () => {
    for (const t of ["charizard $400", "jordan 50 dollars", "lugia 90€"]) expect(lineHasPrice(t), t).toBe(true);
    for (const t of ["charizard 4/102", "Topps 100", "prizm 280 psa 10"]) expect(lineHasPrice(t), t).toBe(false);
  });
});

describe("what is said about the hall", () => {
  it("never sounds certain while tables are missing", () => {
    expect(hallLine({ joined: 8, tables: 150 }, "live")).toBe("8 of about 150 tables are on ShowSwap, so it may well be here.");
    expect(hallLine({ joined: 1, tables: 150 }, "live")).toBe("1 of about 150 tables is on ShowSwap, so it may well be here.");
    expect(hallLine({ joined: 0, tables: 150 }, "live")).toBe("None of about 150 tables are on ShowSwap, so it may well be here.");
    expect(hallLine({ joined: 30, tables: 40 }, "live")).toBe("30 of about 40 tables are on ShowSwap, so one of the others may have it.");
    expect(hallLine({ joined: 8, tables: 150 }, "past")).toBe("8 of about 150 tables were on ShowSwap, so it may well have been there.");
    expect(hallLine({ joined: 8, tables: 1200 }, "upcoming")).toBe("8 of about 1,200 tables are on ShowSwap so far, so it may well turn up.");
  });
  it("makes up no number when nobody gave one, or when it cannot be right", () => {
    expect(hallLine({ joined: 8, tables: 0 }, "live")).toBe("8 tables are on ShowSwap. Others may have it, so it is worth asking.");
    expect(hallLine({ joined: 0, tables: 0 }, "live")).not.toMatch(/\d/);
    expect(hallLine({ joined: 33, tables: 24 }, "live")).not.toMatch(/\d/);
    expect(isFull({ joined: 33, tables: 24 })).toBe(true);
    expect(isFull({ joined: 33, tables: 0 })).toBe(false);
  });
  it("says of a case that lists only part that there is more", () => {
    expect([cardsShown(10, 1), cardsShown(1, 1), cardsShown(10, 0), cardsShown(0, 1), cardsShown(1200, undefined)]).toEqual(["10 cards shown, more at the table", "1 card shown, more at the table", "10 cards", "0 cards", "1,200 cards"]);
  });
});

describe("the sentence for a table that is not here", () => {
  const say = (people: number, today = people) => knockLine({ kind: "hockey", people, today }, "live");
  it("has no number for 0 or 2 people, words for 3 and 11, digits for 40", () => {
    const plain = "Visitors look up a card on ShowSwap and walk to the table that has it.";
    expect(knockLine(null, "live")).toBe(plain);
    expect([say(0), say(2)]).toEqual([plain, plain]);
    expect(say(3)).toBe("Three people looked for hockey cards at this show today, and no table on ShowSwap has what they want.");
    expect(say(11)).toMatch(/^Eleven people /);
    expect(say(12)).toMatch(/^Twelve people /);
    expect(say(40)).toMatch(/^40 people /);
  });
  it("says today only of people who asked today", () => {
    expect(say(5, 0)).toBe("Five people looked for hockey cards at this show, and no table on ShowSwap has what they want.");
    expect(say(9, 4)).toMatch(/^Four people .* today,/);
  });
  it("has words for every kind", () => {
    for (const [k] of KINDS) expect(kindCards(k)).toMatch(/cards/);
    expect(kindCards("pokemon")).toBe("Pokémon cards");
  });
  it("says afterwards what was looked for, or nothing", () => {
    expect([lookedForLine(0, 5), lookedForLine(1, 1), lookedForLine(1, 4), lookedForLine(2, 4), lookedForLine(11, 14)]).toEqual([
      "", "People here looked for it today.", "One of these was looked for here today.", "Two of these were looked for here today.", "11 of these were looked for here today.",
    ]);
  });
});

describe("a line as a whole card", () => {
  const card = (text: string) => Object.fromEntries(Object.entries(readCard(text)).filter(([, v]) => v));
  it.each([
    ["1976 Topps Walter Payton rookie raw EX", { name: "Walter Payton", set_name: "Topps", year: 1976, condition: "EX", variant: "Rookie" }],
    ["1957 Topps Johnny Unitas #138 raw VG-EX", { name: "Johnny Unitas", set_name: "Topps", year: 1957, card_number: "138", condition: "VG-EX" }],
    ["1954 Topps Hank Aaron #128 rookie VG", { name: "Hank Aaron", set_name: "Topps", year: 1954, card_number: "128", condition: "VG", variant: "Rookie" }],
    ["1972 Topps Staubach #200 EX-MT", { name: "Staubach", set_name: "Topps", year: 1972, card_number: "200", condition: "EX-MT" }],
    ["1955 Topps Clemente rc sgc 3", { name: "Clemente", set_name: "Topps", year: 1955, variant: "Rookie", grader: "SGC", grade: "3" }],
    ["1948 Leaf Jackie Robinson good", { name: "Jackie Robinson", set_name: "Leaf", year: 1948, condition: "GD" }],
    ["Barry Sanders Score", { name: "Barry Sanders", set_name: "Score" }],
    ["2018 luka doncic silver prizm", { name: "Luka Doncic", set_name: "Prizm", year: 2018, variant: "Silver Prizm" }],
    ["1989 fleer", { name: "Fleer", year: 1989 }],
  ])("%s", (text, want) => expect(card(text)).toEqual(want));
  it("the words on a slab are its grade, and no condition of a raw card", () => {
    for (const text of ["1957 topps unitas PSA VG-EX 4", "1957 topps unitas PSA 4 VG-EX", "1957 topps unitas psa 4"]) expect(card(text), text).toEqual({ name: "Unitas", set_name: "Topps", year: 1957, grader: "PSA", grade: "4" });
    expect(card("1957 topps unitas psa ex 5")).toMatchObject({ grader: "PSA", grade: "5" });
    // Nobody said who graded it: neither is guessed.
    const five = card("1957 topps unitas ex 5");
    expect([five.condition, five.grade]).toEqual([undefined, undefined]);
    expect(card("1957 topps unitas psa vg-ex").condition).toBeUndefined();
  });
  it("a Pokemon ex is a name", () => {
    for (const text of ["charizard ex", "2023 charizard ex", "latias ex 239/191", "raw charizard ex"]) expect(card(text), text).not.toHaveProperty("condition");
    expect(card("latias ex 239/191 NM")).toMatchObject({ name: "Latias ex", condition: "NM" });
    expect(card("good luck charizard")).toEqual({ name: "Good Luck Charizard" });
  });
  it("offers the grades that go with the age of the card", () => {
    expect(conditionsFor("1957 Topps Unitas")).toEqual(expect.arrayContaining(["EX-MT", "EX", "VG-EX", "VG", "GD", "FR", "PR"]));
    for (const text of ["charizard", "2020 Prizm Burrow", "1999 charizard"]) expect(conditionsFor(text), text).toContain("LP");
  });
  it("a tapped name goes where the surname stood", () => {
    expect(withName("1955 Topps Clemente rc sgc 3", "Roberto Clemente")).toBe("1955 Topps Roberto Clemente rc sgc 3");
  });
  it("the selling page looks for the card without its condition", () => {
    for (const shape of ["raw VG-EX", "EX-MT", "PSA VG-EX 4"]) expect(cardWords(`1957 Topps Unitas ${shape}`), shape).toBe(cardWords("1957 Topps Unitas"));
  });
  it("one condition however it is written, and two scales that are not one", () => {
    for (const [a, b] of [["vg/ex", "VG-EX"], ["Near Mint", "NM"], ["Excellent-Mint", "EX-MT"], ["very good", "VG"]]) expect(sameCondition(a, b), a).toBe(true);
    for (const [a, b] of [["EX", "LP"], ["VG", "VG-EX"], ["", "NM"]]) expect(sameCondition(a, b), a).toBe(false);
    expect(["EX-MT", "EX", "VG-EX", "VG+", "GD", "PR", "LP"].every(isWorn)).toBe(true);
    expect(["", "NM", "Mint", "constructor"].some(isWorn)).toBe(false);
    expect(conditionCode("constructor")).toBe("");
  });
});

describe("lines that dealers typed at the table", () => {
  const card = (text: string) => { const { name, set_name, card_number, year, grader, grade, condition, variant, copies, flaw } = readWhole(text); return [year, set_name, name, card_number, variant, `${grader} ${grade}`.trim() || condition, copies && `${copies}x`, flaw].filter(Boolean).join("|"); };
  it.each([
    ["71 topps munson #5 ex+", "1971|Topps|Munson|5|EX"],
    ["Babe Ruth #181 SGC Authentic", "Babe Ruth|181|SGC Authentic"],
    ["1979 OPC Wayne Gretzky #18 raw NM-MT", "1979|OPC|Wayne Gretzky|18|NM"],
    ["1957 Topps Bart Starr PSA 5 MC", "1957|Topps|Bart Starr|PSA 5|MC (miscut)"],
    ["mew ex 151 205/165 nm", "151|Mew ex|205/165|NM"],
    ["greninja ex twilight masquerade 198/167 nm", "Twilight Masquerade|Greninja ex|198/167|NM"],
    ["1955 Topps Clemente rc sgc 3", "1955|Topps|Clemente|Rookie|SGC 3"],
    ["1958 Topps Jim Brown vgex", "1958|Topps|Jim Brown|VG-EX"],
    ["1963 Topps Pete Rose good", "1963|Topps|Pete Rose|GD"],
    ["1969 Topps Alcindor VG/EX", "1969|Topps|Alcindor|VG-EX"],
    ["1975 Topps Yount fair", "1975|Topps|Yount|FR"],
    ["4x 2023 Prizm Paolo Banchero", "2023|Prizm|Paolo Banchero|4x"],
    ["2023 Prizm Paolo Banchero 4x", "2023|Prizm|Paolo Banchero|4x"],
    ["pikachu ex 238/191 nm", "Pikachu ex|238/191|NM"],
    ["18-19 prizm luka doncic psa 10", "2018|Prizm|Luka Doncic|PSA 10"],
  ])("%s", (text, want) => expect(card(text)).toBe(want));
  it("151, a 10 and MC are also other things", () => {
    expect(card("mew 151 nm")).toBe("Mew 151|NM");
    expect(card("mewtwo 151/165")).toBe("Mewtwo|151/165");
    expect(card("luka 10 prizm")).toBe("Prizm|Luka 10");
    expect(card("number 57 topps mantle")).toBe("Topps|Mantle|57");
    expect(card("MC Hammer psa 9")).toBe("MC Hammer|PSA 9");
    expect(card("mega charizard x")).toBe("Mega Charizard X");
    expect(card("Bryce Young PSA authentic auto")).toBe("Bryce Young PSA authentic auto");
  });
});

describe("a sport in the line", () => {
  const card = (text: string) => { const { name, category, set_name } = readWhole(text); return [name, category, set_name].join("|"); };
  it.each([
    ["1970 Topps Bradshaw football raw good", "Bradshaw|Football|Topps"],
    ["football 1970 topps bradshaw", "Bradshaw|Football|Topps"],
    ["1970 topps football bradshaw #120", "Bradshaw|Football|Topps"],
    ["terry bradshaw football card", "Terry Bradshaw|Football|"],
    ["1980 topps magic johnson basketball psa 6", "Magic Johnson|Basketball|Topps"],
    ["2020 prizm soccer messi", "Messi|Soccer|Prizm"],
    ["bradshaw, football, 1970 topps", "Bradshaw|Football|Topps"],
  ])("%s: is the category", (text, want) => expect(card(text)).toBe(want));
  it.each([
    ["1975 Topps Hockey Hall of Fame Bobby Orr", "Hockey Hall of Fame Bobby Orr||Topps"],
    ["1972 Topps Football Champions", "Football Champions||Topps"],
    ["1991 Upper Deck Baseball Heroes Nolan Ryan", "Baseball Heroes Nolan Ryan||Upper Deck"],
    ["Mr. Hockey Gordie Howe", "Mr. Hockey Gordie Howe||"],
    ["Dave's Football Cards", "Dave's Football Cards||"],
    ["Baseball Card Shop", "Baseball Card Shop||"],
    ["Tom Brady signed football", "Tom Brady signed football||"],
    ["1986 fleer basketball", "Fleer Basketball||"],
    ["football", "Football||"],
    ["pikachu soccer", "Pikachu Soccer||"],
  ])("%s: is part of the name", (text, want) => expect(card(text)).toBe(want));
  it("is one in a pasted list too, also between commas", () => {
    expect(plainList("1970 topps bradshaw football gd\nOrr, hockey, #4", true)!.text.split("\n").slice(1)).toEqual(["Bradshaw,Football,Topps,,1970,,GD,,,1", "Orr,Hockey,,4,,,,,,1"]);
  });
});

describe("a vendor who is not here", () => {
  it.each(["Slab City Hobby", "Wax Pack Cards Co", "Gold Label Card Shop", "Hat Trick Breaks", "Old School Hobby II", "Grandpa's Sports Cards & Son", "Third Base Collectibles"])("%s is a shop", (q) => expect(isShopName(q)).toBe(true));
  it.each(["charizard", "Mewtwo cards", "pokemon cards", "card shop", "hobby shop", "vintage sports cards", "2023 Prizm hobby", "where is the card shop", "Slab", ""])("%s is not", (q) => expect(isShopName(q)).toBe(false));
  it("says how much of the hall is here, and whom to ask", () => {
    expect(notHereLine({ joined: 33, tables: 192 }, "live")).toBe("33 of about 192 tables are, so it may well be in the hall. Ask at the entrance.");
    expect(notHereLine({ joined: 1, tables: 300 }, "upcoming")).toBe("1 of about 300 tables is, so it may well come. Ask the organizer.");
    expect(notHereLine({ joined: 5, tables: 0 }, "live")).not.toMatch(/\d/);
  });
});

describe("a number with its set in front (judge 12)", () => {
  it.each([["luffy op05-119", "Luffy", "OP05-119"], ["Yamato P-001 psa 10", "Yamato", "P-001"], ["nami op01016 nm", "Nami", "OP01-016"], ["Zoro ST01-001 x2", "Zoro", "ST01-001"], ["uta eb01-006", "Uta", "EB01-006"], ["Agumon ST1-03", "Agumon", "ST1-03"], ["Dark Magician SDY-EN006", "Dark Magician", "SDY-EN006"], ["Blue-Eyes White Dragon LOB-001", "Blue-Eyes White Dragon", "LOB-001"]])("%s", (text, name, number) => {
    expect(readWhole(text)).toMatchObject({ name, card_number: number });
  });
  it.each(["OP05-119", "Abra-063", "Mew-151", "Nolan Ryan PSA-010", "Kobe topps-138", "Ben 10-023", "R2-D2"])("%s is left as it is", (text) => expect(readWhole(text).card_number).toBe(""));
});
