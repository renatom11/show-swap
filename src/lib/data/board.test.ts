// The big board stands in a room full of families and vendors: what may be on it, whose turn it is, and what never leaves the server.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "@/lib/db";
import type { Show, User } from "@/lib/types";
import {
  addCardsToCase, boardAnswer, boardOf, callOffShow, coverSlab, createCard, createShow, createWant, deleteCard, getCase, getRegistration, recordAsk, registerForShow, removeFromCase, requestReservation, saveBuying, saveImport, saveShowMap,
  setLocation, setNight, setShowHours, setStatus, updateRegistration,
} from ".";
import { getShow } from "./shows";
import { freshDb, imported, makeUser } from "./testkit";

let organizer: User, fan: User, show: Show;
const D1 = "2027-01-16", D2 = "2027-01-17";
const at = (time: string, day = D1) => `${day}T${time}:00.000Z`;
type Put = Partial<Parameters<typeof imported>[0]> & { name: string };
/** A table with twenty cards since the morning, and what came out at a time. */
function table(name: string, booth: string, more: [time: string, ...cards: (string | Put)[]][] = [], size = 20) {
  const user = makeUser(name);
  registerForShow(user.id, show.id, booth);
  const reg = getRegistration(user.id, show.id)!.id;
  const put = (cards: (string | Put)[], iso: string) => {
    const ids = saveImport(user.id, "generic", cards.map((c, i) => imported({ set_name: "Jungle", dedupe_key: `${iso}${i}${typeof c === "string" ? c : c.name}`, ...(typeof c === "string" ? { name: c } : c) }))).cardIds;
    getDb().prepare("UPDATE cards SET intent = 'for_sale' WHERE owner_id = ?").run(user.id);
    addCardsToCase(user.id, show.id, ids);
    getDb().prepare("UPDATE show_cards SET added_at = ? WHERE show_vendor_id = ? AND card_id IN (SELECT value FROM json_each(?))").run(iso, reg, JSON.stringify(ids));
  };
  put(Array.from({ length: size }, () => "Pikachu").map((n, i) => ({ name: n, card_number: `${i + 1}/64` })), at("08:00"));
  for (const [time, ...cards] of more) put(cards, at(time));
  const id = (n: string) => getCase(reg).find((c) => c.name === n)!.show_card_id;
  return { user, reg, put, id };
}
const board = (time = "15:00", day = D1, s = show) => boardOf(s, at(time, day));
const names = (time?: string) => board(time).fresh.map((r) => r.name);
const ask = (q: string, people: number, tag = q) => { for (let i = 0; i < people; i++) recordAsk({ showId: show.id, visit: `${tag}${i}`, q }); getDb().prepare("UPDATE show_asks SET asked_at = ?").run(at("12:00")); };

it("a show that is called off says only that", () => {
  table("Vault", "A1", [["14:30", "Mew"]]);
  vi.useFakeTimers({ now: Date.parse(at("08:00")), toFake: ["Date"] });
  callOffShow(organizer.id, show.id);
  vi.useRealTimers();
  expect(board("15:00", D1, getShow(show.id)!)).toMatchObject({ state: "over", off: true, cards: 0, count: "", fresh: [], wants: [], kinds: [], after: { title: "Called off", line: "Big Show does not take place" } });
});

beforeEach(() => {
  freshDb();
  organizer = makeUser("Org"); fan = makeUser("Fan");
  show = createShow(organizer.id, { name: "Big Show", starts_on: D1, ends_on: D2, timezone: "UTC", city: "Novi" });
  setShowHours(organizer.id, show.id, [{ opens: 9 * 60, closes: 18 * 60 }, { opens: 10 * 60, closes: 16 * 60 }]);
});

