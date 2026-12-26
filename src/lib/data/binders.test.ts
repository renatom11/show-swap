// Two people, two phones. What each may learn about the other, and that cards move once, all together, and only when both have said so.
import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import { showToday } from "@/lib/format";
import type { Card, Show, User } from "@/lib/types";
import {
  BINDER_CODE_OFF, MAX_SHOWN, addCardsToCase, answerBinders, getCase, handoverDesk, joinLoop, loopBoard, saveLoopOffers, setStatus, startMissing, takeByCode, bulkUpdateCase, binderNews, blockPerson, cardJourney, closeBinders, confirmReservation, createCard, createShow, createWant, deleteAccount, deleteCard, getBinders, getPassport, hideSaleCards, showSaleCards,
  giveBack, joinBinders, listNotifications, makeLot, openBinders, registerForShow, requestReservation, setLocation, startSet, swapPick, sweepBinders, takeBack, updateCard, weSwapped, type BinderView,
} from ".";
import { CODE_MINUTES, MAX_PER_WISH, MOST_PER_PAIR, OPEN_MS } from "./binders";
import { freshDb, makeUser } from "./testkit";

const ZONE = "America/Detroit";
let casey: User, dee: User, show: Show;
const now = new Date(`${showToday(ZONE)}T16:00:00Z`);
const min = (n: number) => new Date(now.getTime() + n * 60_000);
type Is<S extends BinderView["state"]> = Extract<BinderView, { state: S }>;
function view<S extends BinderView["state"]>(u: User, state: S, at = now): Is<S> {
  const v = getBinders(u.id, show.id, at);
  expect(v.state).toBe(state);
  return v as Is<S>;
}
const own = (u: User, name: string, o: Partial<Card> & { cents?: number } = {}) => {
  const { cents, ...card } = o;
  const id = createCard(u.id, { name, category: "Pokemon", intent: "for_trade", ...card }).id;
  if (cents) getDb().prepare("UPDATE cards SET market_cents = ?, source = 'collectr', dedupe_key = 'k' || id WHERE id = ?").run(cents, id);
  return id;
};
const want = (u: User, query: string) => createWant(u.id, { query });
const code = (u: User, at = now) => { openBinders(u.id, show.id, at); return view(u, "code", at).code; };
const names = (l: { card: { name: string } }[]) => l.map((c) => c.card.name).sort();
/** Both have said yes. Returns the number of what they opened. */
function sit(host: User, guest: User, at = now): number {
  joinBinders(guest.id, show.id, code(host, at), at);
  const { id } = view(host, "asked", at);
  answerBinders(host.id, id, at);
  return id;
}
const say = (u: User, id: number, at = now) => weSwapped(u.id, id, view(u, "open", at).rev, true, at);
const cardsOf = (u: User) => (getDb().prepare("SELECT name FROM cards WHERE owner_id = ? AND quantity > 0 ORDER BY name").all(u.id) as { name: string }[]).map((c) => c.name);
const count = (table: string) => (getDb().prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;

beforeEach(() => {
  freshDb();
  casey = makeUser("Casey"); dee = makeUser("Dee");
  show = createShow(makeUser("Org").id, { name: "Big Show", starts_on: showToday(ZONE), ends_on: showToday(ZONE), timezone: ZONE });
});
/** Casey's Lugia for Dee's Umbreon, and a card of each that is nobody's business. */
function simple() {
  const lugia = own(casey, "Lugia", { cents: 4200 }), umbreon = own(dee, "Umbreon", { cents: 4500 });
  own(casey, "Pikachu Illustrator"); own(dee, "Secret Charizard");
  want(casey, "umbreon"); want(dee, "lugia");
  return { lugia, umbreon };
}

describe("before both have said yes", () => {
  it("shows nothing to either, and does not tell the guest whose code it was", () => {
    simple();
    const c = code(casey);
    expect(view(dee, "none")).toEqual({ state: "none", closed: false });
    joinBinders(dee.id, show.id, c, now);
    expect(view(dee, "asked")).toMatchObject({ guest: null });
    expect(view(casey, "asked")).toMatchObject({ guest: "Dee" });
    expect(view(casey, "asked").pin).toBe(view(dee, "asked").pin);
    for (const u of [casey, dee]) expect(JSON.stringify(view(u, "asked"))).not.toMatch(/Lugia|Umbreon|Casey|Charizard|Illustrator/);
    // Not even in the database is there anything yet.
    expect(getDb().prepare("SELECT cards, code FROM binder_swaps").get()).toEqual({ cards: "[]", code: "" });
    // The guest cannot say yes for the host.
    expect(() => answerBinders(dee.id, view(dee, "asked").id, now)).toThrow(/other person/);
    expect(() => swapPick(dee.id, view(dee, "asked").id, 1, true, now)).toThrow(/closed/);
  });
  it("gives whoever photographed the code nothing when the host says no", () => {
    simple();
    joinBinders(dee.id, show.id, code(casey), now);
    closeBinders(casey.id, view(casey, "asked").id);
    // The clock of a close is the real one, so only that it is over is asked here.
    expect(getDb().prepare("SELECT status, cards FROM binder_swaps").get()).toEqual({ status: "ended", cards: "[]" });
    expect(() => answerBinders(casey.id, 1, now)).toThrow(/closed/);
  });
  it("lets a code work once, for a few minutes, and says the same whatever is wrong", () => {
    const sam = makeUser("Sam"), c = code(casey);
    expect(c).toMatch(/^[2-9A-HJ-NP-TW-Z]{6}$/);
    const no = (u: User, raw: string, at = now) => expect(() => joinBinders(u.id, show.id, raw, at)).toThrow(BINDER_CODE_OFF);
    no(dee, "ZZZZZZ"); no(dee, c, min(CODE_MINUTES));
    blockPerson(casey.id, sam.id);
    no(sam, c);
    const other = createShow(makeUser("Org2").id, { name: "Other", starts_on: showToday(ZONE), timezone: ZONE });
    expect(() => joinBinders(dee.id, other.id, c, now)).toThrow(BINDER_CODE_OFF);
    expect(() => joinBinders(casey.id, show.id, c, now)).toThrow(/your own code/);
    // Small letters and spaces are fine.
    joinBinders(dee.id, show.id, ` ${c.slice(0, 3).toLowerCase()} ${c.slice(3)}`, min(CODE_MINUTES - 1));
    no(makeUser("Riley"), c);
    // The same phone again is not told off.
    joinBinders(dee.id, show.id, c, min(CODE_MINUTES - 1));
    expect(view(casey, "asked", min(CODE_MINUTES)).guest).toBe("Dee");
  });
  it("runs out when the host does not answer, and a new code ends the old one", () => {
    const first = code(casey), second = code(casey);
    expect(() => joinBinders(dee.id, show.id, first, now)).toThrow(BINDER_CODE_OFF);
    joinBinders(dee.id, show.id, second, now);
    const { id } = view(casey, "asked");
    expect(() => answerBinders(casey.id, id, min(CODE_MINUTES))).toThrow(/closed/);
    expect(view(dee, "none", min(CODE_MINUTES))).toMatchObject({ closed: false });
  });
  it("stops guessing", () => {
    const at = new Date(), c = (openBinders(casey.id, show.id, at), view(casey, "code", at).code);
    for (let i = 0; i < 10; i++) expect(() => joinBinders(dee.id, show.id, "ZZZZZ2", at)).toThrow(BINDER_CODE_OFF);
    expect(() => joinBinders(dee.id, show.id, c, at)).toThrow(/wrong codes/);
  });
  it("is only for a show that is on", () => {
    const later = createShow(casey.id, { name: "Later", starts_on: "2099-01-01" }), past = createShow(casey.id, { name: "Past", starts_on: "2020-01-01" });
    expect(() => openBinders(casey.id, later.id, now)).toThrow(/first day/);
    expect(() => openBinders(casey.id, past.id, now)).toThrow(/over/);
  });
});

describe("what they see", () => {
  it("is only what one marked for trade and the other looks for", () => {
    simple();
    own(dee, "Umbreon VMAX", { intent: "pc" }); own(dee, "Umbreon Gold Star", { intent: "for_sale" }); own(dee, "Umbreon Prime", { intent: "sale_or_trade" });
    const id = sit(casey, dee), v = view(casey, "open");
    expect([names(v.mine), names(v.theirs), v.other]).toEqual([["Lugia"], ["Umbreon", "Umbreon Prime"], "Dee"]);
    // Their own words for what they look for, never the other's.
    expect(v.theirs[0]).toMatchObject({ why: "want", wish: "umbreon" });
    expect(v.mine[0]).toMatchObject({ why: "want", wish: null });
    expect(JSON.stringify(v)).not.toMatch(/VMAX|Gold Star|Illustrator|Charizard/);
    // The one that is for sale only is told to Dee, whose it is, and to nobody else.
    expect(JSON.stringify({ ...view(dee, "open"), offer: [] })).not.toMatch(/VMAX|Gold Star|Illustrator|Charizard/);
    expect(view(dee, "open").offer.map((c) => c.name)).toEqual(["Umbreon Gold Star"]);
    expect(id).toBe(v.id);
  });
  it("carries nothing from a card that is not printed on it", () => {
    simple();
    getDb().prepare("UPDATE cards SET notes = 'paid 12 for it', cert_number = '77' WHERE owner_id = ?").run(dee.id);
    sit(casey, dee);
    expect(JSON.stringify(view(casey, "open"))).not.toMatch(/paid|"77"|notes|quantity|owner/);
  });
  it("finds missing cards of a set", () => {
    const base = { set_name: "Base Set", category: "Pokemon" };
    own(casey, "Abra", { ...base, card_number: "43/102" });
    startSet(casey.id, (getDb().prepare("SELECT set_key AS k FROM card_slots").get() as { k: string }).k);
    getDb().prepare("UPDATE set_chases SET checklist = '1-102', total = 102").run();
    own(dee, "Alakazam", { ...base, card_number: "1/102" }); own(dee, "Abra", { ...base, card_number: "43/102" });
    sit(casey, dee);
    expect(view(casey, "open").theirs.map((c) => [c.card.name, c.why, c.wish])).toEqual([["Alakazam", "set", "Base Set"]]);
    expect(view(dee, "open").mine[0]).toMatchObject({ why: "set", wish: null });
  });
  it("cannot be used to fish: a few cards a want, a dozen in all, and no word of the rest", () => {
    const kinds = ["Lugia", "Mewtwo", "Gengar", "Snorlax", "Eevee"];
    for (const k of kinds) { for (let i = 0; i < 9; i++) own(dee, `${k} ${"abcdefghi"[i]}`); want(casey, k); }
    // One that got into the list before such wants were refused.
    getDb().prepare("INSERT INTO wants (user_id, query, form, created_at) VALUES (?, 'pokemon', 'any', '')").run(casey.id);
    sit(casey, dee);
    const v = view(casey, "open");
    expect(v.theirs).toHaveLength(MAX_SHOWN);
    for (const k of kinds) expect(v.theirs.filter((c) => c.card.name.startsWith(k)).length).toBeLessThanOrEqual(MAX_PER_WISH);
    expect(new Set(v.theirs.map((c) => c.wish)).size).toBe(kinds.length);
    expect(Object.keys(v).sort()).toEqual(["id", "marked", "me", "mine", "offer", "other", "rev", "state", "theirs", "they"]);
    // Another want now brings nothing: a dozen is a dozen for as long as it is open, also when some have gone since.
    want(casey, "dragonite"); own(dee, "Dragonite");
    expect(names(view(casey, "open").theirs)).not.toContain("Dragonite");
    for (const c of v.theirs.slice(0, 5)) updateCard(dee.id, c.card.id, { intent: "pc" });
    want(casey, "secret charizard"); own(dee, "Secret Charizard");
    expect(view(casey, "open").theirs).toHaveLength(MAX_SHOWN - 5);
  });
  it("can be looked at three times by the same two, whoever shows the code", () => {
    simple();
    for (let i = 0; i < MOST_PER_PAIR; i++) sit(i % 2 ? casey : dee, i % 2 ? dee : casey, min(i));
    expect(() => sit(casey, dee, min(9))).toThrow(/three hours/);
    sit(casey, makeUser("Sam"), min(10));
    sit(casey, dee, new Date(now.getTime() + OPEN_MS + 3 * 60_000));
  });
  it("leaves out what is held, in a lot, or at home", () => {
    const vault = makeUser("Vault"), sam = makeUser("Sam");
    const reg = registerForShow(vault.id, show.id, "A1").id;
    const ids = ["Held Mew", "Home Mew", "Free Mew", "Lot Mew", "Lot Mew Two"].map((n) => own(vault, n, { intent: "sale_or_trade" }));
    addCardsToCase(vault.id, show.id, ids);
    const at = (n: string) => (getDb().prepare("SELECT sc.id FROM show_cards sc JOIN cards c ON c.id = sc.card_id WHERE c.name = ? AND sc.show_vendor_id = ?").get(n, reg) as { id: number }).id;
    confirmReservation(vault.id, requestReservation(sam.id, at("Held Mew")).id);
    setLocation(vault.id, at("Home Mew"), "off_site");
    makeLot(vault.id, show.id, { name: "Two Mews", showCardIds: [at("Lot Mew"), at("Lot Mew Two")] });
    want(casey, "mew"); want(sam, "mew");
    sit(casey, vault);
    expect(names(view(casey, "open").theirs)).toEqual(["Free Mew"]);
    // Sam has it on hold, so for Sam it is there.
    sit(sam, vault, min(1));
    expect(names(view(sam, "open", min(1)).theirs)).toEqual(["Free Mew", "Held Mew"]);
  });
  it("starts with a fair swap, and shows a card without a value without counting it", () => {
    simple();
    own(dee, "Umbreon Star"); own(casey, "Lugia Neo", { cents: 90000 });
    sit(casey, dee);
    const v = view(casey, "open");
    expect(v.mine.filter((c) => c.in).map((c) => c.card.name)).toEqual(["Lugia"]);
    expect(v.theirs.filter((c) => c.in).map((c) => c.card.name)).toEqual(["Umbreon"]);
    expect(v.theirs.find((c) => c.card.name === "Umbreon Star")).toMatchObject({ value: null, in: false });
    expect(v.mine.find((c) => c.in)!.value).toEqual({ cents: 4200, source: "import" });
  });
});

describe("cards that are marked for sale only", () => {
  /** Leo pasted a list, so all of it is for sale. Jin looks for two of them. */
  const pasted = () => {
    const mewtwo = own(dee, "Mewtwo", { intent: "for_sale" }), venusaur = own(dee, "Venusaur ex", { intent: "for_sale" });
    own(dee, "Mewtwo Gold", { intent: "pc" }); own(dee, "Snorlax", { intent: "for_sale" });
    want(casey, "mewtwo"); want(casey, "venusaur");
    return { mewtwo, venusaur };
  };
  const seenBy = (u: User) => JSON.stringify([view(u, "open"), binderNews(u.id, now)]);
  it("are told to their owner alone, and shown with one tap, with a way back", () => {
    const { mewtwo, venusaur } = pasted(), id = sit(casey, dee);
    expect(view(dee, "open").offer.map((c) => c.name).sort()).toEqual(["Mewtwo", "Venusaur ex"]);
    // The other one's page and version are those of somebody who has nothing at all.
    expect(view(casey, "open")).toMatchObject({ theirs: [], mine: [], offer: [], marked: [] });
    expect(seenBy(casey)).not.toMatch(/Mewtwo|Venusaur|Snorlax/);
    expect(() => swapPick(casey.id, id, mewtwo, true, now)).toThrow("That card is not part of this");
    expect(() => swapPick(casey.id, id, 9999, true, now)).toThrow("That card is not part of this");
    // Nobody can show them for their owner, and a card that was not asked about stays as it is.
    showSaleCards(casey.id, id, [mewtwo, venusaur], now);
    expect(view(casey, "open").theirs).toEqual([]);
    const before = binderNews(casey.id, now);
    showSaleCards(dee.id, id, [mewtwo, venusaur, 9999], now);
    expect(binderNews(casey.id, now)).not.toBe(before);
    expect(names(view(casey, "open").theirs)).toEqual(["Mewtwo", "Venusaur ex"]);
    expect(view(dee, "open")).toMatchObject({ offer: [], marked: expect.arrayContaining([{ id: mewtwo, name: "Mewtwo" }]) });
    expect(view(casey, "open").marked).toEqual([]);
    const marks = () => (getDb().prepare("SELECT name, intent FROM cards WHERE owner_id = ? ORDER BY id").all(dee.id) as { name: string; intent: string }[]).map((c) => c.intent);
    expect(marks()).toEqual(["sale_or_trade", "sale_or_trade", "pc", "for_sale"]);
    swapPick(casey.id, id, mewtwo, true, now); say(casey, id);
    hideSaleCards(dee.id, id, now);
    expect(marks()).toEqual(["for_sale", "for_sale", "pc", "for_sale"]);
    expect(view(casey, "open")).toMatchObject({ theirs: [], me: false });
    expect(view(dee, "open")).toMatchObject({ they: false, marked: [] });
    expect(view(dee, "open").offer).toHaveLength(2);
  });
  it("leave no trace on the other phone while one of them does nothing about it", () => {
    want(casey, "mewtwo"); own(dee, "Snorlax", { intent: "for_sale" });
    sit(casey, dee);
    const before = seenBy(casey);
    own(dee, "Mewtwo", { intent: "for_sale" });
    expect(view(dee, "open").offer).toHaveLength(1);
    expect(seenBy(casey)).toBe(before);
  });
  it("are not brought up when they cannot change hands, or belong to the collection", () => {
    const reg = registerForShow(dee.id, show.id, "A1").id, held = own(dee, "Mewtwo Held", { intent: "for_sale" });
    own(dee, "Mewtwo Kept", { intent: "pc" });
    addCardsToCase(dee.id, show.id, [held]);
    confirmReservation(dee.id, requestReservation(makeUser("Sam").id, getCase(reg)[0].show_card_id).id);
    want(casey, "mewtwo");
    sit(casey, dee);
    expect(view(dee, "open").offer).toEqual([]);
  });
  it("stay for sale when the other one has closed it before the tap", () => {
    const { mewtwo } = pasted(), at = new Date(), id = sit(casey, dee, at);
    closeBinders(casey.id, id);
    expect(() => showSaleCards(dee.id, id, [mewtwo], at)).toThrow(/closed/);
    expect(() => hideSaleCards(dee.id, id, at)).toThrow(/closed/);
    expect(getDb().prepare("SELECT intent FROM cards WHERE id = ?").get(mewtwo)).toEqual({ intent: "for_sale" });
    expect(getBinders(dee.id, show.id, at)).toEqual({ state: "none", closed: true });
    expect(binderNews(dee.id, at)).toMatch(/^\d+\.\d+$/);
  });
  it("keep the mark after a close, and are there at once the next time", () => {
    const { mewtwo } = pasted(), at = new Date(), id = sit(casey, dee, at);
    showSaleCards(dee.id, id, [mewtwo], at);
    closeBinders(dee.id, id);
    sit(casey, dee, at);
    expect(names(view(casey, "open", at).theirs)).toEqual(["Mewtwo"]);
    expect(view(dee, "open", at)).toMatchObject({ offer: [{ name: "Venusaur ex" }], marked: [] });
  });
});

describe("while it is open", () => {
  it("takes up a card marked for trade, one taken out, a new card and a new want, on both phones", () => {
    const lugia = own(dee, "Lugia", { intent: "pc" });
    want(casey, "lugia");
    sit(casey, dee);
    let last = [casey, dee].map((u) => binderNews(u.id, now));
    const moved = () => { const next = [casey, dee].map((u) => binderNews(u.id, now)), out = next.map((n, i) => n !== last[i]); last = next; return out; };
    expect(moved()).toEqual([false, false]);
    updateCard(dee.id, lugia, { intent: "for_trade" });
    expect(moved()).toEqual([true, true]);
    expect(names(view(casey, "open").theirs)).toEqual(["Lugia"]);
    updateCard(dee.id, lugia, { intent: "pc" });
    expect(moved()).toEqual([true, true]);
    expect(view(casey, "open").theirs).toEqual([]);
    updateCard(dee.id, lugia, { intent: "for_trade" });
    own(casey, "Umbreon"); moved();
    want(dee, "umbreon");
    expect(moved()).toEqual([true, true]);
    expect([names(view(dee, "open").mine), names(view(dee, "open").theirs)]).toEqual([["Lugia"], ["Umbreon"]]);
    // What somebody else does moves nothing here.
    own(makeUser("Sam"), "Lugia");
    expect(moved()).toEqual([false, false]);
  });
  it("starts with a fair swap once there is one, and leaves alone what somebody has tapped", () => {
    want(casey, "umbreon"); want(dee, "lugia");
    own(casey, "Lugia", { cents: 4200 });
    const id = sit(casey, dee), umbreon = own(dee, "Umbreon");
    getDb().prepare("UPDATE cards SET market_cents = 4500, source = 'collectr', updated_at = '2099' WHERE id = ?").run(umbreon);
    expect(view(casey, "open").theirs).toMatchObject([{ in: true }]);
    expect(view(casey, "open").rev).toBe(1);
    swapPick(casey.id, id, umbreon, false, now);
    say(casey, id);
    own(dee, "Umbreon Two");
    expect(view(casey, "open")).toMatchObject({ rev: 2, me: true });
    expect(view(casey, "open").theirs.map((c) => c.in)).toEqual([false, false]);
  });
});

describe("the swap", () => {
  it("follows on both phones, and moves the cards when both have said so", () => {
    const { lugia, umbreon } = simple(), id = sit(casey, dee), news = binderNews(dee.id, now);
    const star = view(casey, "open");
    expect(star.rev).toBe(1);
    swapPick(casey.id, id, umbreon, false, now);
    expect(binderNews(dee.id, now)).not.toBe(news);
    expect(view(dee, "open").mine[0].in).toBe(false);
    swapPick(dee.id, id, umbreon, true, now); swapPick(dee.id, id, umbreon, true, now);
    expect(view(dee, "open").rev).toBe(3);
    expect(say(casey, id)).toEqual({ ok: true });
    expect([view(casey, "open").me, view(dee, "open").they]).toEqual([true, true]);
    expect(cardsOf(casey)).toEqual(["Lugia", "Pikachu Illustrator"]);
    expect(say(dee, id)).toEqual({ ok: true });
    expect([cardsOf(casey), cardsOf(dee)]).toEqual([["Pikachu Illustrator", "Umbreon"], ["Lugia", "Secret Charizard"]]);
    const done = view(casey, "done");
    expect([done.other, done.gave, done.got.map((g) => g.title)]).toEqual(["Dee", ["Lugia"], ["Umbreon"]]);
    // It is a handover like any other: a passport that names no visitor, and a way back.
    const got = done.got[0].card_id!;
    expect(cardJourney(casey.id, got).from).toMatchObject({ show_name: "Big Show", can_give_back: true });
    expect(JSON.stringify(getPassport(got))).not.toMatch(/Dee|Casey/);
    expect(getDb().prepare("SELECT cards FROM binder_swaps").get()).toEqual({ cards: "[]" });
    giveBack(casey.id, got, now);
    expect(cardsOf(dee)).toContain("Umbreon");
    const gone = cardJourney(casey.id, lugia).gone!;
    takeBack(casey.id, gone.handover_id, now);
    expect(cardsOf(casey)).toEqual(["Lugia", "Pikachu Illustrator"]);
  });
  it("happens once, however often and however close together they tap", () => {
    simple();
    const id = sit(casey, dee), rev = view(casey, "open").rev;
    // One person twice is still one person.
    expect([weSwapped(casey.id, id, rev, true, now), weSwapped(casey.id, id, rev, true, now)]).toEqual([{ ok: true }, { ok: true }]);
    expect(count("handovers")).toBe(0);
    expect(view(dee, "open")).toMatchObject({ me: false, they: true });
    // Both phones at the same moment, each twice.
    for (const u of [dee, casey, dee, casey]) expect(weSwapped(u.id, id, rev, true, now)).toEqual({ ok: true });
    expect(count("handovers")).toBe(2);
    expect([cardsOf(casey).length, cardsOf(dee).length]).toEqual([2, 2]);
    expect(() => swapPick(casey.id, id, 1, true, now)).toThrow(/closed/);
  });
  it("never counts a yes for cards that changed since", () => {
    const { umbreon } = simple(), extra = own(dee, "Umbreon Two"), id = sit(casey, dee);
    const seen = view(casey, "open").rev;
    say(casey, id);
    swapPick(dee.id, id, extra, true, now);
    expect(view(dee, "open")).toMatchObject({ me: false, they: false });
    // Casey's tap was on its way when Dee added a card.
    expect(weSwapped(casey.id, id, seen, true, now)).toMatchObject({ ok: false });
    say(dee, id);
    expect(count("handovers")).toBe(0);
    weSwapped(dee.id, id, view(dee, "open").rev, false, now);
    say(casey, id);
    expect(count("handovers")).toBe(0);
    say(dee, id);
    expect(cardsOf(casey)).toEqual(["Pikachu Illustrator", "Umbreon", "Umbreon Two"]);
    expect(umbreon).toBeGreaterThan(0);
  });
  it("moves nothing at all when a card was sold, held, kept or deleted meanwhile", () => {
    const vault = makeUser("Vault"), sam = makeUser("Sam");
    registerForShow(vault.id, show.id, "A1");
    const ids = ["Mew One", "Mew Two", "Mew Three", "Mew Four", "Mew Five"].map((n) => own(vault, n, { intent: "sale_or_trade" }));
    addCardsToCase(vault.id, show.id, ids);
    own(casey, "Lugia"); want(casey, "mew"); want(vault, "lugia");
    // Four cards a want, so another want for the fifth.
    want(casey, "mew five");
    const entry = (card: number) => (getDb().prepare("SELECT id FROM show_cards WHERE card_id = ?").get(card) as { id: number }).id;
    const id = sit(casey, vault);
    expect(names(view(casey, "open").theirs)).toHaveLength(5);
    const lugia = view(casey, "open").mine[0].card.id;
    swapPick(casey.id, id, lugia, true, now);
    const spoil: [number, () => void][] = [
      [ids[0], () => void bulkUpdateCase(vault.id, [entry(ids[0])], { status: "sold" })],
      [ids[1], () => void confirmReservation(vault.id, requestReservation(sam.id, entry(ids[1])).id)],
      [ids[2], () => void updateCard(vault.id, ids[2], { intent: "pc" })],
      [ids[3], () => void deleteCard(vault.id, ids[3])],
    ];
    for (const [card, go] of spoil) {
      swapPick(casey.id, id, card, true, now);
      const rev = view(casey, "open").rev;
      weSwapped(casey.id, id, rev, true, now);
      go();
      // It is off both phones at once, and a phone that has not looked yet is told.
      expect(view(vault, "open").mine.some((c) => c.card.id === card)).toBe(false);
      expect(weSwapped(vault.id, id, rev, true, now)).toMatchObject({ ok: false, message: expect.stringMatching(/no longer free/) });
      expect(view(casey, "open")).toMatchObject({ me: false, they: false });
      expect(count("handovers")).toBe(0);
    }
    swapPick(casey.id, id, ids[4], true, now);
    say(casey, id); say(vault, id);
    expect(cardsOf(casey)).toEqual(["Mew Five"]);
    // The vendor's case says traded, and the passport names their booth.
    expect(getDb().prepare("SELECT status FROM show_cards WHERE card_id = ?").get(ids[4])).toEqual({ status: "traded" });
    expect(JSON.stringify(getPassport(view(casey, "done").got[0].card_id!))).toMatch(/Vault/);
  });
  it("gives one copy of several, and leaves nothing behind but the handover", () => {
    const lugia = own(casey, "Lugia", { quantity: 3 });
    want(dee, "lugia");
    const id = sit(casey, dee);
    expect(weSwapped(casey.id, id, 1, true, now)).toMatchObject({ ok: false });
    swapPick(dee.id, id, lugia, true, now);
    say(casey, id); say(dee, id);
    expect(getDb().prepare("SELECT quantity FROM cards WHERE id = ?").get(lugia)).toEqual({ quantity: 2 });
    expect(cardsOf(dee)).toEqual(["Lugia"]);
    expect([casey, dee].flatMap((u) => listNotifications(u.id).filter((n) => /binder|swap/i.test(n.text)))).toEqual([]);
    sweepBinders(new Date(now.getTime() + OPEN_MS));
    expect([count("binder_swaps"), count("handovers"), count("threads"), count("trades")]).toEqual([0, 1, 0, 0]);
  });
});

describe("how it ends", () => {
  it("closes for both when one closes it, or leaves for somebody else", () => {
    simple();
    const at = new Date(), sam = makeUser("Sam"), id = sit(casey, dee, at);
    closeBinders(sam.id, id);
    expect(view(dee, "open", at).id).toBe(id);
    closeBinders(casey.id, id);
    expect(view(dee, "none", at)).toEqual({ state: "none", closed: true });
    expect(() => weSwapped(dee.id, id, 1, true, at)).toThrow(/closed/);
    const again = sit(casey, dee, at);
    code(casey, at);
    expect(getDb().prepare("SELECT status, cards FROM binder_swaps WHERE id = ?").get(again)).toEqual({ status: "ended", cards: "[]" });
  });
  it("shows the one they are in, also when its code is older than their last swap", () => {
    simple();
    const at = new Date(), sam = makeUser("Sam"), c = (openBinders(casey.id, show.id, at), view(casey, "code", at).code);
    const other = sit(dee, sam, at);
    closeBinders(dee.id, other);
    joinBinders(dee.id, show.id, c, at);
    expect(view(dee, "asked", at).id).toBeLessThan(other);
  });
  it("is gone after three hours", () => {
    simple();
    const id = sit(casey, dee), late = new Date(now.getTime() + OPEN_MS);
    expect(view(dee, "none", late).closed).toBe(false);
    expect(() => weSwapped(dee.id, id, 1, true, late)).toThrow(/closed/);
    expect(binderNews(dee.id, late)).toBe("");
    sweepBinders(late);
    expect(count("binder_swaps")).toBe(0);
  });
  it("ends with a block, and reads like a change of mind", () => {
    simple();
    const at = new Date(), id = sit(casey, dee, at);
    weSwapped(casey.id, id, 1, true, at);
    blockPerson(dee.id, casey.id);
    expect(view(casey, "none", at)).toEqual({ state: "none", closed: true });
    expect(() => weSwapped(casey.id, id, 1, true, at)).toThrow("These two binders are closed");
    expect(count("handovers")).toBe(0);
    openBinders(casey.id, show.id, at);
    expect(() => joinBinders(dee.id, show.id, view(casey, "code", at).code, at)).toThrow(BINDER_CODE_OFF);
  });
  it("ends when an account is paused or deleted in the middle, at every step", () => {
    simple();
    const at = new Date();
    for (const step of ["code", "asked", "open"]) {
      const gone = makeUser("Gone");
      own(gone, "Umbreon Gone");
      if (step === "code") code(gone, at);
      if (step === "asked") joinBinders(gone.id, show.id, code(casey, at), at);
      if (step === "open") sit(casey, gone, at);
      deleteAccount(gone.id, "password1");
      expect(getBinders(casey.id, show.id, at).state, step).toBe("none");
      expect(getDb().prepare("SELECT COUNT(*) AS n FROM binder_swaps WHERE host_id = ? OR guest_id = ?").get(gone.id, gone.id)).toEqual({ n: 0 });
    }
    const id = sit(casey, dee, at);
    getDb().prepare("INSERT INTO accounts_off (user_id, why, note, at) VALUES (?, 'paused', '', '')").run(dee.id);
    expect(weSwapped(casey.id, id, 1, true, at)).toMatchObject({ ok: false });
    expect(count("handovers")).toBe(0);
  });
  it("keeps what was swapped when one of them leaves afterwards", () => {
    simple();
    const id = sit(casey, dee);
    say(casey, id); say(dee, id);
    deleteAccount(dee.id, "password1");
    expect(cardsOf(casey)).toContain("Umbreon");
  });
});

describe("a card that is also somewhere else", () => {
  const lugiaFor = (o: Partial<Card> = {}) => { const id = own(casey, "Lugia", o); want(dee, "lugia"); return id; };
  const swap = (card: number) => { const id = sit(casey, dee); swapPick(dee.id, id, card, true, now); expect([say(casey, id), say(dee, id)]).toEqual([{ ok: true }, { ok: true }]); };
  it("one of two copies is sold and waits for its buyer: the swap of the other leaves that sale alone", () => {
    const cy = makeUser("Cy"), reg = registerForShow(casey.id, show.id, "A1").id, card = lugiaFor({ quantity: 2 });
    addCardsToCase(casey.id, show.id, [card]);
    const [entry] = getCase(reg);
    setStatus(casey.id, entry.show_card_id, "sold");
    const desk = handoverDesk(casey.id, entry.show_card_id);
    swap(card);
    // Both copies are gone, each its own way.
    expect(getCase(reg).map((e) => e.status).sort()).toEqual(["sold", "traded"]);
    expect(takeByCode(cy.id, desk.state === "code" ? desk.code : "")).toMatchObject({ ok: true });
    expect([cardsOf(casey), cardsOf(dee), cardsOf(cy)]).toEqual([[], ["Lugia"], ["Lugia"]]);
  });
  it("ends a three-way trade that somebody was asked about, also for a card in no case", () => {
    const cy = makeUser("Cy"), card = lugiaFor(), umbreon = own(cy, "Umbreon");
    registerForShow(cy.id, show.id, "C1"); addCardsToCase(cy.id, show.id, [umbreon]);
    want(cy, "lugia"); want(casey, "umbreon");
    saveLoopOffers(casey.id, show.id, [card]);
    joinLoop(casey.id, show.id, loopBoard(casey.id, show.id).found[0].key);
    swap(card);
    expect(getDb().prepare("SELECT status FROM loops").all()).toEqual([{ status: "off" }]);
  });
  it("is not offered by somebody who has told everybody that it is missing", () => {
    const card = lugiaFor({ grader: "PSA", grade: "9", cert_number: "48123456" });
    getDb().prepare("UPDATE cards SET created_at = '2020-01-01T00:00:00Z' WHERE id = ?").run(card);
    startMissing(casey.id, card, { last_on: showToday(ZONE), show_id: show.id }, now);
    sit(casey, dee);
    expect(view(dee, "open").theirs).toEqual([]);
  });
});
