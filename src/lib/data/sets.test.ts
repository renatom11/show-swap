import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "@/lib/db";
import { setUpDb } from "@/lib/db/setup";
import { setPricingFetch } from "@/lib/pricing";
import { clearSetListCache } from "@/lib/sets/tcgdex";
import type { CardLocation, Show, User } from "@/lib/types";
import {
  addCardsToCase, addManyToWalk, cardsBuildersMiss, getBinder, getCase, getRoom, getWalk, holesHere, listMySets, myBuiltSets, refreshSetLists, registerForShow, createShow,
  saveImport, showsForSets, startSet, stopSet, storeSetList, tickSlot, updateCard, updateSet, waveAwaySet,
} from ".";
import { freshDb, imported, makeUser } from "./testkit";

const DAY = "2026-06-06";
const BASE = "pokemon:base set";
let fan: User, vendor: User, show: Show;
let seq = 0;

type Over = Partial<Parameters<typeof imported>[0]>;
const own = (u: User, numbers: (number | string)[], over: Over = {}) =>
  saveImport(u.id, "generic", numbers.map((n) => imported({ name: `Card ${n}`, set_name: "Base Set", card_number: typeof n === "number" ? `${n}/102` : n, dedupe_key: `k${++seq}`, ...over }))).cardIds;
function sell(u: User, numbers: (number | string)[], location: CardLocation = "on_floor", over: Over = {}, booth = "A1") {
  const reg = registerForShow(u.id, show.id, booth, "");
  const ids = own(u, numbers, { intent: "for_sale", ...over });
  addCardsToCase(u.id, show.id, ids, location);
  return getCase(reg.id).filter((e) => ids.includes(e.id));
}

beforeEach(() => {
  freshDb();
  fan = makeUser("Fan");
  vendor = makeUser("Vendor");
  show = createShow(makeUser("Org").id, { name: "Show", venue: "", city: "", region: "", starts_on: DAY, ends_on: DAY, description: "" });
  vi.useFakeTimers({ now: new Date(`${DAY}T16:00:00Z`), toFake: ["Date"] });
});
afterEach(() => { vi.useRealTimers(); setPricingFetch(null); clearSetListCache(); vi.restoreAllMocks(); });

describe("my sets", () => {
  it("finds the sets somebody is working on and leaves stray cards for the list below", () => {
    own(fan, Array.from({ length: 12 }, (_, i) => i + 1));
    own(fan, [3], { set_name: "Base" }); // a second copy, spelled differently
    own(fan, ["4/64"], { set_name: "Jungle" });
    const s = listMySets(fan.id);
    expect(s.suggested).toMatchObject([{ key: BASE, name: "Base Set", total: 102, have: 12 }]);
    expect(s.others).toMatchObject([{ key: "pokemon:jungle", have: 1, total: 64 }]);
    waveAwaySet(fan.id, BASE);
    expect(listMySets(fan.id).suggested).toEqual([]);
    expect(listMySets(fan.id).others).toHaveLength(2);
  });

  it("shows the exact holes, and a wrong count, a secret rare or a sold card fills none", () => {
    own(fan, [1, 2, "004/102", "5/130", "103/102", "TG1/TG30"]);
    const [gone] = sell(fan, [6]);
    getDb().prepare("UPDATE show_cards SET status = 'sold' WHERE id = ?").run(gone.show_card_id);
    const { id } = startSet(fan.id, BASE);
    const [set] = myBuiltSets(fan.id);
    expect(set.id).toBe(id);
    expect([...set.have.keys()]).toEqual(["1", "2", "4"]);
    expect(set.missing).toHaveLength(99);
    expect(set.missing.slice(0, 3)).toEqual(["3", "5", "6"]);
    expect(set.extras.map((c) => c.slot)).toEqual(["103"]);
  });

  it("follows an edited card", () => {
    const [card] = own(fan, [1, 2]);
    startSet(fan.id, BASE);
    updateCard(fan.id, card, { card_number: "9/102" });
    expect([...myBuiltSets(fan.id)[0].have.keys()].sort()).toEqual(["2", "9"]);
  });

  it("asks for the numbers of a set whose cards carry no count", () => {
    own(fan, ["#257", "1"], { set_name: "Score", category: "Football", year: 1989 });
    const { id } = startSet(fan.id, "football:1989:score");
    expect(getBinder(fan.id, id).set).toMatchObject({ name: "1989 Score", slots: null, missing: [] });
    expect(() => updateSet(fan.id, id, { checklist: "lots" })).toThrow(/Could not read/);
    updateSet(fan.id, id, { checklist: "1-330, not 45" });
    const { set } = getBinder(fan.id, id);
    expect([set.slots!.length, set.missing.length, set.checklist]).toEqual([329, 327, "1-44, 46-330"]);
  });

  it("counts only the printing they chase and says so about the other", () => {
    own(fan, [1], { variant: "Holo Unlimited" });
    own(fan, [2], { variant: "Holo 1st Edition" });
    const { id } = startSet(fan.id, BASE);
    expect(getBinder(fan.id, id).printings).toEqual(["any", "first", "unlimited"]);
    updateSet(fan.id, id, { printing: "first" });
    const { set } = getBinder(fan.id, id);
    expect([...set.have.keys()]).toEqual(["2"]);
    expect(set.otherPrinting.get("1")).toBe("Holo Unlimited");
  });

  it("ticks a pocket by hand and keeps ticks when a set is picked up again", () => {
    own(fan, [1]);
    const { id } = startSet(fan.id, BASE);
    tickSlot(fan.id, id, "58", true);
    tickSlot(fan.id, id, "58", true);
    expect(() => tickSlot(fan.id, id, "103", true)).toThrow(/not in this set/);
    stopSet(fan.id, id);
    expect(myBuiltSets(fan.id)).toEqual([]);
    expect(startSet(fan.id, BASE).id).toBe(id);
    expect(myBuiltSets(fan.id)[0].have.get("58")).toBeNull();
    tickSlot(fan.id, id, "58", false);
    expect(myBuiltSets(fan.id)[0].have.has("58")).toBe(false);
  });

  it("belongs to one person", () => {
    own(fan, [1]);
    const { id } = startSet(fan.id, BASE);
    for (const act of [() => getBinder(vendor.id, id), () => tickSlot(vendor.id, id, "2", true), () => updateSet(vendor.id, id, {}), () => stopSet(vendor.id, id)]) expect(act).toThrow(/someone else/);
    // A set is found through public cases or your own cards, never through somebody's private collection.
    expect(() => startSet(vendor.id, BASE)).toThrow(/Nobody has a card/);
    expect(() => waveAwaySet(vendor.id, BASE)).toThrow();
  });

  it("names missing cards from cases, never from a private collection", () => {
    own(fan, [1]);
    own(makeUser("Private"), [3], { name: "Chansey from grandma" });
    sell(vendor, [2], "on_floor", { name: "Blastoise (Holo)" });
    const { names } = getBinder(fan.id, startSet(fan.id, BASE).id);
    expect(names).toEqual({ "1": "Card 1", "2": "Blastoise" });
  });

  it("works out slots for cards saved before the table existed", () => {
    own(fan, [1, 2]);
    getDb().prepare("DELETE FROM card_slots").run();
    setUpDb(getDb());
    expect(listMySets(fan.id).others[0]).toMatchObject({ key: BASE, have: 2 });
  });
});

