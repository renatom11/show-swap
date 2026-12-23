// What the picture of a day may say: only what happened, only what is theirs, and nothing about anybody else.
import { beforeEach, describe, expect, it } from "vitest";
import { drawPoster, drawPreview } from "@/lib/day-art/poster";
import { NO_CHOICES, choose, type Choices, type TableFacts, type WalkFacts } from "@/lib/day/facts";
import { dayWords } from "@/lib/day/words";
import { getDb } from "@/lib/db";
import type { User } from "@/lib/types";
import {
  DAY_TAKEN_DOWN, addCardsToCase, chosenDay, createCard, createShow, dayToShow, deleteAccount, getDay, getDayShare, publicDay, publicDayPicture, registerForShow, report,
  setShowHours, shareDay, startSet, stopSharingDay, updateProfile,
} from "./index";
import { putBack, takeDown } from "./reports";
import { freshDb, makeUser } from "./testkit";

const D1 = "2026-05-09", D2 = "2026-05-10";
/** Wall clock in Detroit (UTC-4 in May). */
const at = (day: string, time: string) => new Date(`${day}T${time}:00-04:00`).toISOString();
const LATER = at("2026-06-01", "12:00");

let organizer: User, vault: User, pulls: User, casey: User, sam: User;
let show: number, vaultReg: number, pullsReg: number;
const run = (sql: string, ...args: (string | number | null)[]) => Number(getDb().prepare(sql).run(...args).lastInsertRowid);
const card = (owner: User, name: string, more: Record<string, unknown> = {}, created = at("2026-01-01", "12:00")) => {
  const { id } = createCard(owner.id, { name, category: "Pokemon", intent: "sale_or_trade", ...more });
  run("UPDATE cards SET created_at = ? WHERE id = ?", created, id);
  return id;
};
function inCase(owner: User, name: string, more: Record<string, unknown> = {}): { card: number; entry: number } {
  const id = card(owner, name, more);
  addCardsToCase(owner.id, show, [id]);
  const { entry } = getDb().prepare("SELECT id AS entry FROM show_cards WHERE card_id = ?").get(id) as { entry: number };
  run("UPDATE show_cards SET added_at = ? WHERE id = ?", at("2026-05-01", "12:00"), entry);
  return { card: id, entry };
}
const stamp = (who: User, vendor: User, c: { card: number }, name: string, when: string, booth = "A1") =>
  run("INSERT INTO stamps (user_id, show_id, card_id, vendor_id, seen_at, show_name, vendor_name, booth, name) VALUES (?, ?, ?, ?, ?, 'Hall', 'whatever it was', ?, ?)", who.id, show, c.card, vendor.id, when, booth, name);
const hold = (who: User, entry: number, outcome: string, asked: string, done: string) =>
  run("INSERT INTO reservations (show_card_id, requester_id, status, outcome, created_at, updated_at, note) VALUES (?, ?, 'completed', ?, ?, ?, 'secret note')", entry, who.id, outcome, asked, done);
const handed = (o: { to: User; from: User; card: number; entry?: number; mine?: number; when: string; deal?: string; status?: string; name?: string; booth?: string }) =>
  run("INSERT INTO handovers (from_id, to_id, card_id, new_card_id, show_card_id, show_id, deal, status, title, booth, from_name, sold_at, done_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'x', ?, ?, ?, ?, ?)",
    o.from.id, o.to.id, o.card, o.mine ?? null, o.entry ?? null, show, o.deal ?? "", o.status ?? "done", o.booth ?? "", o.name ?? "", o.when, o.when, o.when);
const walk = (o: { side?: "walk" | "table"; day?: string } = {}, who = casey) => getDay(who.id, show, o, LATER)?.facts as WalkFacts | undefined;
const table = (o: { day?: string } = {}) => getDay(vault.id, show, { side: "table", ...o }, LATER)?.facts as TableFacts;
const headline = (f: WalkFacts | TableFacts) => dayWords(f).headline;