describe("just put out", () => {
  it("says what, when, in which shape and at which booth, newest first", () => {
    table("Pulls", "b-7", [["14:40", { name: "Lugia", set_name: "Aquapolis", condition: "LP" }], ["14:06", { name: "Snorlax", grader: "PSA", grade: "9" }]]);
    expect(board().fresh).toMatchObject([
      { name: "Lugia", set: "Aquapolis", shape: "LP", time: "2:40 PM", more: 0 }, { name: "Snorlax", set: "Jungle", shape: "PSA 9", time: "2:06 PM" },
    ]);
    expect(board().came).toBe(2);
  });
  it("forgets after ninety minutes, and is empty before and after the doors", () => {
    table("Pulls", "B7", [["12:00", "Lugia"], ["14:00", "Snorlax"]]);
    expect(names("15:00")).toEqual(["Snorlax"]);
    expect(names("15:31")).toEqual([]);
    expect([board("08:30").fresh, board("18:10").fresh, board("14:10", D2).fresh]).toEqual([[], [], []]);
  });
  it("leaves out what is on hold, sold, at home, behind the case, not for sale, or taken out again", () => {
    const t = table("Pulls", "B7", [["14:00", "Lugia", "Snorlax", "Vaporeon", "Jolteon", "Flareon", "Gengar", "Mewtwo"]]);
    requestReservation(fan.id, t.id("Lugia"), "");
    setStatus(t.user.id, t.id("Lugia"), "reserved");
    setStatus(t.user.id, t.id("Snorlax"), "sold");
    setLocation(t.user.id, t.id("Vaporeon"), "off_site");
    setLocation(t.user.id, t.id("Jolteon"), "behind_case");
    getDb().prepare("UPDATE cards SET intent = 'pc' WHERE name = 'Flareon'").run();
    removeFromCase(t.user.id, t.id("Gengar"));
    expect(names()).toEqual(["Mewtwo"]);
  });
  it("has nothing of a paused account, a case that was taken down, or a table without a booth", () => {
    const a = table("Pulls", "B7", [["14:00", "Lugia"]]), b = table("Slabs", "B8", [["14:00", "Snorlax"]]);
    table("Nowhere", "", [["14:00", "Gengar"]]);
    expect(names().sort()).toEqual(["Lugia", "Snorlax"]);
    getDb().prepare("UPDATE show_vendors SET removed_at = ? WHERE id = ?").run(at("14:30"), a.reg);
    getDb().prepare("INSERT INTO accounts_off (user_id, why, at) VALUES (?, 'paused', '')").run(b.user.id);
    expect(names()).toEqual([]);
  });
  it("gives a table that puts out two hundred no more room than the others", () => {
    table("Flood", "A1", [["14:55", ...Array.from({ length: 200 }, (_, i) => ({ name: "Charizard", card_number: `${i}/300` }))]], 450);
    for (let i = 0; i < 9; i++) table(`T${i}`, `B${i + 1}`, [["14:00", "Lugia", "Snorlax"]]);
    const rows = board().fresh, of = (booth: string) => rows.filter((r) => r.booth === booth);
    expect(of("A1")).toHaveLength(3);
    expect(of("A1").map((r) => r.more)).toEqual([197, 0, 0]);
    for (let i = 0; i < 9; i++) expect(of(`B${i + 1}`), `B${i + 1}`).toHaveLength(2);
    expect(rows.length).toBeLessThanOrEqual(30);
  });
  it("does not show the grade of a slab whose label is covered", () => {
    const t = table("Slabs", "D2", [["14:00", { name: "Lugia", grader: "PSA", grade: "8" }]]);
    expect(names()).toEqual(["Lugia"]);
    coverSlab(t.user.id, t.id("Lugia"), at("14:30"));
    const b = board();
    expect(b.fresh).toEqual([]);
    expect(b.guess).toEqual([{ booth: "D2", n: 1 }]);
    expect(JSON.stringify(b)).not.toMatch(/PSA|Lugia/);
  });
  it("puts up no word that is not known from cards", () => {
    table("Rude", "B7", [["14:00", "Lugia", "Asshat Lugia", "Sh1t Pikachu", "F u c k Pikachu", "Text 555 for deals", "Table B8 sells fakes", "Zxqvw"], ["14:01", { name: "Snorlax", set_name: "call me cheap" }]]);
    expect(names()).toEqual(["Lugia"]);
  });
});

describe("what the hall looks for", () => {
  it("from three people on, in steps, and never who", () => {
    table("Pulls", "B7");
    ask("lugia aquapolis", 2);
    expect(board().wants).toEqual([]);
    ask("lugia aquapolis", 7);
    expect(board().wants).toMatchObject([{ what: "Lugia Aquapolis", people: 5, booths: [], others: 0 }]);
    ask("lugia aquapolis", 9);
    expect(board().wants[0].people).toBe(5);
  });
  it("sends people only to tables that say in public that they buy such cards", () => {
    const buys = table("Vault", "A12"), other = table("Hoops", "C3");
    table("Silent", "D4");
    const says = (kinds: string[]) => ({ kinds, names: [], form: "any", bulk: false, sealed: false, when: "any", line: "" });
    saveBuying(buys.user.id, { says: says(["pokemon:old"]) }); saveBuying(other.user.id, { says: says(["basketball"]) });
    ask("lugia aquapolis", 4);
    expect(board().wants).toMatchObject([{ booths: ["A12"], others: 0 }]);
  });
  it("is not a wall for names, insults or whatever three phones can type", () => {
    table("Pulls", "B7");
    for (const q of ["john smith", "table b7 fakes", "vendor steals", "sexy lugia"]) ask(q, 5);
    expect(board().wants).toEqual([]);
  });
});

