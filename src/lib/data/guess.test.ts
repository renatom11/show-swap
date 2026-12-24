import { beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "@/lib/db";
import { todayIso } from "@/lib/format";
import type { Guess } from "@/lib/guess/eye";
import type { User } from "@/lib/types";
import { sweepPastShows } from "./after-show";
import {
  GUESS_CAPS, MAX_COVERED, addCardsToCase, answerTo, blockPerson, coverSlab, coveredCards, createCard, createShow, deleteAccount, deleteCard, eyeOf, getCase, getRegistration, getShow, giveGuess, guessDesk, guessTables, keepGuesses,
  leaveShow, registerForShow, removeFromCase, setLocation, setStatus, slabsToGuess, tableToGuess, uncoverSlab, updateCard,
} from "./index";
import { readCovers } from "./covers";
import { freshDb, makeUser } from "./testkit";

let vendor: User, showId: number;
const show = () => getShow(showId)!, reg = () => getRegistration(vendor.id, showId)!;
const guest = { id: null, guest: true };
let n = 0;
const slab = (grade = "8", over: object = {}) => {
  const card = createCard(vendor.id, { name: "Charizard", set_name: "Base Set", card_number: "4/102", grader: "PSA", grade, ...over });
  addCardsToCase(vendor.id, showId, [card.id]);
  return getCase(reg().id).find((e) => e.id === card.id)!.show_card_id;
};
const keyOf = (id: number) => readCovers(reg().covers).find((c) => c.show_card_id === id)!.key;
const say = (id: number, guess: number, who: { id: number | null; guest: boolean } = guest, mine: Guess[] = [], tap = `tap-${++n}-000`) => giveGuess(who, show(), { table: reg().id, key: keyOf(id), guess, tap }, mine);
const said = () => JSON.parse((getDb().prepare("SELECT said FROM guess_tables WHERE show_vendor_id = ?").get(reg().id) as { said: string } | undefined)?.said ?? "{}");

beforeEach(() => {
  freshDb();
  vendor = makeUser("Vendor");
  showId = createShow(vendor.id, { name: "Hall", starts_on: todayIso(), ends_on: todayIso(), timezone: "UTC" }).id;
  registerForShow(vendor.id, showId, "A1");
});

describe("covering a label", () => {
  it("is one tap, for a few slabs, and the same key again later", () => {
    const ids = Array.from({ length: MAX_COVERED + 1 }, () => slab());
    for (const id of ids.slice(0, MAX_COVERED)) coverSlab(vendor.id, id);
    coverSlab(vendor.id, ids[0]);
    expect(coveredCards(reg()).size).toBe(MAX_COVERED);
    expect(() => coverSlab(vendor.id, ids[MAX_COVERED])).toThrow(/enough/);
    const key = keyOf(ids[0]);
    uncoverSlab(vendor.id, ids[0]);
    coverSlab(vendor.id, ids[MAX_COVERED]);
    expect(slabsToGuessKeys()).not.toContain(key);
    uncoverSlab(vendor.id, ids[1]);
    coverSlab(vendor.id, ids[0]);
    expect(keyOf(ids[0])).toBe(key);
  });
  const slabsToGuessKeys = () => tableToGuess(show(), reg().id, null)!.slabs.map((s) => s.key);
  it("is not for a raw card, one nobody could guess, a personal one, one on hold or put away, or somebody else's", () => {
    const raw = slab("", { grader: "", condition: "NM" }), auth = slab("Authentic"), pc = slab("9", { intent: "pc" }), away = slab(), held = slab();
    setLocation(vendor.id, away, "behind_case");
    setStatus(vendor.id, held, "reserved");
    for (const id of [raw, auth, pc, away, held]) expect(() => coverSlab(vendor.id, id)).toThrow();
    expect(() => coverSlab(makeUser("Other").id, slab())).toThrow(/another vendor/);
    expect(guessDesk(vendor.id, show())!.can).toHaveLength(1);
  });
  it("ends by itself when the slab is sold, held, put away or gone, and its place is free again", () => {
    const ids = [slab(), slab(), slab()];
    for (const id of ids) coverSlab(vendor.id, id);
    const open = () => tableToGuess(show(), reg().id, null)!.slabs.length;
    setStatus(vendor.id, ids[0], "reserved");
    expect(open()).toBe(2);
    expect(guessDesk(vendor.id, show())!.covered.find((c) => c.show_card_id === ids[0])!.not).toMatch(/on hold/);
    setStatus(vendor.id, ids[0], "available");
    expect(open()).toBe(3);
    setStatus(vendor.id, ids[0], "sold");
    setLocation(vendor.id, ids[1], "off_site");
    expect(open()).toBe(1);
    coverSlab(vendor.id, slab());
    removeFromCase(vendor.id, ids[2]);
    expect(open()).toBe(1);
    expect(readCovers(reg().covers).some((c) => c.show_card_id === ids[2])).toBe(false);
  });
  it("goes with its card, its table and its account", () => {
    const id = slab(), other = makeUser("Other");
    coverSlab(vendor.id, id);
    say(id, 9);
    const card = getCase(reg().id)[0].id;
    keepGuesses(other.id, [say(id, 9, { id: other.id, guest: false })]);
    deleteAccount(other.id, "password1");
    expect(eyeOf(other.id)).toEqual([]);
    deleteCard(vendor.id, card);
    expect(reg().covers).toBe("");
    leaveShow(vendor.id, showId);
    expect(getDb().prepare("SELECT COUNT(*) AS n FROM guess_tables").get()).toEqual({ n: 0 });
  });
});

describe("a guess", () => {
  it("is answered at once, counted once, and final", () => {
    const id = slab("8");
    coverSlab(vendor.id, id);
    const first = say(id, 9, guest, [], "tap-same-1");
    expect(answerTo(first)).toEqual({ key: keyOf(id), label: "PSA 8", said: 9, off: "A grade too high.", others: null });
    // The answer got lost on the way: the phone sends it again.
    expect(say(id, 9, guest, [], "tap-same-1").counted).toBe(true);
    // Another grade afterwards.
    expect(say(id, 8, guest, [first]).guess).toBe(9);
    expect(said()).toEqual({ [keyOf(id)]: { 9: 1 } });
  });
  it("shows how others guessed from three of them on, without the reader", () => {
    const id = slab("8");
    coverSlab(vendor.id, id);
    for (const g of [7, 9]) say(id, g);
    expect(answerTo(say(id, 8)).others).toBeNull();
    const mine = say(id, 10);
    expect(answerTo(mine).others).toMatchObject({ people: 3, words: "Three others guessed this one, from 7 to 9." });
  });
  it("writes two rows at most", () => {
    const id = slab(), person = makeUser("Person");
    coverSlab(vendor.id, id);
    say(id, 8);
    const changes = () => (getDb().prepare("SELECT total_changes() AS n").get() as { n: number }).n, before = changes();
    keepGuesses(person.id, [say(id, 9, { id: person.id, guest: false })]);
    expect(changes() - before).toBe(2);
    say(id, 9);
    expect(changes() - before).toBe(3);
  });
  it("does not count the vendor, somebody they blocked, or one that came after the note was off", () => {
    const id = slab(), blocked = makeUser("Blocked");
    coverSlab(vendor.id, id);
    expect(() => say(id, 8, { id: vendor.id, guest: false })).toThrow(/your own slab/);
    expect(tableToGuess(show(), reg().id, vendor.id)!.own).toBe(true);
    blockPerson(vendor.id, blocked.id);
    expect(say(id, 8, { id: blocked.id, guest: false })).toMatchObject({ grade: 8, counted: false });
    uncoverSlab(vendor.id, id);
    expect(say(id, 8)).toMatchObject({ grade: 8, counted: false });
    expect(said()).toEqual({});
    getDb().prepare("UPDATE show_vendors SET removed_at = 'x' WHERE id = ?").run(reg().id);
    expect(tableToGuess(show(), reg().id, null)).toBeNull();
    expect(() => say(id, 8)).toThrow(/not there/);
  });
  it("keeps a script from writing", () => {
    // Two hours on may be tomorrow.
    getDb().prepare("UPDATE shows SET ends_on = date(ends_on, '+1 day')").run();
    vi.useFakeTimers({ now: Date.now() + 2 * 3600_000 });
    const id = slab();
    coverSlab(vendor.id, id);
    for (let i = 0; i < GUESS_CAPS.table + 20; i++) expect(say(id, 9).grade).toBe(8);
    expect(said()[keyOf(id)]).toEqual({ 9: GUESS_CAPS.table });
    vi.useRealTimers();
  });
  it("takes a grade of that company only, and no other slab", () => {
    const id = slab();
    coverSlab(vendor.id, id);
    for (const g of [9.5, 0, 11, 8.25]) expect(() => say(id, g)).toThrow(/Pick one/);
    expect(() => giveGuess(guest, show(), { table: reg().id, key: "zzzzzzzz", guess: 8, tap: "t" }, [])).toThrow(/not there/);
  });
});

describe("before a guess", () => {
  it("sends the same for an 8 as for a 3, and nothing that leads to the label", () => {
    const id = slab("8", { name: "Charizard PSA 8 NM-MT", cert_number: "12345678", image_url: "https://example.com/slab.jpg", notes: "a strong 8" });
    coverSlab(vendor.id, id);
    const eight = JSON.stringify(tableToGuess(show(), reg().id, null));
    const card = getCase(reg().id)[0];
    updateCard(vendor.id, card.id, { ...card, name: "Charizard PSA 3 VG", grade: "3" });
    expect(JSON.stringify(tableToGuess(show(), reg().id, null))).toBe(eight);
    expect(Object.keys(JSON.parse(eight).slabs[0]).sort()).toEqual(["company", "key", "line", "name"]);
    expect(eight).not.toMatch(/12345678|slab\.jpg|strong|PSA 8/);
    expect(JSON.stringify(guessTables(show(), new Date(), true))).not.toMatch(/Charizard|"grade"|show_card/);
  });
  it("lists tables only while the show and its doors are open", () => {
    coverSlab(vendor.id, slab());
    expect(guessTables(show(), new Date(), true)).toHaveLength(1);
    expect(guessTables(show(), new Date(), false)).toEqual([]);
    const before = new Date(Date.now() - 3 * 86_400_000), after = new Date(Date.now() + 3 * 86_400_000);
    for (const at of [before, after]) {
      expect(guessTables(show(), at, true)).toEqual([]);
      expect(slabsToGuess(show(), reg(), at)).toBe(0);
      expect(tableToGuess(show(), reg().id, null, at)!.slabs).toEqual([]);
    }
  });
});

it("forgets the counts a week after the show, and keeps a person's own guesses", () => {
  const id = slab(), person = makeUser("Person");
  coverSlab(vendor.id, id);
  keepGuesses(person.id, [say(id, 9, { id: person.id, guest: false })]);
  sweepPastShows(new Date(Date.now() + 5 * 86_400_000));
  expect(said()).not.toEqual({});
  sweepPastShows(new Date(Date.now() + 10 * 86_400_000));
  expect(said()).toEqual({});
  expect(eyeOf(person.id)).toHaveLength(1);
});
it("lets a paused person guess for themselves, and does not count it", () => {
  const id = slab(), person = makeUser("Person");
  coverSlab(vendor.id, id);
  getDb().prepare("INSERT INTO accounts_off (user_id, why, at) VALUES (?, 'paused', 'x')").run(person.id);
  expect(say(id, 8, { id: person.id, guest: false })).toMatchObject({ grade: 8, counted: false });
  expect(said()).toEqual({});
});