beforeEach(() => {
  freshDb();
  organizer = makeUser("Olive Organizer"); vault = makeUser("Vintage Vault"); pulls = makeUser("Paldea Pulls"); casey = makeUser("Casey Collector"); sam = makeUser("Sam Secret");
  show = createShow(organizer.id, { name: "Hall Show", starts_on: D1, ends_on: D2, timezone: "America/Detroit" }).id;
  vaultReg = registerForShow(vault.id, show, "A1").id;
  pullsReg = registerForShow(pulls.id, show, "B2").id;
});

describe("cards that came home", () => {
  it("are told with the vendor's table, and only on their own day", () => {
    const lugia = inCase(vault, "Lugia"), mew = inCase(pulls, "Mew");
    hold(casey, lugia.entry, "sold", at("2026-05-07", "20:00"), at(D1, "11:00"));
    handed({ to: casey, from: pulls, card: mew.card, entry: mew.entry, when: at(D2, "10:00") });
    expect(walk({ day: D1 })!.cards).toMatchObject([{ name: "Lugia", via: "hold", from: "Vintage Vault", booth: "A1", came_for: true }]);
    expect(headline(walk({ day: D1 })!)).toBe("Came for the Lugia. Went home with it.");
    expect(walk({ day: D2 })!.cards).toMatchObject([{ name: "Mew", via: "table", from: "Paldea Pulls", booth: "B2", came_for: false }]);
    expect(headline(walk({ day: D2 })!)).toBe("The Mew came home.");
    expect(walk({ day: "" })!.cards.map((c) => c.name)).toEqual(["Lugia", "Mew"]);
  });
  it("are not claimed when the vendor said something else, or nothing", () => {
    for (const [name, outcome] of [["Lugia", "available"], ["Mew", ""]]) hold(casey, inCase(vault, name).entry, outcome, at(D1, "10:00"), at(D1, "11:00"));
    const f = walk({ day: D1 })!;
    expect(f.cards).toEqual([]);
    // They came for the Lugia, so they were at the table. The other hold proves nothing.
    expect(f.walks.flatMap((w) => w.stops.map((s) => s.booth))).toEqual(["A1"]);
  });
  it("count once when the hold was also handed over by code, and not at all once that was undone", () => {
    const lugia = inCase(vault, "Lugia"), mew = inCase(vault, "Mew");
    const r = hold(casey, lugia.entry, "sold", at(D1, "10:00"), at(D1, "11:00"));
    handed({ to: casey, from: vault, card: lugia.card, entry: lugia.entry, when: at(D1, "11:01"), deal: `r:${r}` });
    handed({ to: casey, from: vault, card: mew.card, entry: mew.entry, when: at(D1, "11:02"), status: "back" });
    expect(walk({ day: D1 })!.cards.map((c) => c.name)).toEqual(["Lugia"]);
    run("UPDATE handovers SET status = 'back'");
    expect(walk({ day: D1 })).toBeUndefined();
  });
  it("were not 'come for' when they were asked for in the hall", () => {
    setShowHours(organizer.id, show, [{ opens: 600, closes: 960 }, { opens: 600, closes: 960 }]);
    const [a, b] = [inCase(vault, "Lugia"), inCase(vault, "Mew")];
    hold(casey, a.entry, "sold", at(D1, "09:30"), at(D1, "11:00"));
    hold(casey, b.entry, "sold", at(D1, "10:30"), at(D1, "11:00"));
    expect(walk({ day: D1 })!.cards.map((c) => [c.name, c.came_for])).toEqual([["Lugia", true], ["Mew", false]]);
  });
  it("say how many people a trade or a lot took, and never who", () => {
    const lugia = inCase(vault, "Lugia"), gengar = inCase(pulls, "Gengar");
    const loop = run("INSERT INTO loops (show_id, key, size, status, host_vendor_id, expires_at, created_at, updated_at) VALUES (?, 'k', 3, 'done', ?, '', '', ?)", show, vaultReg, at(D1, "13:00"));
    run("INSERT INTO loop_legs (loop_id, pos, giver_id, receiver_id, card_id, from_case, show_card_id, title) VALUES (?, 0, ?, ?, ?, 1, ?, 'Lugia')", loop, vault.id, casey.id, lugia.card, lugia.entry);
    const theirs = card(casey, "Typhlosion");
    run("INSERT INTO loop_legs (loop_id, pos, giver_id, receiver_id, card_id, from_case, title) VALUES (?, 1, ?, ?, ?, 0, 'Typhlosion')", loop, casey.id, sam.id, theirs);
    const lot = run("INSERT INTO lots (show_vendor_id, name, created_at, updated_at) VALUES (?, 'Fossil lot', '', '')", pullsReg);
    const split = run("INSERT INTO lot_splits (lot_id, size, status, expires_at, created_at, updated_at) VALUES (?, 4, 'done', '', '', '')", lot);
    run("INSERT INTO lot_holds (reservation_id, split_id) VALUES (?, ?)", hold(casey, gengar.entry, "sold", at(D1, "10:00"), at(D1, "12:00")), split);
    const f = walk({ day: D1 })!;
    expect(f.cards.map((c) => [c.name, c.via, c.people])).toEqual([["Lugia", "loop", 3], ["Gengar", "lot", 4]]);
    expect(dayWords(f)).toMatchObject({ headline: "It took three people to bring the Lugia home.", lines: ["Four people shared one lot. The Gengar came home.", "From booth B2 to booth A1."] });
    expect(JSON.stringify(f)).not.toContain("Sam");
    // The other person in it got the Typhlosion, from somebody without a table.
    const other = walk({ day: D1 }, sam)!;
    expect(other.cards).toMatchObject([{ name: "Typhlosion", from: "", booth: "" }]);
    expect(JSON.stringify(other)).not.toContain("Casey");
  });
  it("say what a card was traded for only one for one, and only when it was brought along", () => {
    const umbreon = inCase(pulls, "Umbreon"), mine = card(casey, "Typhlosion");
    const thread = run("INSERT INTO threads (starter_id, vendor_id, show_id) VALUES (?, ?, ?)", casey.id, pulls.id, show);
    const trade = run("INSERT INTO trades (thread_id, show_id, attendee_id, vendor_id, proposer_id, status, updated_at) VALUES (?, ?, ?, ?, ?, 'completed', ?)", thread, show, casey.id, pulls.id, casey.id, at(D1, "12:00"));
    run("INSERT INTO trade_cards (trade_id, side, card_id, show_card_id, name) VALUES (?, 'vendor', ?, ?, 'Umbreon')", trade, umbreon.card, umbreon.entry);
    run("INSERT INTO trade_cards (trade_id, side, card_id, name) VALUES (?, 'attendee', ?, 'Typhlosion')", trade, mine);
    expect(headline(walk({ day: D1 })!)).toBe("Walked in with the Typhlosion. Walked out with the Umbreon.");
    run("UPDATE cards SET created_at = ? WHERE id = ?", at(D1, "10:30"), mine);
    expect(headline(walk({ day: D1 })!)).toBe("The Umbreon came home.");
    run("UPDATE cards SET created_at = '2026-01-01' WHERE id = ?", mine);
    run("INSERT INTO trade_cards (trade_id, side, name) VALUES (?, 'attendee', 'Mew')", trade);
    expect(walk({ day: D1 })!.cards[0].gave).toBe("");
  });
  it("marked in the days after count for the show, and not for its last day", () => {
    const lugia = inCase(vault, "Lugia"), mew = inCase(vault, "Mew");
    hold(casey, lugia.entry, "sold", at(D1, "10:00"), at("2026-05-12", "09:00"));
    hold(casey, mew.entry, "sold", at(D1, "10:00"), at("2026-05-20", "09:00"));
    expect(getDay(casey.id, show, {}, LATER)!.days).toEqual([{ day: "", label: "The whole show" }]);
    expect(walk()!.cards.map((c) => c.name)).toEqual(["Lugia"]);
  });
});

