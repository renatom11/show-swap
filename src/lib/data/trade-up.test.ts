import { beforeEach, describe, expect, it } from "vitest";
import { showToday } from "@/lib/format";
import { getDb } from "@/lib/db";
import type { User } from "@/lib/types";
import {
  acceptTrade, addCardsToCase, blockPerson, claimDeal, completeTrade, confirmReservation, counterTrade, createCard, createShow, createWant, dealCards, declineTrade, deleteCard, getShow, getTradeUp, keepTradeUp, listTrades, makeLot, ownValues,
  proposeTrade, refusedTradeUp, registerForShow, removeFromCase, requestReservation, saveBuying, setBuyingFull, setLocation, setQuiet, setStatus, startTradeUp, stopTradeUp, sweepTradeUps, tradeUpDream, tradeUpDreams, tradedUp, unavailableCollectionCards, updateCard,
} from ".";
import { freshDb, makeUser } from "./testkit";

let fan: User, vault: User, slab: User, org: User, other: User;
let show: number, umbreon: number, gengar: number, lugia: number, charizard: number;
/** A card with a value from the vendor's own collection app: the one source that needs no network. */
const card = (u: User, name: string, dollars: number | null, over = {}) => {
  const { id } = createCard(u.id, { name, category: "Pokemon", set_name: "Neo Genesis", intent: "sale_or_trade", ...over });
  if (dollars !== null) getDb().prepare("UPDATE cards SET source = 'collectr', market_cents = ? WHERE id = ?").run(dollars * 100, id);
  return id;
};
const inCase = (u: User, cardId: number) => { addCardsToCase(u.id, show, [cardId]); return (getDb().prepare("SELECT id FROM show_cards WHERE card_id = ?").get(cardId) as { id: number }).id; };
const start = (have: number[], dream = charizard) => startTradeUp(fan.id, show, { dream, have });
const view = () => getTradeUp(fan.id, show)!;
const path = (v = view()) => v.steps.map((s) => `${s.give.map((g) => g.card.name).join("+")} > ${s.vendor}: ${s.get.name}`);
const PATH = ["Umbreon > Vault: Lugia", "Lugia > Slab: Charizard"];
/** The table confirms and marks as done, as it does for any trade. */
const table = (v: User) => { const t = listTrades(v.id).find((x) => x.status === "pending")!; acceptTrade(v.id, t.id); completeTrade(v.id, t.id); return t.id; };
const row = () => getDb().prepare("SELECT plan, updated_at FROM trade_ups WHERE user_id = ?").get(fan.id);

beforeEach(() => {
  freshDb();
  org = makeUser("Org"); vault = makeUser("Vault"); slab = makeUser("Slab"); fan = makeUser("Casey"); other = makeUser("Other");
  show = createShow(org.id, { name: "Hall", starts_on: showToday(null) }).id;
  registerForShow(vault.id, show, "A1"); registerForShow(slab.id, show, "B1");
  umbreon = card(fan, "Umbreon", 100); gengar = card(fan, "Gengar", 90);
  lugia = inCase(vault, card(vault, "Lugia", 105)); charizard = inCase(slab, card(slab, "Charizard", 110));
  createWant(vault.id, { query: "umbreon" }); createWant(slab.id, { query: "lugia" });
});

it("shows the same value for a card as My cards does, lent by the same card in another case", () => {
  const set = { set_name: "Surging Sparks", card_number: "239/191", condition: "NM" }, theirs = card(vault, "Latias ex", null, set), mine = card(fan, "Latias ex", null, set), db = getDb();
  expect(ownValues([mine])[mine]).toBeNull();
  // A source left this for the vendor's copy.
  db.prepare("INSERT INTO card_price_checks (card_id, source, outcome, lookup_key, checked_at) VALUES (?, 'tcgplayer', 'hit', ?, ?)").run(theirs, JSON.stringify(["latias ex", "pokemon", "surging sparks", "239/191", null, "", "nm", "", ""]), new Date().toISOString());
  db.prepare("INSERT INTO card_prices (card_id, source, cents, basis, fetched_at) VALUES (?, 'tcgplayer', 9200, 'Market price', ?)").run(theirs, new Date().toISOString());
  expect(ownValues([mine])[mine]).toEqual({ cents: 9200, source: "tcgplayer" });
  start([mine]);
  expect(view().have.map((h) => [h.card.id, h.value])).toEqual([[mine, ownValues([mine])[mine]]]);
});

