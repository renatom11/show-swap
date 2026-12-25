import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import type { Show, User } from "@/lib/types";
import {
  MAX_ASKS_PER_VISIT, NotAllowedError, addCardsToCase, answerAsk, askLabel, createShow, getCase, listNotifications, listWants, organizerAsks,
  parseAsk, pruneAsks, recordAsk, registerForShow, saveImport, setStatus, setWantPaused, tellMe, vendorAsks, watchedAsk,
} from "./index";
import { freshDb, imported, makeUser } from "./testkit";

const NOW = new Date("2026-06-06T15:00:00Z");
const DAY = 24 * 3600_000;
let organizer: User, vendor: User, rival: User;
let show: Show;
let visitors = 0;

const day = (offset: number) => new Date(Date.now() + offset * DAY).toISOString().slice(0, 10);
const mkShow = (over = {}) => createShow(organizer.id, { name: "Big Show", starts_on: "2026-06-06", ends_on: "2026-06-07", timezone: "UTC", ...over });
const cards = (owner: User, ...rows: Parameters<typeof imported>[0][]) =>
  saveImport(owner.id, "generic", rows.map((r, i) => imported({ dedupe_key: `${r.name}${r.set_name}${i}${visitors++}`, ...r }))).cardIds;
/** n new people, each asking one of the wordings. */
function ask(n: number, ...wordings: string[]) {
  for (let i = 0; i < n; i++) recordAsk({ showId: show.id, visit: `v${++visitors}`, q: wordings[i % wordings.length] }, NOW);
}
const rows = () => (getDb().prepare("SELECT key, found, category FROM show_asks ORDER BY key").all() as { key: string; found: number; category: string }[]);

beforeEach(() => {
  freshDb();
  organizer = makeUser("Organizer");
  vendor = makeUser("Vendor");
  rival = makeUser("Rival");
  show = mkShow();
  registerForShow(vendor.id, show.id, "A1");
  registerForShow(rival.id, show.id, "B2");
});

describe("parseAsk", () => {
  it("groups the ways of asking for the same card", () => {
    const keys = ["Charizard base", "base charizard", "CHARIZARD Base Set", "looking for a pokemon charizard base card please"].map((q) => parseAsk(q)?.key);
    expect(new Set(keys)).toEqual(new Set(["base charizard"]));
    expect(parseAsk("jordan psa10")?.key).toBe(parseAsk("psa 10 Jordan")?.key);
    expect(parseAsk("charizard base set 2")?.key).not.toBe("base charizard");
  });
  it("refuses what is not a card", () => {
    for (const q of [
      "", "me@mail.com", "@handle", "www.cards.com", "https://x.y/z", "visit mycards.shop now", "555 123 4567", "(555) 123-4567", "+44 20 7946 0958",
      "48012345", "psa 10", "pokemon", "wifi password", "where is the bathroom", "fuck charizard", "x".repeat(61),
      "one two three four five six seven eight nine",
    ]) expect(parseAsk(q), q).toBeNull();
    for (const q of ["C.J. Stroud", "Mr. Mime", "charizard 4/102 1999 psa 9", "Magic Johnson", "Ho-Oh", "michael jordan 1986 fleer 57"]) expect(parseAsk(q), q).not.toBeNull();
  });
  it("writes a label a person would write", () => {
    expect(askLabel("charizard base 4 102 psa 9")).toBe("Charizard Base 4/102 PSA 9");
  });
});