describe("the walk", () => {
  it("joins the booths in the order they were at them, by the clock in the hall", () => {
    const pc = inCase(vault, "Lugia", { intent: "pc" }), mew = inCase(pulls, "Mew");
    stamp(casey, vault, pc, "Lugia", at(D1, "14:00"));
    run("INSERT INTO walk_cards (user_id, show_card_id, done_at) VALUES (?, ?, ?)", casey.id, mew.entry, at(D1, "11:00"));
    // Eleven at night in Detroit is the next day in London.
    stamp(casey, pulls, mew, "Mew", at(D2, "23:30"));
    expect(walk({ day: D1 })!.walks[0].stops.map((s) => s.booth)).toEqual(["B2", "A1"]);
    expect(walk({ day: D2 })!.walks[0].stops.map((s) => s.booth)).toEqual(["B2"]);
    expect(walk({ day: "" })!.walks).toHaveLength(2);
    expect(getDay(casey.id, show, {}, LATER)!.days.map((d) => d.label)).toEqual(["Saturday", "Sunday", "The whole show"]);
  });
  it("does not take a deal closed later for a second visit, a saved card for a visit, or a vendor's own table for a stop", () => {
    const lugia = inCase(vault, "Lugia"), mew = inCase(pulls, "Mew");
    stamp(casey, vault, lugia, "Lugia", at(D1, "11:00"));
    stamp(casey, pulls, mew, "Mew", at(D1, "12:00"));
    hold(casey, lugia.entry, "sold", at(D1, "11:00"), at(D1, "16:00"));
    expect(walk({ day: D1 })!.walks[0].stops.map((s) => s.booth)).toEqual(["A1", "B2"]);
    run("INSERT INTO walk_cards (user_id, show_card_id, saved_at) VALUES (?, ?, ?)", sam.id, mew.entry, at(D1, "11:00"));
    expect(walk({}, sam)).toBeUndefined();
    stamp(vault, vault, lugia, "Lugia", at(D1, "11:00"));
    expect(getDay(vault.id, show, { side: "walk", day: D1 }, LATER)!.facts).toMatchObject({ walks: [] });
  });
  it("has a quiet day too", () => {
    const pc = inCase(vault, "Lugia", { intent: "pc" });
    stamp(casey, vault, pc, "Lugia", at(D1, "11:00"));
    expect(headline(walk({ day: D1 })!)).toBe("Stood in front of the Lugia. It isn’t for sale. That’s the point.");
    run("INSERT INTO walk_cards (user_id, show_card_id, saved_at) VALUES (?, ?, ?)", casey.id, pc.entry, at("2026-05-08", "20:00"));
    expect(headline(walk({ day: D1 })!)).toBe("Came for one card and stood in front of it.");
  });
  it("is nothing without anything known, before the show, and for a show that is not there", () => {
    expect(getDay(casey.id, show, {}, LATER)).toBeNull();
    hold(casey, inCase(vault, "Lugia").entry, "sold", at("2026-04-01", "10:00"), at("2026-04-02", "10:00"));
    expect(getDay(casey.id, show, {}, at("2026-05-01", "10:00"))).toBeNull();
    expect(getDay(casey.id, show, {}, LATER)).toBeNull();
    expect(() => getDay(casey.id, 999, {}, LATER)).toThrow("Show not found");
  });
  it("names the card of a second look, and not who asked", () => {
    const c = inCase(vault, "Lugia");
    const q = run("INSERT INTO eyes_requests (show_id, show_card_id, vendor_id, asker_id, name, title, question, day, status, created_at, updated_at) VALUES (?, ?, ?, ?, 'Lugia', 'Lugia', 'is it Sam''s', ?, 'answered', '', '')", show, c.entry, vault.id, sam.id, D1);
    run("INSERT INTO eyes_answers (request_id, by_id, role, note, created_at) VALUES (?, ?, 'looker', 'private words', ?)", q, casey.id, at(D1, "12:00"));
    const f = walk({ day: D1 })!;
    expect(headline(f)).toBe("Looked at the Lugia for somebody who couldn’t be there.");
    expect(JSON.stringify(f)).not.toMatch(/Sam|private|is it/);
  });
});

