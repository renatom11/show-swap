// VICTOR-30, VICTOR-31: "I gave it back" and "We both have our own again" are one side's word. All orders of what both can tap are walked here.
import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import { showToday } from "@/lib/format";
import type { User } from "@/lib/types";
import * as D from ".";
import { returnsOf } from "./given-back";
import { freshDb, makeUser } from "./testkit";
import { loadTrade } from "./trades";

let casey: User, vault: User, show: number, lugia: number, jordan: number, t: number;
const db = () => getDb();
const slab = (u: User, name: string, cert: string) => D.createCard(u.id, { name, category: "Pokemon", set_name: "Jungle", intent: "for_trade", grader: "PSA", grade: "9", cert_number: cert }).id;
const entryOf = (id: number) => (db().prepare("SELECT id FROM show_cards WHERE card_id = ?").get(id) as { id: number } | undefined)?.id ?? 0;
beforeEach(() => {
  freshDb();
  [casey, vault] = ["Casey", "Vault"].map((n) => makeUser(n));
  show = D.createShow(vault.id, { name: "Hall", starts_on: showToday(null) }).id;
  D.registerForShow(vault.id, show, "A12");
  lugia = slab(vault, "Lugia", "49430966"); jordan = slab(casey, "Jordan", "48123456");
  D.addCardsToCase(vault.id, show, [lugia]);
  t = D.proposeTrade(casey.id, { attendeeCards: [jordan], vendorCards: [entryOf(lugia)], note: "" }).id;
  D.acceptTrade(vault.id, t);
});
/** Who could sell a card of this name now: it is in their cards, and nothing says that it is gone. */
const sellers = (name: string) => [casey, vault].flatMap((u) => D.listMyCards(u.id).filter((c) => c.name === name && c.quantity > 0 && !D.wentOf(u.id, [c.id]).get(c.id)?.as
  && !db().prepare("SELECT 1 FROM show_cards WHERE card_id = ? AND status IN ('sold','traded')").get(c.id) && !D.promisedBy(u.id).get(c.id)).map(() => u.name));
const copyOf = (u: User, name: string) => D.listMyCards(u.id).find((c) => c.name === name && c.id !== lugia && c.id !== jordan)?.id ?? 0;
const claimAll = (u: User) => D.dealCards(u.id).forEach((d) => D.claimDeal(u.id, d.deal));
const leave = (u: User) => { const c = D.createUser({ email: `x${u.id}@example.com`, name: "x", password: "password1" }); db().prepare("UPDATE users SET password_hash = (SELECT password_hash FROM users WHERE id = ?) WHERE id = ?").run(c.id, u.id); D.deleteAccount(u.id, "password1"); };

type Tap = [string, (u: User) => unknown];
const TRADE: Tap[] = [
  ["did", (u) => D.tradeHappened(u.id, t, true)], ["did_not", (u) => D.tradeHappened(u.id, t, false)], ["wrong", (u) => D.notTheCard(u.id, t)],
  ["wrong_yes", (u) => D.answerWrong(u.id, t, true)], ["settled", (u) => D.wrongSettled(u.id, t)],
  ["gave_back", (u) => D.givenBack(u.id, t)], ["both_back", (u) => D.bothBack(u.id, t)], ["have_again", (u) => D.haveAgain(u.id, t, true)], ["not_again", (u) => D.haveAgain(u.id, t, false)],
  ["claim_off", (u) => D.backOff(u.id, t)], ["have_own", (u) => D.haveOwn(u.id, t)],
];
const handover = (u: User) => (db().prepare("SELECT id FROM handovers WHERE from_id = ? AND status = 'done' ORDER BY id DESC").get(u.id) as { id: number } | undefined)?.id ?? 0;
const own = (u: User) => (u === vault ? lugia : jordan), got = (u: User) => copyOf(u, u === vault ? "Jordan" : "Lugia");
const CARDS: Tap[] = [
  ["give it back", (u) => D.giveBack(u.id, got(u))], ["I still have it", (u) => D.notSold(u.id, own(u))], ["I still have the other", (u) => D.notSold(u.id, got(u))],
  ["I have it again", (u) => D.haveItAgain(u.id, handover(u))], ["take back", (u) => D.takeBack(u.id, handover(u))], ["one more", (u) => D.updateCard(u.id, own(u), { quantity: 1 })], ["one more of the other", (u) => D.updateCard(u.id, got(u), { quantity: 1 })],
  ["available", (u) => D.setStatus(u.id, entryOf(own(u)), "available")], ["add what they got", claimAll],
  ["delete what they got", (u) => D.deleteCard(u.id, got(u))], ["out of the case and in again", (u) => { D.removeFromCase(u.id, entryOf(own(u))); D.addCardsToCase(u.id, show, [own(u)]); }],
];