describe("recordAsk", () => {
  it("counts a person once, with whether a card was there", () => {
    const [id] = cards(vendor, { name: "Lugia", set_name: "Neo Genesis" });
    recordAsk({ showId: show.id, visit: "a", q: "lugia neo" }, NOW);
    recordAsk({ showId: show.id, visit: "a", q: "Neo Lugia" }, NOW);
    expect(rows()).toEqual([{ key: "lugia neo", found: 0, category: "" }]);
    addCardsToCase(vendor.id, show.id, [id]);
    recordAsk({ showId: show.id, visit: "a", q: "lugia neo" }, NOW);
    expect(rows()).toMatchObject([{ found: 1 }]);
  });
  it("treats typing further as the same question, and going wider as another", () => {
    const at = (min: number) => new Date(NOW.getTime() + min * 60_000);
    recordAsk({ showId: show.id, visit: "a", q: "lugia" }, at(0));
    recordAsk({ showId: show.id, visit: "a", q: "lugia neo gen" }, at(1));
    recordAsk({ showId: show.id, visit: "a", q: "lugia neo genesis" }, at(2));
    expect(rows().map((r) => r.key)).toEqual(["genesis lugia neo"]);
    recordAsk({ showId: show.id, visit: "a", q: "lugia" }, at(3));
    recordAsk({ showId: show.id, visit: "a", q: "lugia aquapolis" }, at(20));
    expect(rows()).toHaveLength(3);
  });
  it("leaves out the show's own people, past shows, unknown shows and empty visits", () => {
    for (const userId of [organizer.id, vendor.id]) expect(recordAsk({ showId: show.id, visit: "a", q: "lugia", userId }, NOW)).toBe(false);
    expect(recordAsk({ showId: show.id, visit: "a", q: "lugia" }, new Date("2026-06-09T00:00:00Z"))).toBe(false);
    expect(recordAsk({ showId: 999, visit: "a", q: "lugia" }, NOW)).toBe(false);
    expect(recordAsk({ showId: show.id, visit: "", q: "lugia" }, NOW)).toBe(false);
    expect(rows()).toEqual([]);
  });
  it("stores neither the cookie nor the account", () => {
    const fan = makeUser("Fan");
    recordAsk({ showId: show.id, visit: "secret-cookie", q: "lugia", userId: fan.id }, NOW);
    const [row] = getDb().prepare("SELECT * FROM show_asks").all() as Record<string, unknown>[];
    expect(Object.keys(row).sort()).toEqual(["asked_at", "asker", "category", "found", "key", "show_id", "words"]);
    expect(JSON.stringify(row)).not.toContain("secret-cookie");
  });
  it("stops at a limit per visitor", () => {
    for (let i = 0; i < MAX_ASKS_PER_VISIT + 5; i++) recordAsk({ showId: show.id, visit: "a", q: `player${String.fromCharCode(97 + (i % 26))}${i}x` }, NOW);
    expect(rows()).toHaveLength(MAX_ASKS_PER_VISIT);
  });
  it("made-up visits do not fill a show's ask log: the oldest go", () => {
    const ins = getDb().prepare("INSERT INTO show_asks (show_id,key,asker,words,category,found,asked_at) VALUES (?,?,?,?,?,?,?)");
    getDb().transaction(() => { for (let i = 0; i < 20000; i++) ins.run(show.id, "k" + (i % 60), "v" + Math.floor(i / 60), "k", "", 0, new Date(NOW.getTime() - 20000 + i).toISOString()); })();
    expect(recordAsk({ showId: show.id, visit: "realvisitor", q: "lugia aquapolis" }, NOW)).toBe(true);
    const kept = getDb().prepare("SELECT COUNT(*) AS n, SUM(key = 'k0' AND asker = 'v0') AS oldest, SUM(key NOT LIKE 'k%') AS theirs FROM show_asks").get();
    expect(kept).toEqual({ n: 19901, oldest: 0, theirs: 1 });
  });
  it("prunes a show's questions some time after it ends", () => {
    ask(3, "lugia");
    expect(pruneAsks(new Date("2026-08-01T00:00:00Z"))).toBe(0);
    expect(pruneAsks(new Date("2026-08-20T00:00:00Z"))).toBe(3);
  });
});