describe("sets", () => {
  const set = (n: number) => ({ set_name: "Base Set", card_number: `${n}/102`, year: 1999 });
  function gain(name: string, n: number, when: string): void {
    const c = inCase(vault, name, set(n));
    handed({ to: casey, from: vault, card: c.card, entry: c.entry, mine: card(casey, name, set(n), when), when });
  }
  beforeEach(() => { for (let n = 1; n <= 5; n++) card(casey, `Card ${n}`, set(n)); });
  const chase = () => startSet(casey.id, (getDb().prepare("SELECT set_key AS k FROM card_slots WHERE set_key <> '' LIMIT 1").get() as { k: string }).k);

  it("count the pockets before and after, day by day", () => {
    gain("Beedrill", 17, at(D1, "11:00")); gain("Dragonair", 18, at(D1, "12:00")); gain("Onix", 56, at(D2, "12:00"));
    expect(walk({ day: D1 })!.sets).toEqual([]); // not a set they are building
    chase();
    expect(walk({ day: D1 })!.sets).toMatchObject([{ from: 5, to: 7, total: 102 }]);
    expect(walk({ day: D2 })!.sets).toMatchObject([{ from: 7, to: 8 }]);
    expect(walk({ day: "" })!.sets).toMatchObject([{ from: 5, to: 8 }]);
    expect(dayWords(walk({ day: D1 })!).lines[0] + headline(walk({ day: D1 })!)).toContain("5 before the doors opened, 7 after.");
  });
  it("are not fuller by a second copy, and lose what was traded away", () => {
    chase();
    gain("Card 1", 1, at(D1, "11:00"));
    expect(walk({ day: D1 })!.sets).toEqual([]);
    gain("Beedrill", 17, at(D1, "11:00")); gain("Dragonair", 18, at(D1, "12:00"));
    const gone = card(casey, "Traded", set(40));
    handed({ to: sam, from: casey, card: gone, when: at(D1, "13:00") });
    expect(walk({ day: D1 })!.sets).toMatchObject([{ from: 6, to: 7 }]);
  });
  it("say nothing for somebody who entered their collection afterwards", () => {
    chase();
    gain("Beedrill", 17, at(D1, "11:00"));
    getDb().prepare("UPDATE cards SET created_at = ? WHERE owner_id = ? AND name LIKE 'Card %'").run(at("2026-05-20", "10:00"), casey.id);
    expect(walk({ day: D1 })!.sets).toEqual([]);
  });
  it("disappear with a card that is left off, so that they do not give it away", () => {
    chase();
    gain("Beedrill", 17, at(D1, "11:00")); gain("Dragonair", 18, at(D1, "12:00"));
    const f = walk({ day: D1 })!;
    expect((choose(f, { off: [f.cards[0].id], me: false }, "") as WalkFacts).sets).toEqual([]);
    expect((choose(f, NO_CHOICES, "") as WalkFacts).sets).toHaveLength(1);
  });
});