describe("what counts as a table wanting a card", () => {
  it("is its want list, and the page says so", () => {
    start([umbreon]);
    expect(path()).toEqual(PATH);
    expect(view().steps.map((s) => [s.booth, s.compare, s.give[0].why, s.give[0].won, s.value])).toEqual([
      ["A1", "About even by the numbers here", "on their want list", false, { cents: 10500, source: "import" }], ["B1", "About even by the numbers here", "on their want list", true, { cents: 11000, source: "import" }],
    ]);
  });
  it("is not a want list that the vendor keeps to themselves, and nothing gives away that there is one", () => {
    setQuiet(slab.id, show, true);
    start([umbreon]);
    expect(path()).toEqual([]);
    expect(view().none!.tip).toMatch(/^Slab has not said what they buy\. All 1 card in their case are Pokémon/);
    expect(JSON.stringify(view())).not.toMatch(/want list|lugia/i);
  });
  it("is what they say they buy, by name before by kind, and never what their case looks like", () => {
    getDb().prepare("DELETE FROM wants").run();
    start([umbreon]);
    expect(path()).toEqual([]);
    saveBuying(slab.id, { says: { kinds: ["pokemon:old"] } });
    expect(path()).toEqual(["Umbreon > Slab: Charizard"]);
    expect(view().steps[0].give[0].why).toBe("they say they buy Pokémon, 1999 to 2003");
    saveBuying(slab.id, { says: { names: ["Umbreon"] } });
    expect(view().steps[0].give[0].why).toBe("they say they buy Umbreon");
    saveBuying(slab.id, { says: { kinds: ["pokemon:old"], form: "slab" } });
    expect(path()).toEqual([]);
    expect(view().none).toMatchObject({ why: "No table here says it looks for Umbreon", tip: "Slab says they buy: Pokémon, 1999 to 2003. Slabs only. A card like that, worth about as much, is your way in." });
  });
  it("is not there on a day they are not buying", () => {
    start([umbreon]);
    setBuyingFull(vault.id, getShow(show)!, true);
    expect(view().changed).toBe("Vault is not buying any more today");
    expect(path()).toEqual([]);
    setBuyingFull(slab.id, getShow(show)!, true);
    expect(view().none!.why).toBe("Slab has Charizard, and says they are not buying any more today");
  });
  it("only gives cards that are open to a trade and there", () => {
    const { card_id } = getDb().prepare("SELECT card_id FROM show_cards WHERE id = ?").get(lugia) as { card_id: number };
    start([umbreon]);
    updateCard(vault.id, card_id, { intent: "for_sale" });
    expect(view()).toMatchObject({ steps: [], changed: "Lugia is not open to a trade" });
    updateCard(vault.id, card_id, { intent: "for_trade" });
    expect(path()).toEqual(PATH);
    setLocation(vault.id, lugia, "off_site");
    expect(view().changed).toBe("Lugia is not at the show");
    setLocation(vault.id, lugia, "behind_case");
    makeLot(vault.id, show, { name: "Birds", showCardIds: [lugia, inCase(vault, card(vault, "Ho-Oh", 50))] } as Parameters<typeof makeLot>[2]);
    expect(view().changed).toBe("Lugia goes together with other cards");
  });
});