describe("set lists", () => {
  const reply = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
  const cards = [{ localId: "1", name: "Alakazam" }, { localId: "2", name: "Blastoise" }, { localId: "103", name: "Secret" }];

  it("are fetched once, add names and secret rares, and are not needed", async () => {
    own(fan, [1]);
    const { id } = startSet(fan.id, BASE);
    let calls = 0;
    setPricingFetch(async (url) => { calls++; return reply(url.endsWith("/sets") ? [{ id: "base1", name: "Base Set", cardCount: { official: 102 } }] : { id: "base1", name: "Base Set", cardCount: { official: 102 }, cards }); });
    const want = [{ key: BASE, total: 102 }, { key: "football:1989:score", total: null }];
    expect(await refreshSetLists(want)).toBe(1);
    expect(await refreshSetLists(want)).toBe(0);
    expect(calls).toBe(2);
    const b = getBinder(fan.id, id);
    expect([b.names["2"], b.set.slots!.length, b.set.secretCount]).toEqual(["Blastoise", 102, 1]);
    updateSet(fan.id, id, { secrets: true });
    expect(getBinder(fan.id, id).set.missing.at(-1)).toBe("103");
  });

  it("survive an outage and are ignored when they count another set", async () => {
    own(fan, [1]);
    const { id } = startSet(fan.id, BASE);
    vi.spyOn(console, "warn").mockImplementation(() => {});
    setPricingFetch(async () => { throw new Error("down"); });
    expect(await refreshSetLists([{ key: BASE, total: 102 }])).toBe(0);
    expect(getBinder(fan.id, id).set.slots).toHaveLength(102);
    storeSetList(BASE, { name: "Base Set", official: 130, cards: { "2": "Wrong" } });
    expect(getBinder(fan.id, id).names["2"]).toBeUndefined();
    storeSetList(BASE, null, "error");
    expect(getDb().prepare("SELECT cards FROM set_lists").get()).toEqual({ cards: '{"2":"Wrong"}' });
  });
});