describe("how many shows", () => {
  it("counts those they did something at, up to this one", () => {
    const before = createShow(organizer.id, { name: "Earlier", starts_on: "2026-02-01", timezone: "America/Detroit" }).id;
    const later = createShow(organizer.id, { name: "Later", starts_on: "2026-05-30", timezone: "America/Detroit" }).id;
    const c = inCase(vault, "Lugia");
    stamp(casey, vault, c, "Lugia", at(D1, "11:00"));
    expect(walk()!.nth).toBe(1);
    for (const id of [before, later]) run("INSERT INTO walks (user_id, show_id, here, day, updated_at) VALUES (?, ?, '@', '2026-02-01', '')", casey.id, id);
    expect(walk()!.nth).toBe(2);
  });
});

describe("the vendor's side", () => {
  it("counts cards on the table and people at it, and stays silent below three", () => {
    const lugia = inCase(vault, "Lugia", { intent: "pc" }), mew = inCase(vault, "Mew");
    inCase(vault, "At home");
    run("UPDATE show_cards SET location = 'off_site' WHERE id = (SELECT MAX(id) FROM show_cards)");
    const people = [casey, sam, makeUser("Three")];
    stamp(people[0], vault, lugia, "Lugia", at(D1, "11:00")); stamp(people[1], vault, lugia, "Lugia", at(D1, "11:00"));
    stamp(vault, vault, lugia, "Lugia", at(D1, "11:00")); // themselves
    expect(table({ day: D1 })).toMatchObject({ cards: 2, people: 0, top: null, booth: "A1" });
    expect(headline(table({ day: D1 }))).toBe("2 cards on the table at booth A1.");
    stamp(people[2], vault, lugia, "Lugia", at(D1, "11:00"));
    expect(dayWords(table({ day: D1 }))).toEqual({ headline: "3 people came to see the Lugia.", lines: ["2 cards on the table at booth A1."] });
    expect(table({ day: D2 }).top).toBeNull();
    run("UPDATE show_cards SET status = 'sold', updated_at = ? WHERE id = ?", at(D1, "15:00"), mew.entry);
    expect(table({ day: D1 })).toMatchObject({ cards: 2, went_count: 1, went: [{ name: "Mew" }] });
    expect(table({ day: D2 })).toMatchObject({ cards: 1, went_count: 0 });
    expect(JSON.stringify(table({ day: D1 }))).not.toMatch(/Casey|Sam|Three/);
  });
  it("is for somebody with a table, and not one that was taken down", () => {
    expect(getDay(casey.id, show, { side: "table" }, LATER)).toBeNull();
    inCase(vault, "Mew");
    expect(table()).toBeTruthy();
    run("UPDATE show_vendors SET removed_at = 'x' WHERE id = ?", vaultReg);
    expect(getDay(vault.id, show, { side: "table" }, LATER)).toBeNull();
  });
});