describe("who and what is left out", () => {
  it("leaves out their own table and their own cards on it", () => {
    registerForShow(fan.id, show, "C1");
    const mine = inCase(fan, card(fan, "Lugia", 105));
    createWant(fan.id, { query: "umbreon" });
    start([umbreon]);
    expect(path()).toEqual(PATH);
    expect(tradeUpDream(fan.id, show, mine)!.shut).toBe("is your own card");
    expect(() => start([umbreon], mine)).toThrow(/your own card/);
  });
  it("leaves out tables either of the two has blocked", () => {
    start([umbreon]);
    blockPerson(vault.id, fan.id);
    expect(view()).toMatchObject({ steps: [], changed: "The plan cannot go past Vault any more" });
    blockPerson(fan.id, slab.id);
    expect(view().none!.why).toBe("Charizard is at a table you cannot trade with on ShowSwap");
    expect(() => start([umbreon])).toThrow(/cannot trade with/);
  });
  it("only takes their own cards that are there to give, twelve at the most", () => {
    expect(() => start([])).toThrow(/at least one/);
    expect(() => start([(getDb().prepare("SELECT card_id AS id FROM show_cards WHERE id = ?").get(lugia) as { id: number }).id])).toThrow(/no longer in My cards/);
    expect(() => start(Array.from({ length: 13 }, (_, i) => card(fan, `C${i}`, 5)))).toThrow(/12 cards at the most/);
    start([umbreon, umbreon]);
    expect(view().have).toHaveLength(1);
    expect(() => start([umbreon], 9999)).toThrow(/not at this show/);
  });
  it("is nobody else's", () => {
    start([umbreon]);
    for (const u of [vault, slab, other]) expect(getTradeUp(u.id, show)).toBeNull();
    expect(getDb().prepare("SELECT (SELECT COUNT(*) FROM trades) + (SELECT COUNT(*) FROM messages) + (SELECT COUNT(*) FROM notifications WHERE user_id <> ?) AS n").get(fan.id)).toEqual({ n: 0 });
  });
});

describe("values", () => {
  it("says when one is missing, and never puts such a card in the middle", () => {
    const blank = card(fan, "Umbreon", null, { variant: "Holo" });
    start([blank]);
    // Vault looks for it, and whether Lugia would be a step up nobody can say.
    expect(path()).toEqual([]);
    start([blank], lugia);
    expect(view().steps[0]).toMatchObject({ compare: expect.stringContaining("There is no market value for Umbreon, so ShowSwap cannot compare this one"), give: [{ value: null }] });
    getDb().prepare("UPDATE cards SET market_cents = NULL WHERE id = (SELECT card_id FROM show_cards WHERE id = ?)").run(lugia);
    start([umbreon], lugia);
    expect(view().steps[0].compare).toMatch(/no market value for Lugia/);
    start([umbreon]);
    expect(path()).toEqual([]);
  });
  it("says how much they would be short, and that a card is too far off", () => {
    const small = card(fan, "Umbreon", 70, { variant: "Holo" }), tiny = card(fan, "Umbreon", 9, { variant: "Reverse" });
    start([small], lugia);
    expect(view().steps[0].compare).toBe("By the numbers here you would be about $35 short: bring cash or another card");
    start([tiny], lugia);
    expect(view().none).toEqual({ why: "Vault looks for Umbreon, but by the numbers here that is too far from Lugia to call it a trade", tip: "Tick more cards, or a better one." });
  });
});

