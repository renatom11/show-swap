import { beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "@/lib/db";
import type { ImportedCard } from "@/lib/importers/types";
import { askPocket } from "@/lib/pocket/find";
import { unpack, type PocketShow, type PocketUpdate } from "@/lib/pocket/format";
import { boxWords, searchFor, understand } from "@/lib/search/ask";
import type { Show, User } from "@/lib/types";
import {
  addCardsToCase, askEveryShow, askingAt, boxesFor, countShowSearch, countType, createShow, forgetPocket, languageAt, narrowSearch, pocketUpdate, registerForShow, saveDigBox, saveImport, saveShowMap, searchEachShow, searchShow, setKidsLine, surnameOnly,
  tablesWithBoxes,
} from "./index";
import { EMPTY_MAP, addRows } from "@/lib/floormap";
import { freshDb, imported, makeUser } from "./testkit";

const T0 = "2036-07-01T17:00:00Z", TODAY = new Date(T0);
let show: Show, later: Show, hal: User, lucille: User;
const put = (who: User, at: Show, ...rows: (Partial<ImportedCard> & { name: string })[]) =>
  addCardsToCase(who.id, at.id, saveImport(who.id, "collectr", rows.map((r) => imported({ dedupe_key: JSON.stringify([at.id, r]), intent: "for_sale", ...r }))).cardIds);
/** What the page of a show lists for these words. */
function here(q: string, at = show) {
  const u = understand(q, countShowSearch(at.id, { q }) > 0, askingAt(at.id)), words = searchFor(u);
  const cards = words || u.wishes ? searchShow(at.id, u.wishes ? narrowSearch(at.id, { q: words }, u.wishes).filters : { q: words }) : [];
  return { ...u, cards: cards.map((c) => c.name) };
}
const copy = (at = show): PocketShow => unpack((JSON.parse(pocketUpdate(at.slug, "", TODAY.getTime())!.body!) as PocketUpdate).parts);
const every = (q: string) => askEveryShow(q, 20, TODAY);
const names = (q: string, at: Show) => every(q).found.find((f) => f.entries[0].show_id === at.id)?.entries.map((e) => e.name) ?? [];

beforeEach(() => {
  freshDb(); forgetPocket();
  const org = makeUser("Org");
  show = createShow(org.id, { name: "Lakes Expo", starts_on: "2036-07-01", timezone: "UTC" });
  later = createShow(org.id, { name: "Fall Show", starts_on: "2036-10-01", timezone: "UTC" });
  saveShowMap(org.id, show.id, { ...addRows({ ...EMPTY_MAP, cols: 27, rows: 16 }, { from: "A", to: "D", perRow: 12, aisleEvery: 2, gapEvery: 0, twoDigits: true, direction: "across" }), landmarks: [{ kind: "restrooms", x: 1, y: 15, w: 4, h: 1 }, { kind: "entrance", x: 11, y: 15, w: 5, h: 1 }] });
  hal = makeUser("Hal & Bev"); lucille = makeUser("Lucille’s Attic");
  registerForShow(hal.id, show.id, "D09"); const table = registerForShow(lucille.id, show.id, "B07"); registerForShow(lucille.id, later.id, "C01");
  put(hal, show, { name: "Al Kaline", category: "Baseball", set_name: "Topps", year: 1959, market_cents: 3000 }, { name: "Roberto Clemente", category: "Baseball", set_name: "Topps", year: 1965, market_cents: 9000 },
    { name: "Clemente", category: "Baseball", set_name: "Topps", year: 1972 }, { name: "Koufax", category: "Baseball", set_name: "Topps", year: 1964 }, { name: "Clemente Stadium", category: "Baseball", set_name: "Topps", year: 1970 },
    { name: "Bird Magic", category: "Basketball", set_name: "Topps", year: 1980 }, { name: "Magic Johnson", category: "Basketball", set_name: "Fleer", year: 1986 });
  put(lucille, show, { name: "Gyarados", set_name: "Base Set", year: 1999, market_cents: 2500 }, { name: "Blastoise", set_name: "Base Set", year: 1999, market_cents: 20000 }, { name: "Pikachu", set_name: "Jungle", variant: "Japanese", year: 1999, market_cents: 500 },
    { name: "Fire Energy", set_name: "Base Set" }, { name: "Son Goku", category: "Dragon Ball" }, { name: "Vulpix", set_name: "Base Set" });
  put(lucille, later, { name: "Hank Aaron", category: "Baseball", set_name: "Topps", year: 1957 }, { name: "Mew", set_name: "151", market_cents: 1500 });
  saveDigBox(hal.id, { key: "b1", says: "Loose cards, about 4000: 1950s Topps, 1960s Topps, Mars Attacks", sort: "none" });
  setKidsLine(lucille.id, table.id, "Half price for kids");
});

describe("a search at a show", () => {
  it.each([["where is D09", "D09"], ["where is the bathroom", "bathroom"], ["B07 back", "B07"], ["grandfather", "sell my cards"], ["not happy", "refund"], ["found a card", "lost card"], ["my son wants to trade", "kids"], ["water type", "water"], ["japonais", "japanese"], ["fifties baseball", "1950s baseball"]])("%s is answered like %s", (long, short) => {
    const a = here(long), b = here(short);
    expect({ cards: a.cards, wishes: a.wishes }).toEqual({ cards: b.cards, wishes: b.wishes });
    expect(a.spot).toEqual(b.spot);
    expect(a.lost).toBe(false);
    expect(a.cards.length > 0 || a.spot !== null).toBe(true);
  });
  it("knows a present for a child, water, and that nothing is marked as French", () => {
    expect(here("Pokemon present for 9 year old, $40")).toMatchObject({ cards: ["Gyarados", "Pikachu"], wishes: { max: 40, buy: true }, spot: { kids: true } });
    expect(here("water").cards).toEqual(["Blastoise", "Gyarados"]);
    expect(here("fire").cards).toEqual(["Fire Energy"]);
    expect(here("fire type").cards).toEqual(["Vulpix"]);
    expect(here("Son Goku").cards).toEqual(["Son Goku"]);
    expect([languageAt(show.id, "french"), languageAt(show.id, "japanese")]).toEqual([false, true]);
    expect(here("dollar box").spot).toMatchObject({ boxes: true });
    expect(tablesWithBoxes(show.id)).toMatchObject([{ name: "Hal & Bev", booth: "D09" }]);
  });
  it("lists the tables with boxes by every name of a box, beside a table that is called so and a card that says it", () => {
    const monster = makeUser("Monster Box Cards"), same = ["dollar box", "monster box", "monster boxes", "long box", "row box", "5 row", "bulk", "commons", "where are the monster boxes", "who has monster boxes?"];
    registerForShow(monster.id, show.id, "H13");
    for (const q of same) { expect(here(q).spot, q).toMatchObject({ boxes: true }); expect(every(q).digs.map((d) => [d.show.id, d.tables.map((t) => t.booth)]), q).toEqual([[show.id, ["D09"]]]); }
    expect(here("monster box").spot!.vendors.map((v) => v.booth)).toEqual(["H13"]);
    expect(every("monster box").asked.spot!.vendors.map((v) => v.booth)).toEqual(["H13"]);
    put(hal, show, { name: "Monster Box Promo", set_name: "Topps", year: 2019 });
    expect(here("monster box")).toMatchObject({ cards: ["Monster Box Promo"], spot: { boxes: true } });
    expect(every("monster box")).toMatchObject({ found: [{ matches: 1 }], digs: [{ tables: [{ booth: "D09" }] }] });
    expect([every("gyarados").digs, here("Monster Reborn").spot]).toEqual([[], null]);
  });
  it("shows both of two names, a card of each in turn, with the wish around them", () => {
    expect(here("Vulpix or Gyarados").cards).toEqual(["Vulpix", "Gyarados"]);
    expect(here("Gyarados and Al Kaline").cards).toEqual(["Gyarados", "Al Kaline"]);
    expect(here("Topps or Blastoise").cards.slice(0, 3)).toEqual(["Al Kaline", "Blastoise", "Bird Magic"]);
    expect(here("Gyarados, Blastoise or Pikachu under 40 dollars")).toMatchObject({ cards: ["Gyarados", "Pikachu"], wishes: { max: 40, buy: true } });
    expect(here("gift for my grandson who loves Gyarados")).toMatchObject({ cards: ["Gyarados"], spot: { kids: true } });
    expect(here("where can I get a card graded")).toMatchObject({ cards: [], spot: { mark: "grading" } });
  });
  it("lists what one table has when its name stands beside a card", () => {
    const table = (q: string) => { const e = every(q); return { names: e.found.map((f) => f.entries.map((c) => `${c.name}/${c.vendor_name}`)), elsewhere: e.elsewhere }; };
    put(hal, show, { name: "Pikachu", set_name: "Base Set", market_cents: 900 });
    expect(table("Lucille’s Attic pikachu")).toEqual({ names: [["Pikachu/Lucille’s Attic"]], elsewhere: false });
    expect(table("hal & bev pikachu under $40")).toEqual({ names: [["Pikachu/Hal & Bev"]], elsewhere: false });
    // They have none, and somebody else does.
    expect(table("hal & bev gyarados")).toEqual({ names: [["Gyarados/Lucille’s Attic"]], elsewhere: true });
    const phone = copy(), asked = (q: string) => { const a = askPocket(phone, { q }); return [a.cards.map((c) => `${c.name}/${c.vendor_name}`), a.elsewhere]; };
    expect([asked("Lucille’s Attic pikachu"), asked("hal & bev pikachu under $40"), asked("hal & bev gyarados")]).toEqual([[["Pikachu/Lucille’s Attic"], false], [["Pikachu/Hal & Bev"], false], [["Gyarados/Lucille’s Attic"], true]]);
    expect(countShowSearch(show.id, { q: "pikachu", table: here("Lucille’s Attic pikachu").tables![0].id })).toBe(1);
  });
  it("names a table that begins with the word above the cards that have it too", () => {
    const vixen = makeUser("Vulpix Pulls");
    registerForShow(vixen.id, show.id, "A03");
    expect(every("vulpix")).toMatchObject({ asked: { spot: { vendors: [{ name: "Vulpix Pulls", booth: "A03" }], whole: false } }, found: [{ matches: 1 }] });
    for (const q of ["vulp", "gyarados"]) expect(every(q).asked.spot, q).toBeNull();
    expect(here("vulpix").spot?.vendors).toMatchObject([{ name: "Vulpix Pulls" }]);
  });
  it("counts a type the way the filter for it lists it", () => {
    expect(countType(show.id, "water")).toBe(countShowSearch(show.id, narrowSearch(show.id, {}, { type: "water" }).filters));
    expect(countType(show.id, "water")).toBe(2);
  });
  it("puts a card that says only the surname in a group of its own, and guesses nobody", () => {
    const only = (q: string) => surnameOnly(show.id, q, searchShow(show.id, { q }))?.cards.map((c) => c.name);
    expect(searchShow(show.id, { q: "roberto clemente" }).map((c) => c.name)).toEqual(["Roberto Clemente"]);
    expect(surnameOnly(show.id, "roberto clemente", searchShow(show.id, { q: "roberto clemente" }))).toMatchObject({ surname: "clemente", cards: [{ name: "Clemente", booth: "D09", vendor_name: "Hal & Bev" }] });
    expect(only("1972 topps roberto clemente")).toEqual(["Clemente"]);
    expect(only("roberto clemente 1965")).toBeUndefined();
    expect(only("sandy koufax")).toEqual(["Koufax"]);
    for (const q of ["magic johnson", "clemente", "base set gyarados", "topps clemente", "al kaline"]) expect(only(q), q).toBeUndefined();
  });
  it("finds the box whose years cover the words", () => {
    const boxes = (q: string) => boxesFor(show.id, boxWords(here(q))).flatMap((b) => b.says);
    expect(boxes("1958 Topps")).toEqual(["about 4000: 1950s Topps"]);
    expect(boxes("1958 Topps Ernie Banks")).toEqual(["about 4000: 1950s Topps"]);
    expect(boxes("fifties topps")).toEqual(["about 4000: 1950s Topps"]);
    expect(boxes("1964 Topps")).toEqual(["1960s Topps"]);
    expect(boxes("Mars Attacks 36")).toEqual(["Mars Attacks"]);
    for (const q of ["1975 Topps", "1958 Fleer", "Topps", "charizard", "1950s"]) expect(boxes(q), q).toEqual([]);
  });
});

describe("the search over all shows", () => {
  it("reads the words like the page of a show", () => {
    for (const q of ["1950s baseball", "vintage baseball", "pokemon under 40 dollars", "water type", "fifties baseball", "japonais", "roberto clemente", "do you have gyarados", "blastiose", "Gyarados or Mew", "Gyarados and Topps under 40 dollars", "my son loves Gyarados and Topps"]) {
      for (const at of [show, later]) expect([...names(q, at)].sort(), q).toEqual([...here(q, at).cards].sort());
      expect(every(q).found.length, q).toBeGreaterThan(0);
    }
    expect(names("1950s baseball", later)).toEqual(["Hank Aaron"]);
  });
  it("knows vendors, places and boxes, and says at which show", () => {
    expect(every("lucille’s attic").asked.spot?.vendors).toMatchObject([{ booth: "B07", show: { id: show.id } }, { booth: "C01", show: { id: later.id } }]);
    expect(every("where is D09").asked).toMatchObject({ spot: { booth: "D9", whole: true, vendors: [{ booth: "D09" }] } });
    expect(every("where is the bathroom").asked.spot).toMatchObject({ mark: "restrooms" });
    expect(every("1958 topps").boxes).toMatchObject([{ show: { id: show.id }, found: [{ says: ["about 4000: 1950s Topps"] }] }]);
    // A pasted list says no sport: its maker does.
    put(hal, show, { name: "Yastrzemski", category: "", set_name: "Topps", year: 1960 }, { name: "Canseco", category: "", set_name: "Donruss", year: 1986 }, { name: "Montana", category: "", set_name: "" });
    expect(every("carl yastrzemski")).toMatchObject({ found: [], only: [{ surname: "yastrzemski", cards: 1 }] });
    expect(surnameOnly(show.id, "jose canseco", [])).toMatchObject({ surname: "canseco", cards: [{ name: "Canseco" }] });
    expect(surnameOnly(show.id, "joe montana", [])).toBeNull();
    expect(every("sandy koufax")).toMatchObject({ found: [], only: [{ show: { id: show.id }, surname: "koufax", cards: 1 }] });
    // Cards with the whole name that say more than the name, or are filed under no sport, hide nobody's "Yount".
    put(hal, show, { name: "Robin Yount (creased)", category: "Baseball", set_name: "Topps" }, { name: "Yount", category: "", set_name: "Topps" }, { name: "Steve Largent", category: "Non-sport", set_name: "" }, { name: "Largent", category: "", set_name: "Topps" });
    for (const [q, name] of [["robin yount", "Yount"], ["steve largent", "Largent"]]) expect(surnameOnly(show.id, q, searchShow(show.id, { q })), q).toMatchObject({ cards: [{ name }] });
    expect(every("where is the parking")).toMatchObject({ found: [], asked: { lost: true, spot: null } });
  });
  it("costs a search that finds a card nothing more", () => {
    every("gyarados"); every("roberto clemente");
    const spy = vi.spyOn(getDb(), "prepare"), asked = (run: () => unknown) => { spy.mockClear(); run(); return spy.mock.calls.map(([sql]) => sql).filter((sql) => /FROM (?:cards|show_cards|card_search|show_vendors)/.test(sql) && !/SELECT MAX\(id\)/.test(sql)); };
    for (const q of ["gyarados", "roberto clemente"]) expect(asked(() => every(q)), q).toEqual(asked(() => searchEachShow(q, 20, TODAY)));
    spy.mockRestore();
  });
});

describe("the copy on a phone", () => {
  it("gives the same answers", () => {
    vi.useFakeTimers({ now: TODAY, toFake: ["Date"] });
    try {
      const kept = copy();
      for (const q of ["gyarados", "1950s baseball", "vintage baseball", "pokemon under 40 dollars", "Pokemon present for 9 year old, $40", "water", "water type", "fire", "japonais", "where is D09", "where is the bathroom", "B07 back", "not happy", "grandfather",
        "my son wants to trade", "dollar box", "monster boxes", "5 row", "Lucille’s Attic gyarados", "Slab City Hobby", "Vulpix or Topps", "gyarados and pikachu under $40", "gift for a boy who likes Pikachu, $40", "Where do beginners go?", "where can I get a card graded", "The vendor at B07 is not there, when are they back?", "graded gyarados", "Pikachu français", "where is the parking", "blastiose", "do you have blastiose", "1958 topps", "lucille",
        "Gyarados, what can I get for 30 dollars?", "she is turning 9 and loves Vulpix", "she is crazy about Vulpix and Gyarados and turning 9", "gyarados shadowless psa 3", "pokemon water", "water or fire", "2x gyarados", "gyarados rookie", "carl yastrzemski"]) {
        const a = askPocket(kept, { q }), b = here(q);
        expect({ ...a.asked, spot: null, tables: a.asked.tables?.map((v) => v.id), cards: a.cards.map((c) => c.name) }, q).toEqual({ ...b, spot: null, tables: b.tables?.map((v) => v.id) });
        expect(a.asked.spot && { ...a.asked.spot, vendors: a.asked.spot.vendors.map((v) => v.id) }, q).toEqual(b.spot && { ...b.spot, vendors: b.spot.vendors.map((v) => v.id) });
      }
      expect(kept.vendors.find((v) => v.booth === "D09")?.boxes).toEqual([{ kind: "box", says: ["Loose cards", "about 4000: 1950s Topps", "1960s Topps", "Mars Attacks"] }]);
    } finally { vi.useRealTimers(); }
  });
});