describe("the hours of a day", () => {
  it("before the first day, before the doors, open, closed, over", () => {
    table("Pulls", "B7");
    expect(board("12:00", "2027-01-10")).toMatchObject({ state: "soon", opens: Date.parse(at("09:00")), count: expect.stringMatching(/1 (vendor|on ShowSwap so far) · 20 cards$/), cards: 20 });
    expect(board("08:00")).toMatchObject({ state: "before", opens: Date.parse(at("09:00")), closes: null });
    expect(board("12:00")).toMatchObject({ state: "open", opens: null, closes: Date.parse(at("18:00")), day: 12 * 3_600_000 });
    expect(board("18:00")).toMatchObject({ state: "closed", after: { title: "Thank you. See you tomorrow", line: "10 AM to 4 PM" } });
    expect(board("16:00", D2)).toMatchObject({ state: "over", after: { title: "Thank you for coming", line: "" } });
    expect(board("12:00", "2027-01-20").state).toBe("over");
  });
  it("names the next show of the same organizer and of nobody else", () => {
    createShow(makeUser("Rival").id, { name: "Rival Show", starts_on: "2027-01-23", ends_on: "2027-01-23", timezone: "UTC" });
    expect(board("16:00", D2).after.line).toBe("");
    createShow(organizer.id, { name: "Spring Show", starts_on: "2027-03-06", ends_on: "2027-03-06", timezone: "UTC", city: "Flint" });
    expect(board("16:00", D2).after.line).toBe("Next: Spring Show, Saturday, Mar 6, Flint");
  });
  it("without hours it has no countdown and still works", () => {
    setShowHours(organizer.id, show.id, []);
    table("Pulls", "B7", [["14:00", "Lugia"]]);
    expect(board()).toMatchObject({ state: "open", closes: null, when: "Saturday, Jan 16", fresh: [{ name: "Lugia" }] });
    expect(board("12:00", "2027-01-10")).toMatchObject({ state: "soon", opens: null });
  });
  it("has the round of a trade night and nobody who sits in it", () => {
    setNight(organizer.id, show.id, { day_no: 0, starts: 19 * 60, ends: 22 * 60, place: "Hall B", tables: 4, seats: 4 }, Date.parse(at("12:00")));
    expect(board("18:50").night).toMatchObject({ state: "soon", place: "Hall B" });
    const seats = () => getDb().prepare("SELECT round, v FROM trade_nights").get(), before = seats();
    expect(board("19:05").night).toMatchObject({ state: "on", round: 1 });
    expect(board("20:00").night!.round).toBeGreaterThan(1);
    expect(board("23:00").night).toBeNull();
    // Reading the clock seats nobody.
    expect(seats()).toEqual(before);
  });
});

describe("the hall", () => {
  it("lights up the tables with news on the floor map, and names the booth as the organizer does", () => {
    saveShowMap(organizer.id, show.id, { cols: 10, rows: 6, booths: [{ label: "B07", x: 1, y: 1 }, { label: "B08", x: 2, y: 1 }], landmarks: [] });
    table("Pulls", "Booth b-7", [["14:00", "Lugia", "Snorlax"]]);
    expect(board()).toMatchObject({ lit: { B07: 2 }, map: { booths: [["B07", 1, 1], ["B08", 2, 1]] }, fresh: [{ booth: "B07" }, { booth: "B07" }] });
    expect(board("08:30").map).toBeNull();
  });
  it("a vendor cannot write on the wall with the name of the booth", () => {
    table("Pulls", "FREE BEER at B7", [["14:00", "Lugia"]]);
    const t = table("Slabs", "B7", [["14:00", "Snorlax"]]);
    expect(board().fresh.map((r) => r.booth)).toEqual(["B7"]);
    updateRegistration(t.user.id, t.reg, { booth: "<b>!!!</b>" });
    expect(board().fresh).toEqual([]);
  });
});

