// "Griffey 89": the year as people say it, in every search, and never in place of a number or a grade.
import { beforeEach, describe, expect, it } from "vitest";
import { cardSearchText } from "@/lib/db/text";
import { addCardsToCase, askedAtTable, createShow, createWant, getRegistration, getShow, listMyCards, listWants, pocketUpdate, registerForShow, saveImport, searchEachShow, searchShow, whoHasIt } from "@/lib/data";
import { freshDb, imported, makeUser } from "@/lib/data/testkit";
import { showToday } from "@/lib/format";
import { answerFromCopy } from "@/lib/not-me";
import { searchPocket } from "@/lib/pocket/find";
import { unpack, type PocketUpdate } from "@/lib/pocket/format";
import type { Show, User } from "@/lib/types";
import { lookIn } from "./look";
import { asNumber } from "./match";

const CARDS = ([
  ["Ken Griffey Jr", "Upper Deck", "1", 1989], ["Ken Griffey Jr", "Donruss", "33", 1989, "PSA", "10"], ["Ken Griffey Jr", "Topps", "336", 1990], ["Ken Griffey Jr", "Fleer", "89", 1992],
  ["Michael Jordan", "Fleer", "57", 1986], ["Michael Jordan", "Tribute", "9", 1957], ["Charizard", "Base Set", "4", 1999], ["Charizard", "Neo", "8", 2004], ["Mew", "151", "151", 2023], ["Honus Wagner", "T206", "366", 1909],
  ["Pikachu", "Promo", "25", 1999], ["Pikachu", "Surging Sparks", "3", 2025], ["Sandy Koufax", "Topps", "210", 1957],
] as const).map(([name, set_name, card_number, year, grader = "", grade = ""]) => imported({ name, set_name, card_number, year, grader, grade, dedupe_key: `${set_name} ${card_number}`, category: /char|mew|pika/i.test(name) ? "Pokémon" : "Baseball" }));
const YEAR = ["Donruss 1989", "Upper Deck 1989"], NUMBER = "Fleer 1992";
type Kind = { set_name: string; year: number | null };
const says = (cards: readonly Kind[]) => cards.map((c) => `${c.set_name} ${c.year}`);

let sam: User, bo: User, show: Show;
beforeEach(() => {
  freshDb();
  [sam, bo] = [makeUser("Sam"), makeUser("Bo")];
  const today = showToday("UTC");
  show = createShow(makeUser("Org").id, { name: "Big Show", starts_on: today, ends_on: today, timezone: "UTC" });
  for (const u of [sam, bo]) registerForShow(u.id, show.id, u === sam ? "A1" : "B2");
  addCardsToCase(sam.id, show.id, saveImport(sam.id, "generic", CARDS).cardIds);
});
const copy = () => unpack((JSON.parse(pocketUpdate(getShow(show.id)!.slug, "", Date.now())!.body!) as PocketUpdate).parts);
const every: [string, (q: string) => string[]][] = [
  ["the show", (q) => says(searchShow(show.id, { q }))],
  ["all shows", (q) => searchEachShow(q, 9).flatMap((s) => says(s.entries))],
  ["My cards", (q) => says(listMyCards(sam.id, { q }))],
  ["the vendor's own table", (q) => says(lookIn(listMyCards(sam.id), (c) => cardSearchText(c), q).found)],
  ["the copy on a phone", (q) => says(searchPocket(copy(), { q }))],
];

describe.each(every)("in %s", (_, find) => {
  it.each(["Griffey 89", "griffey jr 89", "89 griffey"])("%s is number 89 and then the year", (q) => {
    const got = find(q);
    expect([got[0], got.slice(1).sort()]).toEqual([NUMBER, YEAR]);
  });
  it("'89 is only the year, and #89 only the number", () => {
    for (const q of ["griffey '89", "griffey ’89", "Griffey 1989"]) expect(find(q).sort(), q).toEqual(YEAR);
    expect(find("griffey #89")).toEqual([NUMBER]);
  });
  it("a number stays a number, and comes first", () => {
    expect(find("jordan 57")).toEqual(["Fleer 1986", "Tribute 1957"]);
    expect(find("charizard 4")).toEqual(["Base Set 1999"]);
    expect(find("pikachu 25")).toEqual(["Promo 1999"]);
    expect(find("151")).toEqual(["151 2023"]);
    expect(find("koufax 57")).toEqual(["Topps 1957"]);
    expect(find("charizard 99")).toEqual(["Base Set 1999"]);
  });
  it("a grade is no year", () => {
    expect(find("griffey psa 10")).toEqual(["Donruss 1989"]);
    expect(find("griffey 10")).toEqual(["Donruss 1989"]);
    expect(find("wagner 09")).toEqual(["T206 1909"]);
  });
});

it.each(["psa 10", "griffey psa 10", "griffey bgs 95", "151", "charizard 4", "95/203", "griffey 1989 33", "bin 12", "griffey bin 12", "booth 12", "lot of 20 pikachu", "griffey #89", "griffey '89", "swsh 45", "op01 25", "89"])("%s has no short year in it", (q) => {
  expect(asNumber(q)).toBeNull();
});
it("a want for the year means those cards", () => {
  for (const query of ["Griffey 89", "griffey jr '89", "pikachu 25"]) createWant(bo.id, { query });
  const got = new Map(listWants(bo.id).map((w) => [w.query, says(w.matches).sort()]));
  expect([got.get("Griffey 89"), got.get("griffey jr '89"), got.get("pikachu 25")]).toEqual([[...YEAR, NUMBER].sort(), YEAR, ["Promo 1999"]]);
});
it("whoever has one of that year has it: at the next table, at home, and in the copy", () => {
  for (const q of ["griffey '89", "Griffey Jr 89"]) {
    expect(whoHasIt(bo.id, show.id, q).booths.map((b) => b.vendor), q).toEqual(["Sam"]);
    expect(answerFromCopy(copy(), getRegistration(bo.id, show.id)!.id, q).booths, q).toHaveLength(1);
    // Their own card: nobody asked for one that is not here.
    expect(askedAtTable(sam.id, show.id, q), q).toBe(false);
  }
});