describe("vendorAsks", () => {
  it("is for vendors at the show", () => {
    expect(() => vendorAsks(makeUser().id, show.id, NOW)).toThrow(NotAllowedError);
    expect(() => vendorAsks(organizer.id, show.id, NOW)).toThrow(NotAllowedError);
  });
  it("shows nothing until three different people asked", () => {
    cards(vendor, { name: "Lugia" });
    ask(2, "lugia", "mcdavid");
    ask(1, "mcdavid");
    recordAsk({ showId: show.id, visit: "same", q: "gretzky" }, NOW);
    recordAsk({ showId: show.id, visit: "same", q: "gretzky" }, NOW);
    expect(vendorAsks(vendor.id, show.id, NOW)).toMatchObject({ people: 4, canAnswer: [], missing: [], have: [] });
    ask(1, "mcdavid");
    expect(vendorAsks(vendor.id, show.id, NOW).missing).toEqual([{ label: "McDavid", people: 3, today: 3, also: [], gone: false }]);
  });
  it("finds the card in the vendor's own collection, however people put it", () => {
    const [lugia] = cards(vendor, { name: "Lugia", set_name: "Neo Genesis", intent: "pc" });
    ask(2, "lugia neo genesis");
    ask(1, "neo genesis lugia 1st");
    ask(2, "lugia");
    const mine = vendorAsks(vendor.id, show.id, NOW);
    expect(mine.canAnswer).toMatchObject([{ label: "Lugia Neo Genesis", people: 4, also: [], cards: [{ card: { id: lugia }, show_card_id: null }] }]);
    // Somebody else's collection is nobody's business: the rival only learns that nobody has one.
    const theirs = vendorAsks(rival.id, show.id, NOW);
    expect(theirs.canAnswer).toEqual([]);
    expect(theirs.missing).toMatchObject([{ label: "Lugia", people: 5, also: ["Lugia Neo Genesis"] }]);
    expect(JSON.stringify(theirs)).not.toContain("card_id");
  });
  it("folds other wordings of one question together, but not a set into its players", () => {
    ask(4, "connor mcdavid");
    ask(5, "mcdavid young guns");
    ask(5, "connor mcdavid young guns");
    ask(9, "bedard young guns");
    ask(3, "young guns");
    expect(vendorAsks(vendor.id, show.id, NOW).missing.map((m) => [m.label, m.people, m.also])).toEqual([
      ["Young Guns", 22, []],
      ["McDavid Young Guns", 14, ["Connor McDavid", "Connor McDavid Young Guns"]],
      ["Bedard Young Guns", 9, []],
    ]);
  });
  it("treats a card listed as not at the show as not there, and a sold one as gone", () => {
    const [home] = cards(vendor, { name: "Rayquaza" });
    addCardsToCase(vendor.id, show.id, [home], "off_site");
    const [sold] = cards(rival, { name: "Snorlax" });
    addCardsToCase(rival.id, show.id, [sold]);
    const entry = getCase(vendorCaseId(rival))[0];
    setStatus(rival.id, entry.show_card_id, "sold");
    ask(3, "rayquaza");
    ask(4, "snorlax");
    const a = vendorAsks(vendor.id, show.id, NOW);
    expect(a.canAnswer).toMatchObject([{ people: 3, cards: [{ card: { id: home }, show_card_id: expect.any(Number) }] }]);
    expect(a.missing).toMatchObject([{ label: "Snorlax", people: 4, gone: true }]);
    // The rival sold theirs, so it is not offered again.
    expect(vendorAsks(rival.id, show.id, NOW).canAnswer).toEqual([]);
  });
  it("lists what the case answers, behind the case first", () => {
    const [a, b] = cards(vendor, { name: "Gengar" }, { name: "Umbreon" });
    addCardsToCase(vendor.id, show.id, [a], "on_floor");
    addCardsToCase(vendor.id, show.id, [b], "behind_case");
    addCardsToCase(rival.id, show.id, cards(rival, { name: "Gengar" }));
    ask(5, "gengar");
    ask(3, "umbreon");
    expect(vendorAsks(vendor.id, show.id, NOW).have).toMatchObject([
      { label: "Umbreon", people: 3, behind: true, only: true }, { label: "Gengar", people: 5, behind: false, only: false },
    ]);
  });
});

function vendorCaseId(u: User): number {
  return (getDb().prepare("SELECT id FROM show_vendors WHERE show_id = ? AND user_id = ?").get(show.id, u.id) as { id: number }).id;
}