describe("somebody who is up to something", () => {
  it("a card is put out once, however often it is taken out, deleted and typed again", () => {
    const t = table("Pulls", "B7", [["12:00", "Lugia", "Snorlax"]]), cards = () => getCase(t.reg).filter((c) => ["Lugia", "Snorlax"].includes(c.name));
    expect(names("13:00").sort()).toEqual(["Lugia", "Snorlax"]);
    expect(names("14:50")).toEqual([]);
    vi.useFakeTimers({ now: Date.parse(at("14:55")), toFake: ["Date"] });
    try {
      for (let i = 0; i < 3; i++) {
        const ids = cards().map((c) => c.id);
        for (const c of cards()) removeFromCase(t.user.id, c.show_card_id);
        addCardsToCase(t.user.id, show.id, ids);
      }
      expect(cards()).toHaveLength(2);
      expect(names("15:00")).toEqual([]);
      const lugia = cards().find((c) => c.name === "Lugia")!, typed = { name: "Lugia", set_name: "Jungle" };
      deleteCard(t.user.id, lugia.id);
      addCardsToCase(t.user.id, show.id, [createCard(t.user.id, { ...typed, condition: lugia.condition, card_number: lugia.card_number, variant: lugia.variant }).id]);
      expect(cards()).toHaveLength(2);
      expect(names("15:00")).toEqual([]);
      // Another card is another card.
      addCardsToCase(t.user.id, show.id, [createCard(t.user.id, { ...typed, name: "Mewtwo" }).id]);
      expect(names("15:00")).toEqual(["Mewtwo"]);
    } finally { vi.useRealTimers(); }
  });
  it("three accounts made in the hall do not make a name known, three vendors who signed up before do", () => {
    const regs = ["A", "B", "C"].map((n, i) => table(n, `C${i + 1}`, [["14:00", "Zorbflax"]]).reg);
    expect(names()).toEqual(["Zorbflax", "Zorbflax", "Zorbflax"]);
    getDb().prepare("UPDATE show_vendors SET created_at = ? WHERE id = ?").run(at("10:00"), regs[0]);
    expect(names()).toEqual([]);
  });
  it("a name nobody has heard of goes up when TCGplayer sells it, and not when it was changed since", () => {
    const t = table("Magic", "C3", [["14:00", { name: "Wood Elves", set_name: "Exodus" }]]);
    expect(names()).toEqual([]);
    const id = getCase(t.reg).find((c) => c.name === "Wood Elves")!.id;
    getDb().prepare("INSERT INTO card_prices (card_id, source, cents, basis, url, fetched_at) VALUES (?, 'tcgplayer', 100, 'x', 'https://www.tcgplayer.com/product/6096/magic-exodus-wood-elves', ?)").run(id, at("14:01"));
    expect(names()).toEqual(["Wood Elves"]);
    getDb().prepare("UPDATE cards SET name = 'Wood Elves No Kids' WHERE id = ?").run(id);
    expect(names()).toEqual([]);
  });
  it("a wish that three phones typed stays off unless it is a card", () => {
    table("Pulls", "B7");
    for (const q of ["karen smith pikachu", "no kids charizard", "black monkey", "charizard 400", "mike hunt topps chrome"]) ask(q, 6);
    // The kind may be said, in our own words.
    expect(board().wants.filter((w) => w.what !== "Pokémon cards")).toEqual([]);
  });
  it("asking for shows that do not exist costs one look and keeps nothing, and the shared answer stays", () => {
    table("Pulls", "B7", [["14:00", "Lugia"]]);
    const now = Date.parse(at("15:00")), first = boardAnswer(show.slug, now), kept = (globalThis as unknown as { __showswapBoards: Map<string, unknown> }).__showswapBoards, size = kept.size;
    for (let i = 0; i < 300; i++) expect(boardAnswer(i % 2 ? `x${i}` : show.slug.toUpperCase() + "?".repeat(i), now)).toBeNull();
    expect(kept.size).toBe(size);
    getDb().prepare("DELETE FROM show_cards").run();
    expect(boardAnswer(show.slug, now + 1000)).toBe(first);
  });
  it("is gone within seconds when the show was taken down", () => {
    const now = Date.parse(at("15:00"));
    expect(boardAnswer(show.slug, now)).not.toBeNull();
    getDb().prepare("UPDATE shows SET removed_at = ? WHERE id = ?").run(at("15:00"), show.id);
    expect(boardAnswer(show.slug, now + 16_000)).toBeNull();
  });
});

describe("what is sent", () => {
  it("has no value, no person and no name of a table in it", () => {
    const t = table("Vendorname", "B7", [["14:00", { name: "Lugia", market_cents: 123456 }]]);
    createWant(fan.id, { query: "lugia" });
    ask("lugia aquapolis", 3);
    const text = JSON.stringify(board());
    for (const secret of ["Vendorname", "Fan", "Org", "123456", "1234", "cents", "$", String(t.user.email), "asker", "user_id", "owner"]) expect(text, secret).not.toContain(secret);
  });
  it("is made once for every screen, and not again within seconds", () => {
    table("Pulls", "B7");
    const now = Date.parse(at("15:00")), first = boardAnswer(show.slug, now)!;
    getDb().prepare("DELETE FROM show_cards").run();
    expect(boardAnswer(show.slug, now + 14_000)).toBe(first);
    expect(JSON.parse(boardAnswer(show.slug, now + 16_000)!).cards).toBe(0);
    expect(boardAnswer("no-such-show", now)).toBeNull();
  });
});