/** Everything that decides what can come next, without times and without how often. */
const state = () => {
  const r = returnsOf(loadTrade(casey.id, t)), v = D.getTrade(casey.id, t), w = D.getTrade(vault.id, t);
  return JSON.stringify([v.status, v.says, v.undone, [...r.claims].sort(), r.lines, r.short, v.wrong, w.wrong, v.split, v.stands,
    db().prepare("SELECT card_id, status FROM show_cards ORDER BY card_id, id").all(), db().prepare("SELECT card_id, status FROM sales_kept ORDER BY card_id").all(), db().prepare("SELECT deal, status, card_id FROM handovers ORDER BY id").all().slice(-4), [casey, vault].map((u) => D.listMyCards(u.id).map((c) => [c.name, c.id === own(u), c.quantity]))]);
};
/** WALK_DEEP=1 goes one tap further, which takes minutes. */
const MORE = process.env.WALK_DEEP ? 1 : 0;
/** Walks every order, as deep as it goes, and looks after each tap. The same state is walked from once. */
function walk(taps: Tap[], deep: number, look: (path: string[], before: string) => void): number {
  const seen = new Map<string, number>(); let n = 0;
  const go = (path: string[], left: number) => {
    const here = state();
    if (!left || (seen.get(here) ?? 0) >= left) return;
    seen.set(here, left);
    for (const u of [casey, vault]) for (const [name, tap] of taps) {
      db().exec("SAVEPOINT walk");
      const now = [...path, `${u.name}: ${name}`];
      try {
        tap(u);
        n++; look(now, here); go(now, left - 1);
      } catch (e) {
        if (!/^(?:Validation|NotAllowed|NotFound|Gone|Conflict)\w*Error$/.test((e as Error).name) || (e as { path?: unknown }).path) throw e;
        expect((e as Error).message).not.toMatch(/undefined|\bnull\b/);
      } finally { db().exec("ROLLBACK TO walk"); db().exec("RELEASE walk"); }
    }
  };
  go([], deep);
  return n;
}
/** What has to be so after every tap. */
function look(path: string[], start: Record<string, string>): void {
  const at = path.join(" > "), says = (u: User, x: RegExp) => path.some((p) => p.startsWith(u.name) && x.test(p)), v = D.getTrade(casey.id, t);
  const yes = (u: User) => says(u, /have_again|both_back/);
  for (const [name, owner, other] of [["Lugia", vault, casey], ["Jordan", casey, vault]] as const) {
    const who = sellers(name);
    expect(new Set(who).size, `${name} is one person's: ${at}`).toBe(who.length);
    expect(who.length, `${name} is for sale once at most: ${at}`).toBeLessThanOrEqual(1);
    const line = v.gave.any ? returnsOf(loadTrade(casey.id, t)).lines.find((l) => l.name === name)! : undefined;
    if (line?.home) { expect(yes(owner), `${name} came home without its owner's yes: ${at}`).toBe(true); expect(says(other, /give it back|gave_back|both_back|have_again/), `nobody said ${name} went back: ${at}`).toBe(true); }
    // Whoever had it in My cards said that it went back, and its owner that it came. A trade that is denied as a whole is another matter, and so is a card that whoever got it has deleted.
    if (start[name] === other.name && who[0] === owner.name && v.status === "completed" && !path.some((p) => /did_not|delete/.test(p))) expect([yes(owner), says(other, /give it back|gave_back|both_back|have_again/)], `${name} is back by one word: ${at}`).toEqual([true, true]);
    if (line?.claimed) expect(who, `${name} is nobody's to sell while it is asked: ${at}`).toEqual([]);
  }
  if (v.undone) {
    for (const u of [casey, vault]) expect(says(u, /both_back|have_again/), `the trade ended without ${u.name}: ${at}`).toBe(true);
    expect([sellers("Lugia"), sellers("Jordan")].map((x) => x[0] ?? ""), at).toEqual(["Vault", "Casey"]);
    expect(path.findLastIndex((p) => /not_again/.test(p)), at).toBeLessThan(path.length - 1);
  }
  // Nobody reads it as a fact, and what is open is open for both.
  if (v.gave.standing) for (const u of [casey, vault]) {
    const x = D.getTrade(u.id, t);
    expect([x.status, x.wrong.standing, x.undone], at).toEqual(["completed", true, false]);
    expect(D.unsettled(u.id).trades.length, at).toBe(1);
    expect(D.whatNow(D.getShow(show)!, u.id).suggestions.length, at).toBeGreaterThan(0);
    expect(D.listNotifications(u.id).filter((m) => /\bgave (?!it)|You both have your own/.test(m.text)), at).toEqual([]);
  }
}

