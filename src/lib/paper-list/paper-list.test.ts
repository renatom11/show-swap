import { describe, expect, it } from "vitest";
import { boothIn, comparePaper, finds, inviteTo, isThatYou, readPaper, shopOn, shortBooth, writePaper, type OnSite } from ".";

const read = (s: string) => readPaper(s).map((l) => [l.booth, l.name]);
const on = (id: number, name: string, booth: string, cards = 0): OnSite => ({ id, name, booth, cards });
const met = (text: string, vendors: OnSite[]) => comparePaper(readPaper(text), vendors).lines.map((l) => [l.on?.id ?? 0, l.by]);

describe("reading a pasted list", () => {
  it.each([
    ["17 Dot’s Cards", "17", "Dot’s Cards"], ["17, Dot's Cards", "17", "Dot's Cards"], ["17\tDot's Cards\tDot Kowalski", "17", "Dot's Cards, Dot Kowalski"], ["Table 17: Dot", "17", "Dot"],
    ["#a12 - Dot", "A12", "Dot"], ["17. Dot", "17", "Dot"], ["12-13 Big Slabs", "12-13", "Big Slabs"], ["12 & 13 Big Slabs", "12&13", "Big Slabs"], ["Dot's Cards,17", "17", "Dot's Cards"], ["Dot's Cards table 17", "17", "Dot's Cards"],
    ["Dot's Cards", "", "Dot's Cards"], ["2nd Street Cards", "", "2nd Street Cards"], ["17", "17", ""], ['"17","Dot\'s Cards"', "17", "Dot's Cards"], ["17 Vintage 1952", "17", "Vintage 1952"],
  ])("%s", (line, booth, name) => {
    expect(read(line)).toEqual([[booth, name]]);
    expect(readPaper(writePaper(readPaper(line)))).toEqual(readPaper(line));
  });
  it("leaves out empty lines and a heading", () => expect(read("Booth\tName\r\n\r\n1\tA\r\n2\tB\n")).toEqual([["1", "A"], ["2", "B"]]));
  it("does not keep a phone number or an email that came along", () => {
    expect(read("17, Dot, (248) 555-0123, dot@example.com\n18 Bob 248-555-0123\n19\tJoe <joe@x.org>\tpaid\n248-555-0123 Ann\nEve, 248-555-0123")).toEqual([["17", "Dot"], ["18", "Bob"], ["19", "Joe, paid"], ["", "Ann"], ["", "Eve"]]);
  });
});