describe("in this room", () => {
  it("orders booths by what each one adds and picks the lower value where two have a card", () => {
    own(fan, [1]);
    startSet(fan.id, BASE);
    const b = makeUser("B"), c = makeUser("C");
    sell(vendor, [1, 2, 3, 4], "on_floor", { market_cents: 1000 }, "A1"); // 1 is no hole
    sell(b, [3, 4], "on_floor", { market_cents: 500 }, "B1");
    sell(c, [5], "behind_case", {}, "C1");
    const room = getRoom(fan.id, show.id, myBuiltSets(fan.id));
    expect(room.booths.map((x) => [x.booth, x.offers.length, x.fresh])).toEqual([["A1", 3, 3], ["C1", 1, 1], ["B1", 2, 0]]);
    expect([room.holes, room.enough]).toEqual([4, 2]);
    expect(room.picks.map((p) => [p.slot, p.entry.booth])).toEqual([["2", "A1"], ["3", "A1"], ["4", "A1"], ["5", "C1"]]);
    expect(holesHere(fan.id, show.id)).toBe(4);
    expect(showsForSets(fan.id, myBuiltSets(fan.id))).toMatchObject([{ here: 4, away: 0 }]);
  });

  it("leaves out personal collection, sold, held for others, their own, other counts and other printings", () => {
    own(fan, [1], { variant: "1st Edition" });
    const { id } = startSet(fan.id, BASE);
    sell(vendor, [2], "on_floor", { intent: "pc" });
    sell(vendor, ["3/130"]);
    const [sold, held, mine, home] = sell(vendor, [4, 5, 6, 7]);
    const set = (e: { show_card_id: number }, status: string) => getDb().prepare("UPDATE show_cards SET status = ? WHERE id = ?").run(status, e.show_card_id);
    set(sold, "sold"); set(held, "reserved"); set(mine, "reserved");
    getDb().prepare("INSERT INTO reservations (show_card_id, requester_id, status) VALUES (?, ?, 'confirmed')").run(mine.show_card_id, fan.id);
    getDb().prepare("UPDATE show_cards SET location = 'off_site' WHERE id = ?").run(home.show_card_id);
    sell(fan, [8]);
    const room = getRoom(fan.id, show.id, myBuiltSets(fan.id));
    expect(room.booths.flatMap((b) => b.offers.map((o) => o.slot))).toEqual(["6"]);
    expect(room.away.map((o) => o.slot)).toEqual(["7"]);
    updateSet(fan.id, id, { printing: "first" });
    expect(getRoom(fan.id, show.id, myBuiltSets(fan.id)).holes).toBe(0);
  });

  it("puts the cards on the walk, which says what each is for", () => {
    own(fan, [1]);
    startSet(fan.id, BASE);
    const cards = sell(vendor, [2, 3]);
    const [home] = sell(vendor, [4], "off_site");
    const ids = [...cards, home].map((e) => e.show_card_id);
    expect(addManyToWalk(fan.id, show.id, ids)).toEqual({ added: 2, full: false });
    expect(addManyToWalk(fan.id, show.id, ids)).toEqual({ added: 0, full: false });
    expect(addManyToWalk(vendor.id, show.id, ids).added).toBe(0);
    expect(getWalk(fan.id, show.id).stops[0].items.map((i) => i.ask)).toContain("In the case: take a look. Fills 2 in your Base Set.");
  });

  it("stops at a full walk and says so", () => {
    const ids = sell(vendor, Array.from({ length: 102 }, (_, i) => i + 1)).map((e) => e.show_card_id);
    expect(addManyToWalk(fan.id, show.id, ids)).toEqual({ added: 100, full: true });
  });
});

describe("what vendors hear", () => {
  const builder = (coming = true) => {
    const u = makeUser("Builder");
    own(u, [1]);
    startSet(u.id, BASE);
    if (coming) getDb().prepare("INSERT INTO wants (user_id, query, show_id) VALUES (?, 'x', ?)").run(u.id, show.id);
    return u;
  };
  it("nothing until three people coming miss the same card, however many miss others", () => {
    sell(vendor, [1, 2, 3]);
    own(vendor, [4]); // at home counts too
    own(vendor, [5], { intent: "pc" });
    builder();
    const two = builder();
    builder(false);
    expect(cardsBuildersMiss(vendor.id, show.id)).toEqual([]);
    const three = builder();
    expect(cardsBuildersMiss(vendor.id, show.id).map((c) => [c.slot, c.location])).toEqual([["2", "on_floor"], ["3", "on_floor"], ["4", null]]);
    tickSlot(three.id, myBuiltSets(three.id)[0].id, "2", true);
    expect(cardsBuildersMiss(vendor.id, show.id).map((c) => c.slot)).toEqual(["3", "4"]);
    stopSet(two.id, myBuiltSets(two.id)[0].id);
    expect(cardsBuildersMiss(vendor.id, show.id)).toEqual([]);
  });
  it("is for vendors at the show", () => expect(() => cardsBuildersMiss(fan.id, show.id)).toThrow(/Join this show/));
});