describe("all orders of what both can tap", () => {
  const start = () => ({ Lugia: sellers("Lugia")[0] ?? "", Jordan: sellers("Jordan")[0] ?? "" });
  it("on the trade, once both say that it was another card", () => {
    D.completeTrade(vault.id, t); D.notTheCard(casey.id, t); D.answerWrong(vault.id, t, true);
    const s = start();
    expect(walk(TRADE, 5 + MORE, (p) => look(p, s))).toBeGreaterThan(100);
  }, 300_000);
  it("with both cards in My cards, on the trade, on the page of the card and in the case", () => {
    D.completeTrade(vault.id, t); D.tradeHappened(casey.id, t, true); claimAll(casey); claimAll(vault);
    expect([sellers("Lugia"), sellers("Jordan")]).toEqual([["Casey"], ["Vault"]]);
    const s = start();
    expect(walk([...TRADE, ...CARDS], 3 + MORE, (p) => look(p, s))).toBeGreaterThan(100);
  }, 300_000);
  it("with only the other card added", () => {
    D.completeTrade(vault.id, t); D.tradeHappened(casey.id, t, true); claimAll(vault);
    const s = start();
    expect(walk([...TRADE, ...CARDS], 3 + MORE, (p) => look(p, s))).toBeGreaterThan(100);
  }, 300_000);
  it("with only the vendor’s card added, and nothing said yet", () => {
    D.completeTrade(vault.id, t); claimAll(casey);
    const s = start();
    expect(walk([...TRADE, ...CARDS], 3 + MORE, (p) => look(p, s))).toBeGreaterThan(100);
  }, 300_000);
});