describe("next to who has signed up", () => {
  it("goes by the name, also with a wrong number, and does not take that vendor for the one who is on the list there", () => {
    const { lines } = comparePaper(readPaper("17 Dot\n47 Bob's Slabs"), [on(1, "Dot Kowalski", "47")]);
    expect(lines).toMatchObject([{ on: { id: 1 }, by: "name", sameBooth: false }, { on: null, by: "" }]);
  });
  it("reads the same name written another way, the shop or the person", () =>
    expect(met("1 dots cards\n2 Ryan's Rookies, Jack Ryan\n3 Motor City", [on(1, "Dot’s Cards", ""), on(2, "Jack Ryan", "2"), on(3, "Motor City Sports Cards", "9")])).toEqual([[1, "name"], [2, "name"], [3, "name"]]));
  it("goes by the booth alone only on a line without a name. Whoever has another line's number is on no line, and it says whose number that is", () => {
    expect(met("5", [on(1, "Jack", "5")])).toEqual([[1, "booth"]]);
    const { lines, extra } = comparePaper(readPaper("5 Ryan's Rookies"), [on(1, "Jack", "5")]);
    expect([lines[0].on, extra[0]]).toMatchObject([null, { id: 1, at: { booth: "5", name: "Ryan's Rookies" } }]);
  });
  it("does not guess: not from a word everybody has, nor between two that fit", () => {
    expect(met("1 Cards\n2 The Card Shop", [on(1, "Dot’s Cards", "8")])).toEqual([[0, ""], [0, ""]]);
    expect(met("1 Dot", [on(1, "Dot Kowalski", "8"), on(2, "Dot Miller", "9")])).toEqual([[0, ""]]);
    expect(met("9 Dot", [on(1, "Dot Kowalski", "8"), on(2, "Dot Miller", "9")])).toEqual([[2, "name"]]);
  });
  it("takes one vendor for one line of two with the same name, and names who is on no line", () => {
    const r = comparePaper(readPaper("12 Slabs\n13 Slabs"), [on(1, "Slabs", "12"), on(2, "Zed", "30")]);
    expect(r.lines.map((l) => l.on?.id)).toEqual([1, undefined]);
    expect(r.extra.map((v) => v.name)).toEqual(["Zed"]);
  });
  it("asks which, when the number is of neither line, and takes the organizer's word for it", () => {
    const two = readPaper("C14 Card Guys, Sue Miller\nO5, O6, O7 Card Guys, Tom Novak"), asks = comparePaper(two, [on(1, "Card Guys", "X9")]);
    expect([asks.lines.map((l) => l.on), asks.extra[0].like.map((l) => l.booth), asks.extra[0].at]).toEqual([[null, null], ["C14", "O5, O6, O7"], null]);
    two[1].is = 1;
    expect(comparePaper(two, [on(1, "Card Guys", "X9")])).toMatchObject({ lines: [{ on: null }, { on: { id: 1 }, by: "said" }], extra: [] });
    // The second one came with another town in its name, and stands on its line by the booth.
    expect(comparePaper(readPaper("C14 Card Guys, Sue Miller\nO5, O6, O7 Card Guys, Tom Novak"), [on(1, "Card Guys Toledo", "O5-O7"), on(2, "Card Guys", "C14")]).lines.map((l) => l.on?.id)).toEqual([2, 1]);
  });
  it("gives the five lines and three sign-ups of the organizer: 2 joined, 1 not on the list, 3 not joined", () => {
    const list = "A4, A5\tBig Al's Sports Cards\tLinda Reed\t(313) 555-0003\tHalf paid\nC14\tCard Guys\tSue Miller\t(313) 555-0041\tPaid\nD4\tLinda Garcia Cards\tLinda Garcia\t\tPaid\nE4\tHat Trick Cards\tJoan Nguyen\t\tNot paid\nO5–O7\tCard Guys\tTom Novak\t\tPaid";
    const { lines, extra } = comparePaper(readPaper(list), [on(1, "Big Al's Sports Cards", "A4"), on(2, "Card Guys", "C14"), on(3, "Total Stranger", "D4")]);
    expect([lines.filter((l) => l.on).map((l) => l.booth), extra.map((v) => [v.name, v.at?.name.split(",")[0]]), lines.filter((l) => !l.on).map((l) => l.booth)]).toEqual([["A4, A5", "C14"], [["Total Stranger", "Linda Garcia Cards"]], ["D4", "E4", "O5-O7"]]);
  });
  it("compares 500 lines with 300 vendors in a moment", () => {
    const lines = Array.from({ length: 500 }, (_, i) => ({ booth: `${"ABCDEFGHIJKLMNOPQRST"[i % 20]}${Math.floor(i / 20) + 1}`, name: `Shop ${i} Hobby, Person ${i}` }));
    const { extra } = comparePaper(lines, lines.slice(0, 300).map((l, i) => on(i + 1, `Shop ${i} Hobby`, l.booth)));
    expect(extra).toEqual([]);
  });
});