describe("one trade at a time", () => {
  it("goes through the ordinary trade, once however often it is tapped, and works out the rest from the card they hold then", () => {
    start([umbreon, gengar]);
    tradedUp(fan.id, show, lugia);
    expect(tradedUp(fan.id, show, lugia).say).toBe("Vault has it on their phone and has not confirmed it yet");
    expect(listTrades(vault.id)).toHaveLength(1);
    expect(listTrades(vault.id)[0]).toMatchObject({ status: "pending", give: [{ name: "Lugia" }], get: [{ name: "Umbreon" }] });
    // Nothing about the plan or the dream.
    expect(JSON.stringify([listTrades(vault.id), getDb().prepare("SELECT body FROM messages").all()])).not.toMatch(/charizard|dream|plan/i);
    acceptTrade(vault.id, listTrades(vault.id)[0].id);
    expect(view()).toMatchObject({ changed: "", open: { status: "accepted" } });
    expect(path()).toEqual(PATH);
    expect(tradedUp(fan.id, show, lugia).say).toMatch(/Trade done/);
    completeTrade(vault.id, listTrades(vault.id)[0].id);
    expect(view()).toMatchObject({ steps: [], claim: [{ name: "Lugia" }], rungs: [{ gave: ["Umbreon"], got: ["Lugia"] }] });
    tradedUp(fan.id, show, lugia); tradedUp(fan.id, show, lugia);
    expect(path()).toEqual(["Lugia > Slab: Charizard"]);
    expect(view()).toMatchObject({ changed: "", claim: [], have: [{ card: { name: "Gengar" } }, { card: { name: "Lugia" } }] });
    expect(unavailableCollectionCards([umbreon]).get(umbreon)).toBe("has already been traded");
    expect(listTrades(fan.id)).toHaveLength(1);
    // The old button again: nothing goes out.
    tradedUp(fan.id, show, lugia);
    expect(listTrades(fan.id)).toHaveLength(1);
    tradedUp(fan.id, show, charizard);
    table(slab);
    tradedUp(fan.id, show, charizard);
    expect(view()).toMatchObject({ done: true, steps: [], rungs: [{ got: ["Lugia"] }, { gave: ["Lugia"], got: ["Charizard"] }] });
    expect(view().have.map((h) => h.card.name)).toEqual(["Gengar", "Charizard"]);
  });
  it("sees a trade that was made without the page, and a card that was added there", () => {
    start([umbreon]);
    proposeTrade(fan.id, { attendeeCards: [umbreon], vendorCards: [lugia] });
    table(vault);
    claimDeal(fan.id, dealCards(fan.id)[0].deal);
    expect(path()).toEqual(["Lugia > Slab: Charizard"]);
    expect(view().changed).toBe("");
  });
  it("points to the answer when the table sent back other cards or said no", () => {
    start([umbreon, gengar]);
    tradedUp(fan.id, show, lugia);
    const t = listTrades(vault.id)[0], more = inCase(vault, card(vault, "Pichu", 5));
    counterTrade(vault.id, t.id, { attendeeCards: [umbreon], vendorCards: [lugia, more] });
    expect(view().open).toMatchObject({ status: "pending", byMe: false });
    expect(tradedUp(fan.id, show, lugia).say).toMatch(/other cards/);
    declineTrade(fan.id, listTrades(vault.id).find((x) => x.status === "pending")!.id);
    tradedUp(fan.id, show, lugia);
    declineTrade(vault.id, listTrades(vault.id).find((x) => x.status === "pending")!.id);
    expect(view().open).toMatchObject({ status: "declined" });
    refusedTradeUp(fan.id, show, lugia); refusedTradeUp(fan.id, show, lugia);
    expect(view()).toMatchObject({ steps: [], refused: 1, none: { why: "Nothing is left after the tables that said no" } });
    // Ticked again, they are asked again.
    start([umbreon]);
    expect(path()).toEqual(PATH);
  });
  it("takes back an offer that is out when the table says no, and not one that is agreed", () => {
    start([umbreon]);
    tradedUp(fan.id, show, lugia);
    refusedTradeUp(fan.id, show, lugia);
    expect(listTrades(vault.id)[0].status).toBe("withdrawn");
    start([umbreon]);
    tradedUp(fan.id, show, lugia);
    acceptTrade(vault.id, listTrades(vault.id).find((x) => x.status === "pending")!.id);
    expect(() => refusedTradeUp(fan.id, show, lugia)).toThrow(/Call it off/);
  });
  it("changes when a card is held or sold in the middle, says why, and writes that down only when it was read", () => {
    const pikachu = inCase(vault, card(vault, "Pikachu", 100));
    createWant(slab.id, { query: "pikachu" });
    start([umbreon]);
    const before = row();
    expect(path()).toEqual(PATH);
    confirmReservation(vault.id, requestReservation(other.id, lugia).id);
    expect(view().changed).toBe("Lugia is held for somebody else right now");
    expect(path()).toEqual(["Umbreon > Vault: Pikachu", "Pikachu > Slab: Charizard"]);
    expect(row()).toEqual(before);
    keepTradeUp(fan.id, show);
    expect(view().changed).toBe("");
    // The better one is back, and the plan stays as it was agreed to.
    setStatus(vault.id, lugia, "available");
    expect(path()[0]).toBe("Umbreon > Vault: Pikachu");
    setStatus(vault.id, pikachu, "sold");
    expect(view().changed).toBe("Pikachu has been sold");
    expect(path()).toEqual(PATH);
    removeFromCase(vault.id, lugia);
    keepTradeUp(fan.id, show);
    expect(path()).toEqual([]);
    setStatus(slab.id, charizard, "sold");
    expect(view().none).toEqual({ why: "Charizard has been sold", tip: "Pick another card to dream of." });
    removeFromCase(slab.id, charizard);
    expect(view()).toMatchObject({ dream: { entry: null, name: "Charizard" }, none: { why: "Charizard is no longer in the case" } });
  });
  it("changes when a card of theirs is gone or promised", () => {
    start([umbreon]);
    const mew = inCase(vault, card(vault, "Mew", 100));
    const t = proposeTrade(fan.id, { attendeeCards: [umbreon], vendorCards: [mew] });
    acceptTrade(vault.id, t.id);
    expect(view().changed).toBe("Umbreon is promised in another trade");
    expect(view().have[0].gone).toBe("is promised in another trade");
    deleteCard(fan.id, card(fan, "Nothing", 1));
    completeTrade(vault.id, t.id);
    expect(view()).toMatchObject({ claim: [{ name: "Mew" }] });
    tradedUp(fan.id, show, lugia);
    expect(view()).toMatchObject({ steps: [], none: { why: expect.stringContaining("No table here says it looks for Mew") } });
  });
  it("goes three trades, each from the card that was won before", () => {
    // Slab wants the Lugia no longer, but a Ho-Oh that Third has, and Third wants the Lugia.
    getDb().prepare("DELETE FROM wants WHERE user_id = ?").run(slab.id);
    const third = makeUser("Third");
    registerForShow(third.id, show, "C1");
    const hooh = inCase(third, card(third, "Ho-Oh", 108));
    createWant(third.id, { query: "lugia" }); createWant(slab.id, { query: "ho-oh" });
    start([umbreon]);
    const all = ["Umbreon > Vault: Lugia", "Lugia > Third: Ho-Oh", "Ho-Oh > Slab: Charizard"];
    for (const [i, [who, get]] of ([[vault, lugia], [third, hooh], [slab, charizard]] as const).entries()) {
      expect(path()).toEqual(all.slice(i));
      expect(view().steps[0].compare).toBe("About even by the numbers here");
      tradedUp(fan.id, show, get); table(who); tradedUp(fan.id, show, get);
      expect(view().changed).toBe("");
    }
    expect(view()).toMatchObject({ done: true, rungs: [{}, {}, {}] });
  });
  it("keeps the ladder when other cards are ticked on the way, and a won card they would rather keep", () => {
    start([umbreon]);
    tradedUp(fan.id, show, lugia);
    table(vault);
    tradedUp(fan.id, show, lugia);
    const mine = view().have[0].card.id;
    start([gengar]);
    expect(view()).toMatchObject({ steps: [], rungs: [{ gave: ["Umbreon"], got: ["Lugia"] }], have: [{ card: { name: "Gengar" } }] });
    start([gengar, mine]);
    expect(path()).toEqual(["Lugia > Slab: Charizard"]);
  });
});

