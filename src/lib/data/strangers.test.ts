// "Who can write to me first?" (./strangers): Rudy was blocked and is back as "Casey C.", an account nobody can tell from any other new one.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { conditionAsk } from "@/lib/condition-ask";
import { onlyTime } from "@/lib/strangers";
import { getDb } from "@/lib/db";
import { tapWords } from "@/lib/route/tap-hours";
import { showToday } from "@/lib/format";
import type { User } from "@/lib/types";
import {
  acceptTrade, addCardsToCase, blockPerson, canBeWrittenTo, confirmReservation, createCard, createShow, declineReservation, firstFrom, getOrCreateThread, isNewTo, getThread, getVendor, listForVendor,
  mayRestToday, proposeTrade, registerForShow, requestReservation, sendMessage, setFirstFrom, unreadCount,
} from "./index";
import { freshDb, makeUser } from "./testkit";

let zoe: User, casey: User, fan: User, organizer: User, show: number, card: number, slab: number;
const SHUT = "This table takes no messages from new people. Ask them to hold it, or go to booth F7.";
const caseIds = () => (getDb().prepare("SELECT id FROM show_cards ORDER BY id").all() as { id: number }[]).map((r) => r.id);
beforeEach(() => {
  freshDb();
  [zoe, casey, fan, organizer] = ["Zoe", "Casey C.", "Fan", "Organizer"].map((n) => makeUser(n));
  show = createShow(organizer.id, { name: "Hall", starts_on: showToday("America/New_York"), timezone: "America/New_York" }).id;
  registerForShow(zoe.id, show, "F7");
  addCardsToCase(zoe.id, show, [createCard(zoe.id, { name: "Lugia", intent: "sale_or_trade", condition: "LP" }).id, createCard(zoe.id, { name: "Mew", intent: "sale_or_trade", grader: "PSA", grade: "9" }).id]);
  [card, slab] = caseIds();
});