describe("tell me, and the answer", () => {
  it("alerts the person when a vendor answers, once for listing and once for bringing it", () => {
    const live = mkShow({ name: "Now Show", starts_on: day(-1), ends_on: day(1) });
    registerForShow(vendor.id, live.id, "A1");
    const fan = makeUser("Fan");
    const want = tellMe(fan.id, "Looking for a lugia neo genesis card", live.id);
    expect(want).toMatchObject({ query: "lugia neo genesis", show_id: live.id });
    expect(tellMe(fan.id, "Lugia Neo Genesis", live.id).id).toBe(want.id);
    expect(listWants(fan.id)).toHaveLength(1);
    const [id] = cards(vendor, { name: "Lugia", set_name: "Neo Genesis" });
    // The vendor hears how many that were once there are three of them. The alert goes out either way.
    expect(answerAsk(vendor.id, live.id, id, "off_site")).toEqual({ told: 0 });
    for (const n of ["Second", "Third"]) tellMe(makeUser(n).id, "lugia neo genesis", live.id);
    expect(answerAsk(vendor.id, live.id, id, "on_floor")).toEqual({ told: 3 });
    answerAsk(vendor.id, live.id, id, "behind_case");
    const alerts = listNotifications(fan.id);
    expect(alerts).toHaveLength(2);
    expect(alerts[0].text).toContain("booth A1. At the table.");
  });
  it("wakes a paused want instead of adding another, and uses one for any show", () => {
    const fan = makeUser("Fan");
    const w = tellMe(fan.id, "lugia", null);
    expect(watchedAsk(fan.id, "LUGIA", show.id)?.id).toBe(w.id);
    setWantPaused(fan.id, w.id, true);
    expect(watchedAsk(fan.id, "lugia", null)).toBeNull();
    expect(tellMe(fan.id, "lugia", null)).toMatchObject({ id: w.id, paused: 0 });
  });
  it("only takes your own card, at your own case", () => {
    const live = mkShow({ name: "Now Show", starts_on: day(-1), ends_on: day(1) });
    registerForShow(vendor.id, live.id, "A1");
    const [theirs] = cards(rival, { name: "Lugia" });
    expect(() => answerAsk(vendor.id, live.id, theirs, "on_floor")).toThrow();
    expect(() => answerAsk(rival.id, live.id, theirs, "on_floor")).toThrow(NotAllowedError);
  });
});

describe("organizerAsks", () => {
  it("is for the organizer", () => {
    expect(() => organizerAsks(vendor.id, show.id, NOW)).toThrow(NotAllowedError);
  });
  it("adds up categories, hours and the share that found a card, and names vendors from other shows", () => {
    addCardsToCase(vendor.id, show.id, cards(vendor, { name: "Gengar" }));
    const north = makeUser("North");
    const other = mkShow({ name: "Other Show", starts_on: "2026-07-01", ends_on: "2026-07-01" });
    registerForShow(north.id, other.id, "C1");
    addCardsToCase(north.id, other.id, cards(north, { name: "Connor McDavid", category: "Hockey" }, { name: "Wayne Gretzky", category: "Hockey", intent: "pc" }));
    // In nobody's case: not public, so it gives away neither its category nor its owner.
    cards(north, { name: "Zorua", category: "Secret stash" });
    ask(4, "connor mcdavid");
    ask(3, "gretzky");
    ask(2, "gengar");
    ask(1, "zorua");
    const a = organizerAsks(organizer.id, show.id, NOW);
    expect(a).toMatchObject({
      people: 10, asked: 10, found: 2,
      categories: [{ label: "Hockey", asked: 7, found: 0 }, { label: "Pokemon", asked: 2, found: 2 }, { label: "Other", asked: 1, found: 0 }],
      times: { unit: "hour", today: true, bars: [{ label: "3 PM", asked: 10, found: 2 }] },
      missing: [{ label: "Connor McDavid", people: 4 }, { label: "Gretzky", people: 3 }],
      recruits: [{ vendor: "North", show_slug: other.slug, people: 4, labels: ["Connor McDavid"] }],
    });
  });
});