describe("what never gets on it", () => {
  /** Every word and number on both pictures and in the facts. The letters are outlines, so the words are looked for where they come from. */
  const everything = (f: WalkFacts | TableFacts) => JSON.stringify([f, dayWords(f)]) + drawPoster(f).slice(0, 400) + drawPreview(f).slice(0, 400);

  it("is any amount, wherever somebody typed it", () => {
    updateProfile(vault.id, { name: "Vintage Vault $5 bin" });
    const c = inCase(vault, "Lugia $400 obo", { price_cents: 123456, market_cents: 98765, notes: "paid 350", set_name: "Neo 25 USD" });
    hold(casey, c.entry, "sold", at("2026-05-01", "10:00"), at(D1, "11:00"));
    stamp(casey, vault, c, "Mew €20", at(D1, "11:00"));
    expect(walk({ day: D1 })!.cards[0]).toMatchObject({ name: "Lugia obo", set_name: "Neo", from: "Vintage Vault bin" });
    expect(everything(walk({ day: D1 })!)).not.toMatch(/[$€£]|400|1234|987|350|USD|paid|cents|secret/);
    run("UPDATE show_cards SET status = 'sold', updated_at = ? WHERE id = ?", at(D1, "15:00"), c.entry);
    expect(everything(table({ day: D1 }))).not.toMatch(/[$€£]|400|1234|987|350|USD|paid|cents/);
  });
  it("is a person without a table, or a vendor whose table is not public", () => {
    const c = inCase(vault, "Lugia"), own = card(sam, "Mew");
    handed({ to: casey, from: sam, card: own, when: at(D1, "12:00"), name: "" });
    handed({ to: casey, from: vault, card: c.card, entry: c.entry, when: at(D1, "13:00"), name: "Vintage Vault", booth: "A1" });
    expect(everything(walk({ day: D1 })!)).not.toContain("Sam");
    run("UPDATE show_vendors SET removed_at = 'x' WHERE id = ?", vaultReg);
    const f = walk({ day: D1 })!;
    expect(f.cards).toHaveLength(2);
    expect(everything(f)).not.toMatch(/Vault|A1/);
  });
  it("is what they left off, in any of its forms", () => {
    const a = inCase(vault, "Lugia"), b = inCase(pulls, "Mew");
    hold(casey, a.entry, "sold", at("2026-05-01", "10:00"), at(D1, "11:00"));
    stamp(casey, pulls, b, "Mew", at(D1, "12:00"), "B2");
    const f = walk({ day: D1 })!;
    const without = (off: string[], me = false) => everything(chosenDay(casey.id, f, { off, me }) as WalkFacts);
    expect(without([f.cards[0].id])).not.toContain("Lugia");
    expect(without(["cards"])).not.toContain("Lugia");
    expect(without(["stamps"])).not.toContain("Mew");
    expect(without(["vendors"])).not.toMatch(/Vault|Pulls/);
    expect(without(["line"])).not.toContain('"stops":[{');
    expect(without([])).not.toContain("Casey");
    expect(without([], true)).toContain("Casey Collector");
    expect(without(["nth"])).toContain('"nth":0');
  });
});