describe("only people I already deal with", () => {
  it("does not shut out the vendors of a show that somebody runs, also one who was taken off, until it is over", () => {
    setFirstFrom(organizer.id, "known");
    expect(() => getOrCreateThread(casey.id, organizer.id, { showId: show })).toThrow("no messages from new people");
    sendMessage(zoe.id, getOrCreateThread(zoe.id, organizer.id, { showId: show }).id, "Somebody else is at F7");
    getDb().prepare("UPDATE show_vendors SET removed_at = '2026-01-01' WHERE user_id = ?").run(zoe.id);
    expect(isNewTo(zoe.id, organizer.id)).toBe(false);
    getDb().prepare("UPDATE shows SET starts_on = '2020-01-01', ends_on = '2020-01-02'").run();
    expect(isNewTo(zoe.id, organizer.id)).toBe(true);
    // The last evening of a show in New York is the next day in Greenwich.
    getDb().prepare("UPDATE shows SET starts_on = '2026-06-13', ends_on = '2026-06-13'").run();
    vi.useFakeTimers({ now: new Date("2026-06-14T01:00:00Z"), toFake: ["Date"] });
    expect(isNewTo(zoe.id, organizer.id)).toBe(false);
    vi.setSystemTime(new Date("2026-06-14T04:01:00Z"));
    expect(isNewTo(zoe.id, organizer.id)).toBe(true);
    vi.useRealTimers();
  });
  it("is off until somebody chooses it, and then everybody can write as before", () => {
    expect(firstFrom(zoe.id)).toBe("");
    sendMessage(casey.id, getOrCreateThread(casey.id, zoe.id, { showCardId: card }).id, "Hello");
    expect(getVendor(getDb().prepare("SELECT id FROM show_vendors WHERE user_id = ?").pluck().get(zoe.id) as number)).not.toHaveProperty("quiet");
  });
  it("a new account writes nothing: no message, no note. It can still ask for the hold, with a time", () => {
    setFirstFrom(zoe.id, "known");
    expect(() => getOrCreateThread(casey.id, zoe.id, { showCardId: card })).toThrow(SHUT);
    expect(() => getOrCreateThread(casey.id, zoe.id, { showId: show })).toThrow("Ask them to hold a card, or go to booth F7");
    expect(() => requestReservation(casey.id, card, "", "you are ugly")).toThrow(/only a time/);
    expect(requestReservation(casey.id, card, "I know where you stand", "In 20 minutes")).toMatchObject({ note: "", eta: "In 20 minutes", status: "pending" });
    // Changing it is no way around, neither for the note nor for the time.
    expect(requestReservation(casey.id, card, "Got you", "Around 2").note).toBe("");
    expect(() => requestReservation(casey.id, card, "", "2 fast 4 you")).toThrow(/only a time/);
    expect(JSON.stringify(listForVendor(zoe.id))).not.toMatch(/stand|Got you|ugly/);
    expect(unreadCount(zoe.id)).toBe(0);
    // Having asked is not having been answered.
    expect(() => getOrCreateThread(casey.id, zoe.id, { showCardId: slab })).toThrow("no messages from new people");
    declineReservation(zoe.id, listForVendor(zoe.id)[0].id);
    expect(() => getOrCreateThread(casey.id, zoe.id, { showCardId: slab })).toThrow("no messages from new people");
  });
  it("says nothing of a block, and no reason", () => {
    blockPerson(zoe.id, fan.id);
    setFirstFrom(zoe.id, "today");
    let said = "";
    try { getOrCreateThread(casey.id, zoe.id, { showCardId: card }); } catch (e) { said = (e as Error).message; }
    expect(said).toBe(SHUT);
  });
  it("whose hold was accepted can write, and so can whoever was answered, agreed a trade, or runs the show", () => {
    const asked = getOrCreateThread(fan.id, zoe.id, { showCardId: slab }), quiet = getOrCreateThread(makeUser("Quiet").id, zoe.id, { showId: show });
    sendMessage(fan.id, asked.id, "Still there?");
    setFirstFrom(zoe.id, "known");
    // What came before stays, but asking alone is not dealing.
    expect(getThread(zoe.id, asked.id).messages).toHaveLength(1);
    expect(() => sendMessage(fan.id, asked.id, "?")).toThrow("no messages from new people");
    expect(() => sendMessage(quiet.starter_id, quiet.id, "?")).toThrow("no messages from new people");
    sendMessage(zoe.id, asked.id, "Yes");
    sendMessage(fan.id, asked.id, "Great");
    const hold = requestReservation(casey.id, card, "", "3 PM");
    confirmReservation(zoe.id, hold.id);
    sendMessage(casey.id, getOrCreateThread(casey.id, zoe.id, { showCardId: card }).id, "Running late");
    sendMessage(organizer.id, getOrCreateThread(organizer.id, zoe.id, { showId: show }).id, "The hall opens early");
    const trader = makeUser("Trader"), mine = createCard(trader.id, { name: "Pikachu", intent: "for_trade" }).id;
    const t = proposeTrade(trader.id, { attendeeCards: [mine], vendorCards: [slab], note: "You there, listen" });
    expect(t.note).toBe("");
    expect(() => sendMessage(trader.id, t.thread_id, "Well?")).toThrow("no messages from new people");
    acceptTrade(zoe.id, t.id);
    sendMessage(trader.id, t.thread_id, "On my way");
  });
  it("somebody she asked herself can answer", () => {
    registerForShow(fan.id, show, "A1");
    addCardsToCase(fan.id, show, [createCard(fan.id, { name: "Ho-Oh" }).id]);
    setFirstFrom(zoe.id, "known");
    requestReservation(zoe.id, caseIds()[2], "", "");
    sendMessage(fan.id, getOrCreateThread(fan.id, zoe.id, { showId: show }).id, "Come over");
  });
  it("the fixed question about a raw card arrives, once and word for word", () => {
    setFirstFrom(zoe.id, "known");
    const t = getOrCreateThread(casey.id, zoe.id, { showCardId: card, wordless: true });
    expect(() => sendMessage(casey.id, t.id, `${conditionAsk("Lugia")} Idiot`)).toThrow("no messages from new people");
    sendMessage(casey.id, t.id, conditionAsk("Lugia"));
    expect(() => sendMessage(casey.id, t.id, conditionAsk("Lugia"))).toThrow("no messages from new people");
    const g = getOrCreateThread(casey.id, zoe.id, { showCardId: slab, wordless: true });
    expect(() => sendMessage(casey.id, g.id, conditionAsk("Mew"))).toThrow("no messages from new people");
    expect(unreadCount(zoe.id)).toBe(1);
  });
  it("reads one row more at most while it is off", () => {
    expect(getVendor(1)?.quiet).toBeUndefined();
    setFirstFrom(zoe.id, "known");
    expect(getVendor(1)?.quiet).toBe(true);
    expect(JSON.stringify(getVendor(1))).not.toContain("first_from");
  });
});

describe("for today", () => {
  const at = new Date("2026-06-13T18:00:00Z");
  it("is offered right after a block, to somebody people can write to, and ends at midnight where the show is", () => {
    expect(mayRestToday(zoe.id)).toBe(null);
    blockPerson(zoe.id, casey.id);
    expect(mayRestToday(zoe.id)).toBe("ask");
    blockPerson(fan.id, casey.id);
    expect([canBeWrittenTo(fan.id), mayRestToday(fan.id)]).toEqual([false, null]);
    expect(mayRestToday(zoe.id, new Date(Date.now() + 31 * 60_000))).toBe(null);
    setFirstFrom(zoe.id, "today", at);
    expect(firstFrom(zoe.id, new Date("2026-06-14T03:59:00Z"))).toBe("today");
    expect(firstFrom(zoe.id, new Date("2026-06-14T04:00:00Z"))).toBe("");
  });
  it("never shortens the lasting choice", () => {
    setFirstFrom(zoe.id, "known");
    setFirstFrom(zoe.id, "today", at);
    expect(firstFrom(zoe.id, new Date("2026-06-20T04:00:00Z"))).toBe("known");
  });
});

describe("a time and nothing else", () => {
  it.each(["In 20 minutes", "Saturday around 2", "Sat ~2pm", "now", "1:30", "tomorrow, 11:00 AM", "in about an hour", "I'll be there at noon", tapWords({ day: "2026-06-13", word: "Today", hours: [] } as never, 15 * 60)])("%s", (t) => expect(onlyTime(t)).toBe(true));
  it.each(["at your table, ugly", "call 555 0199 now", "313 555 0199", "2 fast 4 you", "www.example.com", "🖕", "I will be there soon and you will be sorry"])("not: %s", (t) => expect(onlyTime(t)).toBe(false));
});