it("offers what is on their want list and open to a trade as a dream", () => {
  expect(tradeUpDreams(fan.id, show)).toEqual([]);
  createWant(fan.id, { query: "charizard" }); createWant(fan.id, { query: "umbreon" });
  expect(tradeUpDreams(fan.id, show).map((d) => d.entry.name)).toEqual(["Charizard"]);
});
it("has nothing for somebody with nothing, and is quick for somebody with 2,000 cards", () => {
  expect(getTradeUp(other.id, show)).toBeNull();
  expect(() => startTradeUp(other.id, show, { dream: charizard, have: [] })).toThrow(/at least one/);
  expect(() => keepTradeUp(other.id, show)).toThrow(/no plan/);
  for (let i = 0; i < 2000; i++) card(fan, `Card ${i}`, 10);
  const from = performance.now();
  start([umbreon, gengar]);
  expect(path()).toEqual(PATH);
  expect(performance.now() - from).toBeLessThan(1_500);
});
it("goes when they stop, and after the show", () => {
  start([umbreon]);
  stopTradeUp(fan.id, show);
  expect(getTradeUp(fan.id, show)).toBeNull();
  start([umbreon]);
  expect(getTradeUp(fan.id, show, new Date(Date.now() + 3 * 86_400_000))).toBeNull();
  sweepTradeUps(new Date(Date.now() + 5 * 86_400_000));
  expect(row()).toBeUndefined();
});