describe("one says it, the other is asked", () => {
  const both = () => { D.completeTrade(vault.id, t); D.tradeHappened(casey.id, t, true); claimAll(casey); claimAll(vault); };
  const another = () => { both(); D.notTheCard(casey.id, t); D.answerWrong(vault.id, t, true); };
  const told = (u: User) => D.listNotifications(u.id).map((n) => n.text), gave = (u: User) => D.getTrade(u.id, t).gave;
  it("a card that was given back is nobody’s to sell until its owner says yes, and then it is on sale as before", () => {
    both();
    const mine = copyOf(casey, "Lugia");
    expect(D.giveBack(casey.id, mine)).toMatch(new RegExp(`#trade-${t}$`)); D.giveBack(casey.id, mine);
    expect([sellers("Lugia"), sellers("Jordan"), D.getCaseEntry(entryOf(lugia))!.status]).toEqual([[], ["Vault"], "traded"]);
    expect(told(vault).filter((x) => /given back/.test(x))).toEqual(["Casey says that your Lugia was given back. Do you have it again? Answer on the trade."]);
    expect([D.backMarks(vault.id, [lugia]).get(lugia)?.words, D.backMarks(casey.id, [mine]).get(mine)?.words]).toEqual(["Casey says it was given back", "You say that you gave it back"]);
    expect(gave(vault)).toMatchObject({ standing: true, asked: { kind: "gave", no: false, cards: ["Lugia"] } });
    expect(() => D.setStatus(vault.id, entryOf(lugia), "available")).toThrow(/Say it on the trade/);
    expect(() => D.addCardsToCase(casey.id, show, [mine])).toThrow();
    expect(() => D.tradeHappened(casey.id, t, false)).toThrow();
    D.haveAgain(vault.id, t, true); D.haveAgain(vault.id, t, true);
    expect([sellers("Lugia"), sellers("Jordan"), D.getCaseEntry(entryOf(lugia))!.status, copyOf(casey, "Lugia")]).toEqual([["Vault"], ["Vault"], "available", 0]);
    // Casey's own card is another question, and only Casey can answer it.
    expect(gave(casey)).toMatchObject({ standing: true, home: { theirs: true, mine: false }, out: { mine: ["Jordan"] } });
    expect(D.wentOf(casey.id, [jordan]).get(jordan)?.as).toBe("traded");
    D.givenBack(vault.id, t); D.haveAgain(casey.id, t, true);
    expect(D.getTrade(vault.id, t)).toMatchObject({ status: "cancelled", undone: true });
    expect([sellers("Lugia"), sellers("Jordan")]).toEqual([["Vault"], ["Casey"]]);
  });
  it("a no keeps it open for both, with both sentences, and can become a yes", () => {
    another(); D.bothBack(vault.id, t);
    expect(told(casey)[0]).toBe("Vault says that you both have your own cards again. Do you have your Jordan again? Answer on the trade.");
    D.haveAgain(casey.id, t, false); D.haveAgain(casey.id, t, false);
    for (const u of [casey, vault]) {
      expect(D.getTrade(u.id, t)).toMatchObject({ status: "completed", undone: false, wrong: { standing: true } });
      expect(D.getTrade(u.id, t).answers.slice(-2).map((a) => [a.name, a.said])).toEqual([["Vault", "both_back"], ["Casey", "not_again"]]);
      expect(D.whatNow(D.getShow(show)!, u.id).suggestions.some((s) => JSON.stringify(s).includes("do not agree whether you have your own cards again"))).toBe(true);
    }
    D.markNotificationsRead(casey.id); D.markNotificationsRead(vault.id);
    expect(D.whatNow(D.getShow(show)!, vault.id).suggestions.some((s) => JSON.stringify(s).includes("do not agree whether"))).toBe(true);
    expect([sellers("Lugia"), sellers("Jordan")]).toEqual([["Casey"], []]); // Casey has not said that Lugia went back
    D.haveAgain(casey.id, t, true); expect(D.getTrade(vault.id, t).undone).toBe(true);
  });
  it("comes home to My cards when the vendor has taken it out of the case since", () => {
    D.completeTrade(vault.id, t); D.tradeHappened(casey.id, t, true); claimAll(vault);
    D.giveBack(vault.id, copyOf(vault, "Jordan")); D.bothBack(casey.id, t); D.removeFromCase(vault.id, entryOf(lugia)); D.bothBack(vault.id, t);
    expect([D.getTrade(vault.id, t).undone, sellers("Lugia"), sellers("Jordan")]).toEqual([true, ["Vault"], ["Casey"]]);
  });
  it("can be taken back, and is not said without end", () => {
    another();
    for (let i = 0; i < 3; i++) {
      D.givenBack(casey.id, t); D.backOff(casey.id, t);
      expect([sellers("Lugia"), gave(vault).standing]).toEqual([["Casey"], false]);
      D.giveBack(casey.id, copyOf(casey, "Lugia")); D.backOff(casey.id, t);
    }
    expect(() => D.giveBack(casey.id, copyOf(casey, "Lugia"))).toThrow(/many times/);
    expect(() => D.haveAgain(vault.id, t, true)).toThrow(/Nobody says/); expect(() => D.backOff(casey.id, t)).toThrow(/nothing to take back/);
  });
  it("whoever deletes the account closes nothing by it; whoever stays gets their own records right, and says nothing of the other as a fact", () => {
    both(); D.giveBack(casey.id, copyOf(casey, "Lugia")); leave(casey);
    expect(D.getTrade(vault.id, t)).toMatchObject({ status: "completed", left: true, gave: { standing: true, over: false, can: { own: true, both: false } } });
    expect(sellers("Lugia")).toEqual([]); expect(D.unsettled(vault.id).trades).toHaveLength(1);
    expect(() => D.bothBack(vault.id, t)).toThrow(/cannot answer/);
    D.haveAgain(vault.id, t, true); D.givenBack(vault.id, t);
    expect(sellers("Lugia")).toEqual(["Vault"]);
    expect(D.getTrade(vault.id, t)).toMatchObject({ status: "completed", undone: false, wrong: { over: true } }); expect(D.unsettled(vault.id).trades).toEqual([]);
    expect(D.getTrade(vault.id, t).answers.map((a) => a.said)).toEqual(["yes", "says_gave", "have_again", "says_gave", ""]);
  });
  it("“I have my own again” is only for whoever stays", () => {
    another(); D.givenBack(vault.id, t);
    expect(() => D.haveOwn(vault.id, t)).toThrow(/other one is asked/);
    leave(casey); D.haveOwn(vault.id, t); D.haveOwn(vault.id, t);
    expect(sellers("Lugia")).toEqual(["Vault"]); expect(D.getTrade(vault.id, t).status).toBe("completed");
  });
  it("a trade from before, where the card had moved with the word, reads as it did, and the rest of it goes by the question", () => {
    both();
    const h = db().prepare("SELECT id FROM handovers WHERE from_id = ? AND status = 'done'").get(vault.id) as { id: number };
    const copy = copyOf(casey, "Lugia"); db().prepare("UPDATE handovers SET status = 'back' WHERE id = ?").run(h.id); D.deleteCard(casey.id, copy);
    D.sayTrade(casey.id, loadTrade(casey.id, t), "gave_all", "I gave Lugia back.");
    for (const u of [casey, vault]) expect(D.getTrade(u.id, t).answers.at(-1)).toMatchObject({ name: "Casey", said: "gave_back", what: "the card back" });
    expect(gave(vault)).toMatchObject({ standing: true, asked: null, home: { mine: true }, can: { gave: true, both: true } });
    D.bothBack(vault.id, t); expect(D.getTrade(vault.id, t).undone).toBe(false);
    D.haveAgain(casey.id, t, true); expect(D.getTrade(vault.id, t).undone).toBe(true); expect(sellers("Jordan")).toEqual(["Casey"]);
  });
  it("a trade that both ended before stays ended", () => {
    both(); D.sayTrade(casey.id, loadTrade(casey.id, t), "gave_all", "x"); D.sayTrade(vault.id, loadTrade(vault.id, t), "both_back", "x"); D.setTradeStatus(t, "cancelled");
    expect(D.getTrade(vault.id, t)).toMatchObject({ undone: true, gave: { standing: false } });
  });
});
