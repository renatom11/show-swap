import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import type { CardLocation, Intent, Show, User } from "@/lib/types";
import type { ImportedCard } from "@/lib/importers/types";
import { freshDb, imported, makeUser } from "./testkit";
import {
  MAX_TABLE_CARDS, TABLE_MINUTES, acceptTrade, addCardsToCase, addToWalk, bulkSetIntent, confirmReservation, counterTrade, createShow, createWant, deleteCard, draftCounter, draftTradeAtTable,
  endTable, getCase, getCaseEntry, getMyOpenReservation, getOverlap, getRegistration, holdAtTable, leaveShow, listForRequester, listNotifications, listThreads, myTable, proposeTrade, quietAt, registerForShow,
  removeFromCase, requestReservation, saveImport, sellAtTable, setQuiet, setStatus, showTable, stampCode, stampWithCode, startSet, tableVersion, tablesAt, todayIso, type Overlap,
} from "./index";

let org: User, casey: User, sam: User, vault: User, pulls: User, show: Show;
const day = (n: number) => new Date(Date.parse(`${todayIso(new Date(), "UTC")}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const later = (minutes: number) => new Date(Date.now() + minutes * 60_000);

function card(who: User, name: string, over: Partial<ImportedCard> & { intent?: Intent } = {}): number {
  return saveImport(who.id, "collectr", [imported({ name, intent: "sale_or_trade", dedupe_key: `${name}-${Math.random()}`, ...over })]).cardIds[0];
}
const reg = (v: User) => getRegistration(v.id, show.id)!.id;
/** A card in a vendor's case. Returns the show card id. */
function inCase(v: User, name: string, over: Parameters<typeof card>[2] = {}, location: CardLocation = "on_floor"): number {
  const id = card(v, name, over);
  addCardsToCase(v.id, show.id, [id], location);
  return getCase(reg(v)).find((e) => e.id === id)!.show_card_id;
}
const names = (cards: readonly { name: string }[]) => cards.map((c) => c.name);
const showAll = (who: User, v: User, at?: Date) => {
  const o = getOverlap(who.id, reg(v), at)!;
  return showTable(who.id, reg(v), { booth: [...o.here, ...o.exhibits].map((c) => c.show_card_id!), bag: o.bag.map((c) => c.card_id) }, at);
};

/** Casey wants Vault's Lugia; Vault wants Casey's Jolteon. */
let lugia: number, jolteon: number;
function pair(): void {
  lugia = inCase(vault, "Lugia");
  inCase(vault, "Pidgey");
  jolteon = card(casey, "Jolteon", { notes: "paid 40", cert_number: "12345678" });
  card(casey, "Secret Mew");
  createWant(casey.id, { query: "lugia" });
  createWant(vault.id, { query: "jolteon" });
}

beforeEach(() => {
  freshDb();
  [org, casey, sam, vault, pulls] = ["Org", "Casey", "Sam", "Vintage Vault", "Paldea Pulls"].map(makeUser);
  show = createShow(org.id, { name: "Big Show", starts_on: day(-1), ends_on: day(2), timezone: "UTC" });
  registerForShow(vault.id, show.id, "A12");
  registerForShow(pulls.id, show.id, "B07");
});

describe("the overlap, for the visitor", () => {
  it("finds what they want here and what the vendor wants from them", () => {
    pair();
    const o = getOverlap(casey.id, reg(vault))!;
    expect(o.here.map((c) => [c.name, c.why, c.tells])).toEqual([["Lugia", "You want “lugia”", "On their want list"]]);
    expect(o.bag.map((c) => [c.name, c.reason])).toEqual([["Jolteon", "want"]]);
    expect(o.closed).toBeNull();
    expect(o.sharing).toBeNull();
  });

  it("puts what is agreed or held first, then the walk, then wants, then set holes, one line per card", () => {
    const [held, asked, saved, want] = ["Held", "Asked", "Saved", "Umbreon"].map((n) => inCase(vault, n));
    for (const n of [1, 2, 3]) card(casey, `Base ${n}`, { set_name: "Base Set", card_number: `${n}/102`, intent: "pc" });
    inCase(vault, "Charizard", { set_name: "Base Set", card_number: "4/102" });
    inCase(vault, "Blastoise", { set_name: "Base Set", card_number: "2/102" }); // they have number 2
    startSet(casey.id, "pokemon:base set");
    confirmReservation(vault.id, requestReservation(casey.id, held).id);
    requestReservation(casey.id, asked);
    addToWalk(casey.id, saved);
    createWant(casey.id, { query: "umbreon" });
    createWant(casey.id, { query: "held" });
    const o = getOverlap(casey.id, reg(vault))!;
    expect(o.here.map((c) => c.reason)).toEqual(["held", "asked", "saved", "want", "hole"]);
    expect(o.here[3].show_card_id).toBe(want);
    expect(o.here[4].why).toBe("Fills #4 in your Base Set");
  });

  it("fills holes in the vendor's sets from the visitor's bag, without naming the set", () => {
    for (const n of [1, 2, 3]) card(vault, `Base ${n}`, { set_name: "Base Set", card_number: `${n}/102`, intent: "pc" });
    startSet(vault.id, "pokemon:base set");
    card(casey, "Charizard", { set_name: "Base Set", card_number: "4/102" });
    card(casey, "Charizard copy", { set_name: "Base Set", card_number: "4/102" });
    card(casey, "Second", { set_name: "Base Set", card_number: "2/102" });
    card(casey, "Mine", { set_name: "Base Set", card_number: "5/102", intent: "pc" });
    const o = getOverlap(casey.id, reg(vault))!;
    expect(names(o.bag)).toEqual(["Charizard"]);
    expect(o.bag[0].why).toBe("They need it for a set");
  });

  it("lists exhibits without a stamp, and drops one once it is stamped", () => {
    const pc = inCase(vault, "Grail", { intent: "pc" });
    expect(names(getOverlap(casey.id, reg(vault))!.exhibits)).toEqual(["Grail"]);
    stampWithCode(casey.id, { showCardId: pc }, stampCode(vault.id, pc).code);
    expect(getOverlap(casey.id, reg(vault))!.exhibits).toEqual([]);
  });

  it("leaves out what is not in the room, gone, personal or promised", () => {
    createWant(casey.id, { query: "lugia" });
    createWant(vault.id, { query: "jolteon" });
    inCase(vault, "Lugia home", {}, "off_site");
    setStatus(vault.id, inCase(vault, "Lugia sold"), "sold");
    card(casey, "Jolteon mine", { intent: "pc" });
    const promised = card(casey, "Jolteon promised");
    const magikarp = inCase(pulls, "Magikarp");
    acceptTrade(pulls.id, proposeTrade(casey.id, { attendeeCards: [promised], vendorCards: [magikarp] }).id);
    expect(getOverlap(casey.id, reg(vault))).toMatchObject({ here: [], bag: [], exhibits: [] });
  });

  it("never gives away the words of the vendor's want, and can be turned off", () => {
    pair();
    createWant(vault.id, { query: "mew secret chase" });
    const text = JSON.stringify(getOverlap(casey.id, reg(vault)));
    expect(text).not.toContain("“jolteon”");
    expect(text).not.toContain("chase");
    setQuiet(vault.id, show.id, true);
    expect(quietAt(vault.id, show.id)).toBe(true);
    expect(getOverlap(casey.id, reg(vault))!.bag).toEqual([]);
    expect(() => setQuiet(casey.id, show.id, true)).toThrow("no booth");
    setQuiet(vault.id, show.id, false);
    expect(getOverlap(casey.id, reg(vault))!.bag).toHaveLength(1);
  });

  it("ignores paused wants and wants for another show, on both sides", () => {
    pair();
    const other = createShow(org.id, { name: "Other", starts_on: day(5), ends_on: day(6), timezone: "UTC" });
    getDb().prepare("UPDATE wants SET paused = 1 WHERE user_id = ?").run(casey.id);
    getDb().prepare("UPDATE wants SET show_id = ? WHERE user_id = ?").run(other.id, vault.id);
    expect(getOverlap(casey.id, reg(vault))).toMatchObject({ here: [], bag: [] });
  });

  it("is a short list, and says how many it left out", () => {
    for (let i = 0; i < MAX_TABLE_CARDS + 3; i++) inCase(vault, `Lugia ${i}`);
    createWant(casey.id, { query: "lugia" });
    const o = getOverlap(casey.id, reg(vault))!;
    expect(o.here).toHaveLength(MAX_TABLE_CARDS);
    expect(o.more).toBe(3);
  });

  it("is nothing at your own booth and after the show", () => {
    pair();
    expect(getOverlap(vault.id, reg(vault))).toBeNull();
    expect(getOverlap(casey.id, reg(vault), later(5 * 24 * 60))).toBeNull();
    expect(() => showTable(vault.id, reg(vault), { booth: [lugia], bag: [] })).toThrow("own booth");
    expect(() => showTable(casey.id, reg(vault), { booth: [lugia], bag: [] }, later(5 * 24 * 60))).toThrow("ended");
  });
});

describe("consent", () => {
  it("tells the vendor nothing until the visitor taps", () => {
    pair();
    getOverlap(casey.id, reg(vault));
    expect(tablesAt(vault.id, show.id)).toEqual([]);
    expect(listNotifications(vault.id)).toEqual([]);
    expect(getDb().prepare("SELECT COUNT(*) AS n FROM handshakes").get()).toEqual({ n: 0 });
  });

  it("shows only what was left ticked, and none of a card's private details", () => {
    pair();
    showTable(casey.id, reg(vault), { booth: [], bag: [jolteon] });
    const [t] = tablesAt(vault.id, show.id);
    expect(t).toMatchObject({ other_name: "Casey", i_am_vendor: true, case_cards: [] });
    expect(names(t.bag_cards)).toEqual(["Jolteon"]);
    expect(t.bag_cards[0].why).toBe("You want “jolteon”");
    const text = JSON.stringify(t);
    for (const secret of ["paid 40", "12345678", "Mew", "lugia", "intent", casey.email]) expect(text).not.toContain(secret);
  });

  it("does not take a card that is not in the overlap, whoever's it is", () => {
    pair();
    const mew = card(casey, "Other card"), theirs = card(sam, "Jolteon"), elsewhere = inCase(pulls, "Lugia");
    const pidgey = getCase(reg(vault)).find((e) => e.name === "Pidgey")!.show_card_id;
    showTable(casey.id, reg(vault), { booth: [lugia, pidgey, elsewhere], bag: [mew, theirs] });
    const [t] = tablesAt(vault.id, show.id);
    expect([...names(t.case_cards), ...names(t.bag_cards)]).toEqual(["Lugia"]);
    expect(() => showTable(casey.id, reg(vault), { booth: [], bag: [mew] })).toThrow("at least one");
  });

  it("never adds a match that turns up later", () => {
    pair();
    showAll(casey, vault);
    const before = tableVersion(tablesAt(vault.id, show.id));
    inCase(vault, "Lugia V");
    card(casey, "Jolteon V");
    createWant(casey.id, { query: "pidgey" });
    expect(tableVersion(tablesAt(vault.id, show.id))).toBe(before);
    expect(getOverlap(casey.id, reg(vault))!.here).toHaveLength(3);
  });

  it("is seen by that vendor and nobody else", () => {
    pair();
    const id = showAll(casey, vault);
    for (const other of [sam, pulls, org]) {
      expect(tablesAt(other.id, show.id)).toEqual([]);
      expect(myTable(other.id, reg(vault))).toBeNull();
      expect(() => draftTradeAtTable(other.id, id, { visitor: [jolteon], booth: [lugia] })).toThrow("ended");
      expect(() => holdAtTable(other.id, id, lugia)).toThrow("ended");
      expect(() => sellAtTable(other.id, id, lugia)).toThrow("ended");
      endTable(other.id, id);
    }
    expect(tablesAt(vault.id, show.id)).toHaveLength(1);
  });

  it("does not tell the visitor what the vendor's want says", () => {
    pair();
    showAll(casey, vault);
    const mine = myTable(casey.id, reg(vault))!;
    expect(mine.bag_cards[0].why).toBe("They are looking for this");
    expect(JSON.stringify(mine)).not.toContain("“jolteon”");
  });

  it("takes a card back when it is made personal or deleted", () => {
    pair();
    const id = showAll(casey, vault);
    bulkSetIntent(casey.id, [jolteon], "pc");
    expect(tablesAt(vault.id, show.id)[0].bag_cards).toEqual([]);
    expect(draftTradeAtTable(vault.id, id, { visitor: [jolteon], booth: [lugia] }).get).toEqual([]);
    expect(() => proposeTrade(vault.id, { tableId: id, attendeeCards: [jolteon], vendorCards: [lugia] })).toThrow("already offered");
    deleteCard(casey.id, jolteon);
    expect(myTable(casey.id, reg(vault))!.bag_cards).toEqual([]);
  });

  it("says no more than that a card is not available when it was promised elsewhere", () => {
    pair();
    const magikarp = inCase(pulls, "Magikarp");
    showAll(casey, vault);
    acceptTrade(pulls.id, proposeTrade(casey.id, { attendeeCards: [jolteon], vendorCards: [magikarp] }).id);
    expect(tablesAt(vault.id, show.id)[0].bag_cards[0]).toMatchObject({ state: "gone", says: "No longer available", can: { trade: false } });
    expect(myTable(casey.id, reg(vault))!.bag_cards[0].says).toContain("promised in another trade");
  });
});

describe("how it ends", () => {
  it("runs out by itself and leaves nothing behind", () => {
    pair();
    const id = showAll(casey, vault);
    expect(tablesAt(vault.id, show.id, later(TABLE_MINUTES - 1))).toHaveLength(1);
    const after = later(TABLE_MINUTES + 1);
    expect(myTable(casey.id, reg(vault), after)).toBeNull();
    expect(() => holdAtTable(vault.id, id, lugia, after)).toThrow("ended");
    expect(tablesAt(vault.id, show.id, after)).toEqual([]);
    expect(getDb().prepare("SELECT (SELECT COUNT(*) FROM handshakes) + (SELECT COUNT(*) FROM handshake_cards) AS n").get()).toEqual({ n: 0 });
  });

  it("can be ended by either of them, twice without harm, and an old id never means the next list", () => {
    pair();
    const first = showAll(casey, vault);
    endTable(vault.id, first);
    endTable(casey.id, first);
    expect(myTable(casey.id, reg(vault))).toBeNull();
    const second = showAll(casey, vault);
    expect(second).not.toBe(first);
    endTable(vault.id, first);
    expect(tablesAt(vault.id, show.id)).toHaveLength(1);
    endTable(casey.id, second);
    expect(tablesAt(vault.id, show.id)).toEqual([]);
    // What the vendor saw is no longer theirs to use.
    expect(() => proposeTrade(vault.id, { tableId: second, attendeeCards: [jolteon], vendorCards: [lugia] })).toThrow("no longer showing");
  });

  it("ends when the visitor walks on and shows the next vendor", () => {
    pair();
    inCase(pulls, "Lugia");
    showAll(casey, vault);
    showAll(casey, pulls);
    expect(tablesAt(vault.id, show.id)).toEqual([]);
    expect(tablesAt(pulls.id, show.id)).toHaveLength(1);
  });

  it("ends with the show, and when the vendor leaves it", () => {
    pair();
    const lastNight = new Date(`${day(2)}T23:50:00Z`);
    showAll(casey, vault, lastNight);
    expect(tablesAt(vault.id, show.id, lastNight)).toHaveLength(1);
    expect(tablesAt(vault.id, show.id, new Date(lastNight.getTime() + 15 * 60_000))).toEqual([]);
    showAll(casey, vault);
    leaveShow(vault.id, show.id);
    expect(getDb().prepare("SELECT COUNT(*) AS n FROM handshakes").get()).toEqual({ n: 0 });
  });
});

describe("who is at the table", () => {
  it("keeps two visitors apart, first come first", () => {
    pair();
    const flareon = card(sam, "Flareon");
    createWant(vault.id, { query: "flareon" });
    showAll(casey, vault);
    const b = showTable(sam.id, reg(vault), { booth: [], bag: [flareon] });
    expect(tablesAt(vault.id, show.id).map((t) => [t.other_name, names(t.bag_cards)])).toEqual([["Casey", ["Jolteon"]], ["Sam", ["Flareon"]]]);
    expect(() => proposeTrade(vault.id, { tableId: b, attendeeCards: [jolteon], vendorCards: [lugia] })).toThrow("already offered");
    expect(() => holdAtTable(vault.id, b, lugia)).toThrow("not on this list");
  });

  it("works between vendors: only what they brought, and from the day before the doors open", () => {
    inCase(pulls, "Vaporeon");
    inCase(pulls, "Vaporeon home", {}, "off_site");
    card(pulls, "Vaporeon at the shop");
    inCase(vault, "Umbreon");
    createWant(vault.id, { query: "vaporeon" });
    createWant(pulls.id, { query: "umbreon" });
    createWant(casey.id, { query: "umbreon" });
    getDb().prepare("UPDATE shows SET starts_on = ? WHERE id = ?").run(day(1), show.id);
    const o = getOverlap(pulls.id, reg(vault))!;
    expect([names(o.here), names(o.bag), o.closed]).toEqual([["Umbreon"], ["Vaporeon"], null]);
    showAll(pulls, vault);
    expect(tablesAt(vault.id, show.id)[0].other_name).toBe("Paldea Pulls");
    // Somebody without a booth waits for the doors, and two days ahead nobody can.
    expect(getOverlap(casey.id, reg(vault))!.closed).toContain("once the show is open");
    expect(() => showAll(casey, vault)).toThrow("once the show is open");
    getDb().prepare("UPDATE shows SET starts_on = ? WHERE id = ?").run(day(2), show.id);
    expect(() => showAll(pulls, vault)).toThrow("day before");
  });
});

describe("agreeing on something", () => {
  it("lets the vendor propose with the cards they were shown, and both lists say so", () => {
    pair();
    const id = showAll(casey, vault);
    const d = draftTradeAtTable(vault.id, id, { visitor: [jolteon], booth: [lugia] });
    expect([d.i_am_vendor, names(d.get), d.selected_get, d.selected_give]).toEqual([true, ["Jolteon"], [jolteon], [lugia]]);
    const mew = getDb().prepare("SELECT id FROM cards WHERE name = 'Secret Mew'").get() as { id: number };
    expect(() => proposeTrade(vault.id, { tableId: id, attendeeCards: [mew.id], vendorCards: [lugia] })).toThrow("already offered");
    const t = proposeTrade(vault.id, { tableId: id, attendeeCards: [jolteon], vendorCards: [lugia] });
    expect(t).toMatchObject({ i_am_vendor: true, i_proposed: true, status: "pending" });
    expect(listThreads(casey.id)[0].unread).toBe(1);
    const mine = myTable(casey.id, reg(vault))!;
    expect(mine.trades).toEqual([{ id: t.id, thread_id: t.thread_id, status: "pending", i_proposed: false }]);
    expect([mine.case_cards[0].state, mine.bag_cards[0].state]).toEqual(["offer", "offer"]);
    acceptTrade(casey.id, t.id);
    const [theirs] = tablesAt(vault.id, show.id);
    expect([theirs.case_cards[0].state, theirs.bag_cards[0].state]).toEqual(["agreed", "agreed"]);
  });

  it("lets the visitor propose from the list, and the vendor answer with another card they were shown", () => {
    pair();
    const eevee = card(casey, "Eevee");
    createWant(vault.id, { query: "eevee" });
    const id = showAll(casey, vault);
    const d = draftTradeAtTable(casey.id, id, { visitor: [jolteon], booth: [lugia] });
    expect([d.i_am_vendor, d.selected_give, d.selected_get]).toEqual([false, [jolteon], [lugia]]);
    const t = proposeTrade(casey.id, { tableId: id, attendeeCards: [jolteon], vendorCards: [lugia] });
    expect(names(draftCounter(vault.id, t.id).get).sort()).toEqual(["Eevee", "Jolteon"]);
    endTable(casey.id, id);
    expect(names(draftCounter(vault.id, t.id).get)).toEqual(["Jolteon"]);
    expect(() => counterTrade(vault.id, t.id, { attendeeCards: [eevee], vendorCards: [lugia] })).toThrow("already offered");
  });

  it("does not offer a card for a new trade while its conversation has a proposal waiting", () => {
    pair();
    const mew = inCase(vault, "Mew");
    createWant(casey.id, { query: "mew" });
    showAll(casey, vault);
    const t = proposeTrade(casey.id, { attendeeCards: [jolteon], vendorCards: [lugia] });
    counterTrade(vault.id, t.id, { attendeeCards: [jolteon], vendorCards: [mew] });
    const can = () => Object.fromEntries(tablesAt(vault.id, show.id)[0].case_cards.map((c) => [c.name, [c.state, c.can.trade, c.can.hold]]));
    expect(can()).toEqual({ Lugia: ["open", false, true], Mew: ["offer", false, false] });
  });

  it("holds: the visitor asks, the vendor just does it", () => {
    pair();
    const id = showAll(casey, vault);
    holdAtTable(casey.id, id, lugia);
    holdAtTable(casey.id, id, lugia);
    expect(listForRequester(casey.id)).toHaveLength(1);
    expect(tablesAt(vault.id, show.id)[0].case_cards[0]).toMatchObject({ state: "asked", says: "They asked you to hold it", can: { hold: true } });
    holdAtTable(vault.id, id, lugia);
    expect(getMyOpenReservation(casey.id, lugia)?.status).toBe("confirmed");
    expect(myTable(casey.id, reg(vault))!.case_cards[0]).toMatchObject({ state: "held", says: "Held for you" });
  });

  it("sells to the person at the table, once, and says so to both", () => {
    pair();
    const id = showAll(casey, vault);
    requestReservation(sam.id, lugia);
    expect(() => sellAtTable(casey.id, id, lugia)).toThrow("Only the vendor");
    sellAtTable(vault.id, id, lugia);
    sellAtTable(vault.id, id, lugia);
    expect(getCaseEntry(lugia)!.status).toBe("sold");
    expect(listForRequester(sam.id)[0].status).toBe("declined");
    expect(myTable(casey.id, reg(vault))!.case_cards[0]).toMatchObject({ state: "done", says: "Sold to you", can: { hold: false, trade: false, sell: false } });
    expect(tablesAt(vault.id, show.id)[0].case_cards[0].says).toBe("Sold to Casey");
  });

  it("completes the visitor's own hold when it sells", () => {
    pair();
    const id = showAll(casey, vault);
    holdAtTable(vault.id, id, lugia);
    sellAtTable(vault.id, id, lugia);
    expect(listForRequester(casey.id)[0].status).toBe("completed");
  });

  it("does not sell or hold what is kept for somebody else, and never says for whom", () => {
    pair();
    const id = showAll(casey, vault);
    confirmReservation(vault.id, requestReservation(sam.id, lugia).id);
    expect(() => sellAtTable(vault.id, id, lugia)).toThrow("someone else");
    expect(() => holdAtTable(vault.id, id, lugia)).toThrow("someone else");
    const mine = myTable(casey.id, reg(vault))!;
    expect(mine.case_cards[0]).toMatchObject({ state: "other", says: "Held for someone else right now", can: { trade: false, hold: false } });
    expect(JSON.stringify(mine)).not.toContain("Sam");
  });

  it("follows a card that is sold to someone else or leaves the case", () => {
    pair();
    showAll(casey, vault);
    setStatus(vault.id, lugia, "sold");
    expect(myTable(casey.id, reg(vault))!.case_cards[0]).toMatchObject({ state: "gone", says: "Sold to someone else" });
    removeFromCase(vault.id, lugia);
    expect(myTable(casey.id, reg(vault))!.case_cards).toEqual([]);
  });

  it("offers a stamp for an exhibit, and nothing that would sell it", () => {
    const grail = inCase(vault, "Grail", { intent: "pc" });
    const id = showAll(casey, vault);
    expect(tablesAt(vault.id, show.id)[0].case_cards[0].can).toEqual({ trade: false, hold: false, sell: false, stamp: true });
    expect(() => sellAtTable(vault.id, id, grail)).toThrow("not for sale");
    const before = tableVersion(tablesAt(vault.id, show.id));
    stampWithCode(casey.id, { showCardId: grail }, stampCode(vault.id, grail).code);
    expect(tablesAt(vault.id, show.id)[0].case_cards[0]).toMatchObject({ state: "stamped", says: "They have its stamp" });
    expect(tableVersion(tablesAt(vault.id, show.id))).not.toBe(before);
  });
});

it("knows whether there is anything to match with", () => {
  const known = (o: Overlap | null) => o!.known;
  expect(known(getOverlap(sam.id, reg(vault)))).toBe(false);
  createWant(sam.id, { query: "lugia" });
  expect(known(getOverlap(sam.id, reg(vault)))).toBe(true);
});