describe("several booths on one line", () => {
  it.each([
    ["A4, A5 – Big Al's", "A4, A5", "Big Al's"], ["A4, A5 Big Al's", "A4, A5", "Big Al's"], ["A9,A10,A11\tGold Label", "A9, A10, A11", "Gold Label"], ["A4 & A5 Big Al's", "A4&A5", "Big Al's"], ["A4 and A5 Big Al's", "A4&A5", "Big Al's"],
    ["O5–O7 Card Guys", "O5-O7", "Card Guys"], ["O5 – O7: Card Guys", "O5-O7", "Card Guys"], ["K14, K15, L1, Kings", "K14, K15, L1", "Kings"], ["12, 13, Big Slabs", "12, 13", "Big Slabs"], ['"N15, O1",Hat Trick,Ann,Paid', "N15, O1", "Hat Trick, Ann, Paid"],
    ["Big Al's, A4, A5", "A4, A5", "Big Al's"], ["Big Al's – booths A4 & A5", "A4&A5", "Big Al's"], ["Tables 12-13: Dot", "12-13", "Dot"],
    // And what is none.
    ["17, 3 Brothers Cards", "17", "3 Brothers Cards"], ["17 - 1952 Topps Guys", "17", "1952 Topps Guys"], ["A4, A1 Sports", "A4", "A1 Sports"], ["A4\tA5 Sports\tAnn", "A4", "A5 Sports, Ann"], ["\t5 Star Cards\tAnn", "", "5 Star Cards, Ann"], [", 5 Star Cards", "", "5 Star Cards"],
  ])("%s", (line, booth, name) => {
    expect(read(line)).toEqual([[booth, name]]);
    expect(readPaper(writePaper(readPaper(line)))).toEqual(readPaper(line));
  });
  it("goes by the heading of a spreadsheet: the shop first, and a person without a shop in brackets", () => {
    expect(read("Booth,Contact name,Business name,Phone,Paid\nA1,Sue Miller,Card Guys,(313) 555-0041,Paid\nA2, A3,Tom Novak,Kings,,Not paid\nA4,Ann Lee,,,Paid\n,Bo Dee,5 Star Cards,,Paid"))
      .toEqual([["A1", "Card Guys, Sue Miller, Paid"], ["A2, A3", "Kings, Tom Novak, Not paid"], ["A4", "(Ann Lee), Paid"], ["", "5 Star Cards, Bo Dee, Paid"]]);
    expect(read("\tLakeside Card Shop\tSteve Novak\t(313) 555-0079\tNot paid\nA13\t\tDave Lopez\t\tNot paid")).toEqual([["", "Lakeside Card Shop, Steve Novak, Not paid"], ["A13", "(Dave Lopez), Not paid"]]);
  });
});

describe("an invitation that knows its booth", () => {
  const says = (line: string) => { const [l] = readPaper(line); return [shortBooth(l.booth), shopOn(l) || null, isThatYou(shortBooth(l.booth), shopOn(l))]; };
  it.each([
    ["S6\tSlab City Hobby\tJoan Peters\t(313) 555-0000\tHalf paid", "S6", "Slab City Hobby", "Booth S6, Slab City Hobby. Is that you?"],
    ["S6 Slab City Hobby (Joan Peters)", "S6", "Slab City Hobby", "Booth S6, Slab City Hobby. Is that you?"],
    ["S6 Slab City Hobby - not paid", "S6", "Slab City Hobby", "Booth S6, Slab City Hobby. Is that you?"],
    ["S6 Slab City Hobby half paid, calls Friday", "S6", "Slab City Hobby", "Booth S6, Slab City Hobby. Is that you?"],
    ["A9, A10, A11\tCard Co.\tSue", "A9, A10, A11", "Card Co.", "Booths A9, A10, A11, Card Co. Is that you?"],
    ["A9, A10, A11, A12, A13\tGold", "A9-A13", "Gold", "Booths A9-A13, Gold. Is that you?"],
    ["A13\t\tDave Lopez\t\tNot paid", "A13", null, "Booth A13. Is that you?"],
  ])("%s", (line, booth, name, text) => expect(says(line)).toEqual([booth, name, text]));
  it("has its code in the address and no word of the list, and of an older link only a booth is read", () => {
    const url = "https://x.example/my-shows/s/quick", [l] = readPaper("S6\tSlab City Hobby\tJoan Peters");
    expect(inviteTo(url, { ...l, code: "0123456789abcdef" })).toBe(`${url}?i=0123456789abcdef`);
    expect(["B7", "a9-a13", "All vendors are crooks", "", "B7 crooks"].map(boothIn)).toEqual(["B7", "A9-A13", "", "", ""]);
  });
  it("finds lines by words that stand together, and by one booth of several", () => {
    const l = readPaper("A9, A10, A11\tGold Label Hobby West\tSue\t\tNot paid")[0], other = readPaper("B1\tNotre Dame Cards\tAl\t\tPaid")[0];
    expect(["gold lab", "not paid", "a10", "A9", "", "sue"].map((q) => finds(l, q))).toEqual([true, true, true, true, true, true]);
    expect(["not paid", "a1", "gold"].map((q) => finds(other, q))).toEqual([false, false, false]);
    expect(finds(l, "label west")).toBe(false);
  });
});