describe("the link", () => {
  const share = (choices: Partial<Choices> = {}, picture: Uint8Array | null = null) => shareDay(casey.id, show, { side: "walk", day: D1, choices: { off: [], me: false, ...choices }, picture }, LATER).token;
  /** The smallest JPEG our reader takes: a frame, a scan, an end. */
  const jpeg = (w: number, h: number) => new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0, 11, 8, h >> 8, h & 255, w >> 8, w & 255, 1, 1, 0x11, 0, 0xff, 0xda, 0, 8, 1, 1, 0, 0, 63, 0, 1, 2, 3, 0xff, 0xd9]);
  let c: { card: number; entry: number };
  beforeEach(() => {
    c = inCase(vault, "Lugia");
    hold(casey, c.entry, "sold", at("2026-05-01", "10:00"), at(D1, "11:00"));
  });

  it("does not exist until they make it, and is gone for good when they switch it off", () => {
    expect(getDayShare(casey.id, show, "walk", D1)).toBeNull();
    const token = share();
    expect(token).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(publicDay(token)).toMatchObject({ own: null, facts: { person: "", cards: [{ name: "Lugia", from: "Vintage Vault" }] } });
    expect(publicDay(token, casey.id)!.own).toEqual({ side: "walk", day: D1 });
    expect(share({ off: ["vendors"] })).toBe(token); // put right, same address
    expect(publicDay(token)!.facts).toMatchObject({ cards: [{ from: "" }] });
    stopSharingDay(sam.id, show, "walk", D1);
    expect(publicDay(token)).not.toBeNull();
    stopSharingDay(casey.id, show, "walk", D1);
    expect(publicDay(token)).toBeNull();
    expect(share()).not.toBe(token);
    for (const bad of ["", "x", "'; --", token.slice(1), token.toLowerCase() + "a"]) expect(publicDay(bad)).toBeNull();
  });
  it("shows what was ticked then, whatever happens later", () => {
    const token = share({ off: ["vendors"] });
    stamp(casey, vault, c, "Secret Mew", at(D1, "12:00"));
    updateProfile(casey.id, { name: "New Name" });
    expect(JSON.stringify(publicDay(token)!.facts)).not.toMatch(/Mew|New Name|Casey/);
    const row = getDb().prepare("SELECT doc FROM day_shares").get() as { doc: string };
    expect(row.doc).not.toMatch(/Vault|Casey|secret/);
  });
  it("forgets a vendor who leaves, and follows one who changes their name", () => {
    const token = share();
    updateProfile(vault.id, { name: "Vault & Co" });
    expect(publicDay(token)!.facts).toMatchObject({ cards: [{ from: "Vault & Co" }] });
    deleteAccount(vault.id, "password1");
    const page = publicDay(token);
    if (page) expect(JSON.stringify(page.facts)).not.toContain("Vault");
  });
  it("goes with its person, its show and its table", () => {
    const token = share();
    run("INSERT INTO accounts_off (user_id, why, note, at) VALUES (?, 'paused', '', '')", casey.id);
    expect(publicDay(token)).toBeNull();
    expect(() => share()).toThrow("Your account is paused");
    run("DELETE FROM accounts_off");
    run("UPDATE shows SET removed_at = 'x' WHERE id = ?", show);
    expect(publicDay(token)).toBeNull();
    run("UPDATE shows SET removed_at = '' WHERE id = ?", show);
    const mine = shareDay(vault.id, show, { side: "table", day: D1 }, LATER).token;
    expect(publicDay(mine)?.facts.side).toBe("table");
    run("UPDATE show_vendors SET removed_at = 'x' WHERE id = ?", vaultReg);
    expect(publicDay(mine)).toBeNull();
    deleteAccount(casey.id, "password1");
    expect(publicDay(token)).toBeNull();
    expect(getDb().prepare("SELECT COUNT(*) AS n FROM day_shares WHERE user_id = ?").get(casey.id)).toEqual({ n: 0 });
  });
  it("can be reported, taken down and put back, and not dodged by switching it off", () => {
    const token = share();
    const { id } = publicDay(token)!;
    report(sam.id, "day", id, "rude");
    expect(() => report(casey.id, "day", id)).toThrow("That is your own");
    takeDown("day", id, casey.id, { title: "A day at Hall Show", where: "", text: "" });
    expect(publicDay(token)).toBeNull();
    stopSharingDay(casey.id, show, "walk", D1);
    expect(() => share()).toThrow(DAY_TAKEN_DOWN);
    expect(getDayShare(casey.id, show, "walk", D1)!.removed).toBe(true);
    putBack("day", id, casey.id, { title: "", where: "", text: "" });
    expect(publicDay(token)).not.toBeNull();
  });
  it("takes a preview picture of one size and kind only", () => {
    const token = share({}, jpeg(1200, 630));
    expect(publicDayPicture(token)![0]).toBe(0xff);
    expect(publicDay(token)!.picture).toBe(true);
    expect(() => share({}, jpeg(1200, 1200))).toThrow("wrong size");
    expect(() => share({}, new TextEncoder().encode("<svg onload=alert(1)>"))).toThrow("not a JPEG");
    share(); // without one the old one goes: it would show what is not ticked any more
    expect(publicDayPicture(token)).toBeNull();
  });
  it("needs something on it, a day that is theirs, and clean ticks", () => {
    expect(() => share({ off: ["cards", "line"] })).toThrow("Leave at least one thing ticked");
    expect(() => shareDay(casey.id, show, { side: "walk", day: "2026-05-11" }, LATER)).toThrow("nothing to share");
    expect(() => shareDay(sam.id, show, { side: "walk", day: D1 }, LATER)).toThrow("nothing to share");
    expect(() => shareDay(casey.id, show, { side: "table", day: D1 }, LATER)).toThrow("nothing to share");
    share({ off: ["<script>", 5, "nth"] as string[] });
    expect(getDayShare(casey.id, show, "walk", D1)!.choices).toEqual({ off: ["nth"], me: false });
  });
});

