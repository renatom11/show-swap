import { describe, expect, it } from "vitest";
import { comparePaper, readPaper, writePaper, type OnSite } from ".";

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
  it("goes by the booth when no name fits, and says so", () => expect(met("5 Ryan's Rookies", [on(1, "Jack", "5")])).toEqual([[1, "booth"]]));
  it("does not guess: not from a word everybody has, nor between two that fit", () => {
    expect(met("1 Cards\n2 The Card Shop", [on(1, "Dot’s Cards", "8")])).toEqual([[0, ""], [0, ""]]);
    expect(met("1 Dot", [on(1, "Dot Kowalski", "8"), on(2, "Dot Miller", "9")])).toEqual([[0, ""]]);
    expect(met("9 Dot", [on(1, "Dot Kowalski", "8"), on(2, "Dot Miller", "9")])).toEqual([[2, "name"]]);
  });
  it("takes one vendor for two lines with the same name, and names who is on no line", () => {
    const r = comparePaper(readPaper("12 Slabs\n13 Slabs"), [on(1, "Slabs", "12"), on(2, "Zed", "30")]);
    expect(r.lines.map((l) => l.on?.id)).toEqual([1, 1]);
    expect(r.extra.map((v) => v.name)).toEqual(["Zed"]);
  });
});
