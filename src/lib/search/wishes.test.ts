import { describe, expect, it } from "vitest";
import { readWishes, wishParams, wishWords, wishesIn, withTyped } from "./wishes";

const KINDS = ["Pokemon", "Basketball", "Football", "Baseball", "Star Wars", "Star Wars Unlimited"];
const say = (q: string) => { const r = wishesIn(q, KINDS); return r && [r.q, ...wishWords(r.wishes)].filter(Boolean).join(" | "); };

describe("wishes in what somebody typed", () => {
  it.each([
    ["Charizard for a child under 40 dollars", "Charizard | $40 or less | for sale here"],
    ["charizard under 40", "charizard | $40 or less | for sale here"],
    ["charizard $40", "charizard | $40 or less | for sale here"],
    ["charizard 4/102 PSA 9 for $1,200", "charizard 4/102 PSA 9 | $1,200 or less | for sale here"],
    ["pikachu 20 bucks or less", "pikachu | $20 or less | for sale here"],
    ["pikachu between 20 and 40", "pikachu | $20 to $40 | for sale here"],
    ["$20-$50 eevee", "eevee | $20 to $50 | for sale here"],
    ["umbreon over $1.5k", "umbreon | $1,500 or more"],
    ["charizard under forty dollars", "charizard | $40 or less | for sale here"],
    ["what can I get for forty dollars", "what get | $40 or less | for sale here"],
    ["pikachu twenty-five to thirty bucks", "pikachu | $25 to $30 | for sale here"],
    ["charizard between twenty and forty dollars", "charizard | $20 to $40 | for sale here"],
    ["over a hundred dollars mantle", "mantle | $100 or more"],
    ["two hundred and fifty dollars eevee", "eevee | $250 or less | for sale here"],
    ["1950s baseball", "baseball | from 1950 to 1959"],
    ["1960s", "from 1960 to 1969"],
    ["50’s baseball", "baseball | from 1950 to 1959"],
    ["baseball from the fifties and sixties", "baseball | from 1950 to 1969"],
    ["mantle 1952-1956", "mantle | from 1952 to 1956"],
    ["football before 1980", "football | from 1979 or before"],
    ["vintage baseball", "baseball | from 1979 or before"],
    ["graded charizard", "charizard | graded"],
    ["basketball and football slabs $500 and up", "Basketball or Football | graded | $500 or more"],
    ["charizard on the floor", "charizard | at the table"],
    ["charizard at the table", "charizard | at the table"],
    ["on the floor", "at the table"],
    ["slabs behind the case", "graded | behind the case"],
    ["1980s star wars unlimited", "star wars unlimited | from 1980 to 1989"],
  ])("%s", (typed, meant) => expect(say(typed)).toBe(meant));
  it.each(["charizard", "charizard 4/102", "1958 topps", "ungraded pikachu", "pokemon 151", "2019-20 prizm luka", "team rocket", "star wars unlimited", "base set 2", "under"])("%s has none", (typed) => expect(say(typed)).toBeNull());
});
it("reads the address of the page and passes over nonsense", () => {
  const read = (q: string) => { const p = new URLSearchParams(q); return readWishes((n) => p.get(n) ?? ""); };
  expect(read("max=$1,200&from=1950&to=1959&graded=1")).toMatchObject({ max: 1200, from: 1950, to: 1959, graded: true, buy: false });
  expect(read("min=500&max=40")).toMatchObject({ min: 40, max: 500 });
  expect(Object.values(wishParams(read("min=abc&max=-3&from=12&to=99999&graded=yes"))).join("")).toBe("");
});

describe("withTyped", () => {
  const form = (o: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, v); return f; };
  const at = "http://x/shows/expo?q=mew&category=Pokemon";
  it("takes along what was typed and ticked and not sent, and nothing else", () => {
    expect(withTyped(`${at}&min=10`, form({ min: " 50 ", max: "", buy: "1", q: "other" }))).toBe(`${at}&min=50&buy=1`);
  });
  it("leaves an address alone when nothing differs", () => {
    expect(withTyped(at, form({ min: "", max: "" }))).toBe(at);
  });
});

it("reads no budget out of a name with a number word in it", () => {
  for (const q of ["Forty Niners", "Twenty Twenty Baseball", "Three Rivers Cards", "Six Million Dollar Man", "Million Dollar Baby", "Hundred Acre Wood", "One Piece", "Ten Pokemon", "Seven Dollarhide"]) expect(wishesIn(q, KINDS)?.wishes.max, q).toBeUndefined();
});