describe("when it turns up", () => {
  it("waits for the doors to close, or for the evening", () => {
    const c = inCase(vault, "Lugia");
    hold(casey, c.entry, "sold", at("2026-05-01", "10:00"), at(D1, "11:00"));
    expect(dayToShow(casey.id, show, at(D1, "12:00"))).toBeNull();
    expect(getDay(casey.id, show, {}, at(D1, "12:00"))).toMatchObject({ open: true, day: D1 });
    expect(dayToShow(casey.id, show, at(D1, "18:00"))).toEqual({ side: "walk", day: D1 });
    setShowHours(organizer.id, show, [{ opens: 600, closes: 900 }, { opens: 600, closes: 900 }]);
    expect(dayToShow(casey.id, show, at(D1, "14:59"))).toBeNull();
    expect(dayToShow(casey.id, show, at(D1, "15:01"))).toEqual({ side: "walk", day: D1 });
    // The next morning it is still about Saturday.
    expect(dayToShow(casey.id, show, at(D2, "09:00"))).toEqual({ side: "walk", day: D1 });
    expect(dayToShow(vault.id, show, at(D1, "15:01"))).toEqual({ side: "table", day: D1 });
    expect(dayToShow(sam.id, show, at(D1, "18:00"))).toBeNull();
  });
});
