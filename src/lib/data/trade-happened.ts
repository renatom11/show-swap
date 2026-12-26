// "Vintage Vault says you swapped the cards": the vendor marks a trade as done, alone. The other person can say yes, say that it did not
// happen, or say nothing, and then it stays what the vendor says. The site does not decide who is right.
//  - "No, we did not swap": the trade is 'cancelled' with trades.says = 'no', as a hold is after "That wasn't me" (notMyHold in ./reservations.ts).
//    So everything that counts finished trades and holds leaves it out by itself. What they gave is theirs again, as after "I still have it".
//    The vendor's own cards stay as the vendor marked them: that is what the vendor says about their own case, and they can put them back there.
//    The vendor hears it once and can answer "We did swap" once. What they had added from it leaves their cards, or is marked as disputed
//    when they have done something with it since (copyDenied in ./handover.ts): one card never counts in two collections.
//  - As long as the two disagree, both read what to do now (src/components/Disagree.tsx). The vendor's "I still have it" (stillMine) takes their own answer
//    back and puts their card back on sale; it touches nobody else's card.
//  - "We did swap after all" makes it what it was, unless the vendor has put a card of it back on sale.
//  - Until they have said yes, their cards stay in My cards, and the vendor cannot add them (deals in ./handover.ts). Taking the vendor's card is a yes.
//  - The other person can say it first ("We swapped the cards"). That is a question to the vendor and changes nothing else: the trade stays agreed,
//    the cards stay on hold and promised, and only their own walk leaves the table out. No answer never becomes a yes. After the vendor's no the two
//    disagree, until the other person takes it back (`yes` false) or the vendor says yes.
//  - Whoever has added a card of the trade to theirs has it, so they give it back first. From then on nobody can say any more that you did not swap.
import { getDb } from "@/lib/db";
import type { Clock } from "@/lib/format";
import { setStatus } from "./case";
import { NotAllowedError, ValidationError } from "./errors";
import { askKey, cameKey, gaveAway, saidYes } from "./gave-away";
import { backMarks, ownerOf, returnsOf, type Claim } from "./given-back";
import { assertReturnable, cameBy, copyDenied, copyStands, haveItAgain, returnCard } from "./handover";
import { forgetKey } from "./hold-news";
import { notApart, notKey } from "./news";
import { notSold } from "./kept-sales";
import { notify, rowKey } from "./notifications";
import { assertActive, isGoneAccount } from "./standing";
import { settleLoops } from "./loop-settle";
import { settleMissing } from "./missing-settle";
import { offSellLists } from "./selling";
import { WRONG_DAYS, offSale, onSaleAgain } from "./still-out";
import { answersOf, cardRows, completeTrade, getTrade, loadTrade, sayTrade, setTradeStatus, stillTraded, toView, tookIt, wrongWhat, type TradeRow, type TradeView, nameList } from "./trades";
import { nowIso, tx } from "./util";

const swappedYes = "UPDATE trades SET says = ?, updated_at = ? WHERE id = ?";
const nameOf = (id: number) => (getDb().prepare("SELECT name FROM users WHERE id = ?").get(id) as { name: string }).name;
/** The person who traded with the vendor says it first, or takes that back (`yes` false) while the vendor has not answered. */
export function saySwapped(userId: number, tradeId: number, yes: boolean): TradeView {
  assertActive(userId);
  return tx(() => {
    const t = loadTrade(userId, tradeId);
    if (t.attendee_id !== userId) throw new NotAllowedError("The vendor taps “Trade done”");
    // The vendor was a moment faster: then this is the answer to theirs.
    if (yes && t.status === "completed") return tradeHappened(userId, tradeId, true);
    // The vendor has said no to it, and they take it back.
    if (!yes && !t.says && answersOf(t).split) {
      if (t.has_by === userId) {
        getDb().prepare("UPDATE trades SET has_by = 0 WHERE id = ?").run(t.id);
        onSaleAgain(userId, ownCards(t, userId));
      }
      sayTrade(userId, t, "unsay", "Took back that we swapped the cards.");
      return toView(loadTrade(userId, tradeId), userId);
    }
    if (t.status !== "accepted") throw new ValidationError(yes ? "Only an agreed trade can be done. Look at it again" : "The vendor has answered already");
    if ((t.says === "yes") !== yes) {
      if (yes && saidEnough(t.id)) throw new ValidationError("They have said no to that already. Go over and talk");
      getDb().prepare(swappedYes).run(yes ? "yes" : "", nowIso(), t.id);
      sayTrade(userId, t, yes ? "swapped" : "unsay", yes ? "We swapped the cards." : "Took back that we swapped the cards.");
      if (yes) notify(t.vendor_id, { kind: "trade", dedupeKey: askKey(t), href: `/inbox/${t.thread_id}#trade-${t.id}`, text: `${nameOf(userId)} says you swapped the cards of your trade. Is that right?` });
      else forgetKey(t.vendor_id, askKey(t));
    }
    return toView(loadTrade(userId, tradeId), userId);
  });
}
/** The vendor's answer to that. A yes is their "Trade done"; after a no everything is as it was agreed, and the other person hears so. */
export function answerSwapped(userId: number, tradeId: number, yes: boolean): TradeView {
  assertActive(userId);
  return tx(() => {
    const t = loadTrade(userId, tradeId);
    if (t.vendor_id !== userId) throw new NotAllowedError("Only the vendor can answer that");
    if (yes) return completeTrade(userId, tradeId);
    if (t.status !== "accepted" || t.says !== "yes") throw new ValidationError("They have taken that back. The trade is as you agreed it");
    getDb().prepare(swappedYes).run("", nowIso(), t.id);
    sayTrade(userId, t, "not_yet", "We did not swap.");
    forgetKey(userId, askKey(t));
    const dedupeKey = notKey(rowKey(t), t.show_id, "not-yet");
    forgetKey(t.attendee_id, dedupeKey);
    notify(t.attendee_id, { kind: "trade", dedupeKey, href: `/inbox/${t.thread_id}#trade-${t.id}`, text: `${nameOf(userId)} says you have not swapped ${bothWays(t, t.attendee_id)} yet. See what to do now.` });
    return toView(loadTrade(userId, tradeId), userId);
  });
}

/** Only the person who traded with the vendor. `yes` false: it did not happen. */
export function tradeHappened(userId: number, tradeId: number, yes: boolean): TradeView {
  assertActive(userId);
  return tx(() => {
    const t = loadTrade(userId, tradeId), db = getDb(), rows = cardRows(t);
    if (t.attendee_id !== userId) throw new NotAllowedError("The other person says whether it is right");
    const off = t.status === "cancelled" && t.says === "no";
    if (!off && t.status !== "completed") throw new ValidationError("Nobody has said that this trade is done");
    const holds = rows.flatMap((r) => r.reservation_id ?? []);
    if (yes && off) {
      if (answersOf(t).back) throw new ValidationError("The vendor has taken that back. Write to them, or propose the trade again");
      const back = rows.find((r) => r.side === "vendor" && r.show_card_id !== null && r.show_card_status !== "sold" && r.show_card_status !== "traded");
      if (back) throw new ValidationError(`${back.name} is back in the vendor’s case since. Write to them, or propose the trade again`);
      for (const id of holds) db.prepare("UPDATE reservations SET status = 'completed', outcome = 'traded', was = 'confirmed', not_me = '' WHERE id = ? AND not_me = 'trade'").run(id);
      setTradeStatus(t.id, "completed");
      for (const r of rows) if (r.side === "attendee") copyStands(`t:${r.id}`, false);
      forgetKey(t.vendor_id, notKey(rowKey(t), t.show_id, "denied"));
      sayTrade(userId, t, "did", "We did swap the cards after all.");
    }
    if (yes) { if (t.says !== "yes") saidYes(t); }
    else if (!off) {
      if (returnsOf(t).any) throw new ValidationError("One of you says that a card was given back. Say on the trade which cards you have");
      const got = rows.find((r) => tookIt(t, r));
      if (got) throw new ValidationError(`You have added ${got.name} to your cards. If you do not have it, open it in My cards and tap “Give it back”. The vendor is asked then whether they have it`);
      for (const id of holds) db.prepare("UPDATE reservations SET status = 'cancelled', outcome = '', was = '', not_me = 'trade' WHERE id = ? AND status = 'completed'").run(id);
      setTradeStatus(t.id, "cancelled");
      db.prepare("UPDATE trades SET says = 'no' WHERE id = ?").run(t.id);
      for (const r of rows) if (r.side === "attendee" && r.card_id !== null) mineAgain(t, r.id, r.card_id);
      forgetKey(t.vendor_id, cameKey(t));
      forgetKey(userId, askKey(t));
      // Told once, however often they change their mind.
      if (!wasSaid(t.id, "did_not")) {
        const { name } = db.prepare("SELECT name FROM users WHERE id = ?").get(userId) as { name: string };
        notify(t.vendor_id, {
          kind: "trade", dedupeKey: notKey(rowKey(t), t.show_id, "denied"), href: `/inbox/${t.thread_id}#trade-${t.id}`,
          text: `${name} says you did not swap ${bothWays(t, t.vendor_id)}. See what to do now.`,
        });
      }
      sayTrade(userId, t, "did_not", "We did not swap.");
    }
    return toView(loadTrade(userId, tradeId), userId);
  });
}

/** After a no, they may say once more that you swapped. The vendor is asked no third time. */
export const saidEnough = (tradeId: number): boolean => (getDb().prepare("SELECT COUNT(*) AS n FROM trade_messages WHERE trade_id = @id AND event = 'swapped' AND message_id > (SELECT MIN(message_id) FROM trade_messages WHERE trade_id = @id AND event = 'not_yet')").get({ id: tradeId }) as { n: number }).n > 0;
const wasSaid = (tradeId: number, event: string) => getDb().prepare("SELECT 1 FROM trade_messages WHERE trade_id = ? AND event = ?").get(tradeId, event) !== undefined;
/** The vendor, once, after "No, we did not swap": it did. Both sentences stay on the trade, and it still counts for nobody. */
export function tradeStands(userId: number, tradeId: number): TradeView {
  assertActive(userId);
  return tx(() => {
    const t = loadTrade(userId, tradeId);
    if (t.vendor_id !== userId) throw new NotAllowedError("Only the vendor can answer that");
    if (t.status !== "cancelled" || t.says !== "no") throw new ValidationError("Nobody says that you did not swap");
    if (answersOf(t).back) throw new ValidationError("You have taken that back");
    if (!wasSaid(t.id, "stands")) sayTrade(userId, t, "stands", "We did swap.");
    return toView(loadTrade(userId, tradeId), userId);
  });
}

/** "I still have it": the vendor takes their own answer back after that no. What it marked traded in their case is on sale again. */
export function stillMine(userId: number, tradeId: number): TradeView {
  assertActive(userId);
  return tx(() => {
    const t = loadTrade(userId, tradeId);
    if (t.vendor_id !== userId) throw new NotAllowedError("Only the vendor can take that back");
    if (t.status !== "cancelled" || t.says !== "no") throw new ValidationError("There is no answer of yours to take back here. Look at the trade again");
    if (answersOf(t).back) return toView(t, userId);
    for (const r of stillTraded(t, cardRows(t))) {
      const e = setStatus(userId, r.show_card_id!, "available");
      getDb().prepare("UPDATE trade_cards SET show_card_id = ?, card_id = ? WHERE id = ?").run(e.id, e.card_id, r.id);
    }
    forgetKey(userId, `trade:${rowKey(t)}:denied`);
    sayTrade(userId, t, "back", "Took back that we swapped the cards.");
    return toView(loadTrade(userId, tradeId), userId);
  });
}

/** After the other side stopped an agreed trade: "They have my card" (./still-out.ts). Once per trade. */
export function theyHave(userId: number, tradeId: number): TradeView {
  assertActive(userId);
  return tx(() => {
    const t = loadTrade(userId, tradeId), { out } = answersOf(t, userId);
    if (out.mine) return toView(t, userId);
    if (!out.ask) throw new ValidationError("You can say that once, after the other side has stopped an agreed trade, until two days after the show");
    const cards = ownCards(t, userId), other = t.attendee_id + t.vendor_id - userId;
    getDb().prepare("UPDATE trades SET has_by = ?, has_at = ? WHERE id = ?").run(userId, nowIso(), t.id);
    offSale(userId, cards);
    settleLoops(cards);
    sayTrade(userId, t, "has", "You have my card.");
    notify(other, { kind: "trade", dedupeKey: notKey(rowKey(t), t.show_id, "has"), href: `/inbox/${t.thread_id}#trade-${t.id}`, text: `${nameOf(userId)} says that you have their ${nameList(cardRows(t).filter((r) => (r.side === "vendor") === (userId === t.vendor_id)).map((r) => r.name))}, from the trade that was stopped. See what to do now.` });
    return toView(loadTrade(userId, tradeId), userId);
  });
}
/** The other one's answer to that. It can be changed as long as the question stands. */
export function answerHave(userId: number, tradeId: number, yes: boolean): TradeView {
  assertActive(userId);
  return tx(() => {
    const t = loadTrade(userId, tradeId), { out } = answersOf(t, userId);
    if (out.asked === null) throw new ValidationError("Nobody says that you have their card. Look at the trade again");
    if (out.asked === (yes ? "yes" : "no")) return toView(t, userId);
    sayTrade(userId, t, yes ? "has_it" : "has_not", yes ? "I have your card." : "I do not have your card.");
    notify(t.has_by, { kind: "trade", dedupeKey: notKey(rowKey(t), t.show_id, `has:${yes}`), href: `/inbox/${t.thread_id}#trade-${t.id}`, text: `${nameOf(userId)} says that they ${yes ? "have" : "do not have"} your ${nameList(cardRows(t).filter((r) => (r.side === "vendor") === (t.has_by === t.vendor_id)).map((r) => r.name))}. See what to do now.` });
    return toView(loadTrade(userId, tradeId), userId);
  });
}
/** Whoever said it has the card again: it is for sale as before. Also for a paused person, because it only ends something. */
export function gotBack(userId: number, tradeId: number): TradeView {
  return tx(() => {
    const t = loadTrade(userId, tradeId);
    if (!answersOf(t, userId).out.mine) throw new ValidationError("There is nothing to take back here. Look at the trade again");
    getDb().prepare("UPDATE trades SET has_by = 0 WHERE id = ?").run(t.id);
    onSaleAgain(userId, ownCards(t, userId));
    sayTrade(userId, t, "got_back", "I have my card back.");
    return toView(loadTrade(userId, tradeId), userId);
  });
}
const gotBy = (t: TradeRow, userId: number) => cardRows(t).filter((r) => (r.side === "vendor") === (userId === t.attendee_id)).map((r) => r.name);
/** After a yes, also with the card in My cards: "This is not the card we agreed on". Nothing else changes, and only the two of them read it. */
export function notTheCard(userId: number, tradeId: number): TradeView {
  assertActive(userId);
  return tx(() => {
    const t = loadTrade(userId, tradeId), { wrong } = answersOf(t, userId), other = t.attendee_id + t.vendor_id - userId;
    if (wrong.mine) return toView(t, userId);
    if (!wrong.ask) throw new ValidationError(`You can say that of a card you got in a trade, until ${WRONG_DAYS} days after the show`);
    sayTrade(userId, t, "wrong", "This is not the card we agreed on.");
    const dedupeKey = notKey(rowKey(t), t.show_id, `wrong:${userId}`);
    forgetKey(other, dedupeKey);
    notify(other, { kind: "trade", dedupeKey, href: `/inbox/${t.thread_id}#trade-${t.id}`, text: `${nameOf(userId)} says about your trade: ${wrongWhat(gotBy(t, userId))}. See what to do now.` });
    return toView(loadTrade(userId, tradeId), userId);
  });
}
/** The other one's answer to that: `yes`, it was another one. It can be changed as long as the question stands. */
export function answerWrong(userId: number, tradeId: number, yes: boolean): TradeView {
  assertActive(userId);
  return tx(() => {
    const t = loadTrade(userId, tradeId), { wrong } = answersOf(t, userId), other = t.attendee_id + t.vendor_id - userId;
    if (wrong.asked === null) throw new ValidationError("Nobody says that you gave another card. Look at the trade again");
    if (wrong.asked === (yes ? "yes" : "no")) return toView(t, userId);
    sayTrade(userId, t, yes ? "wrong_yes" : "wrong_no", yes ? "That is right, it was another card." : "It was the card we agreed on.");
    // Nobody waits for it any more, and it is written down.
    if (isGoneAccount(other)) notApart([userId], rowKey(t));
    else notify(other, { kind: "trade", dedupeKey: notKey(rowKey(t), t.show_id, `wrong:${other}:${yes}`), href: `/inbox/${t.thread_id}#trade-${t.id}`, text: `${nameOf(userId)} says that ${yes ? "it was another card" : "you got the card you agreed on"}: ${nameList(gotBy(t, other))}. See what to do now.` });
    return toView(loadTrade(userId, tradeId), userId);
  });
}
/** Whoever said it takes it back, at any time. Also a paused person, because it only ends something. */
export function wrongSettled(userId: number, tradeId: number): TradeView {
  return tx(() => {
    const t = loadTrade(userId, tradeId), back = returnsOf(t);
    if (back.standing && [...back.claims.values()].some((c) => c.answer !== "yes")) throw new ValidationError("One of you says that a card was given back. Settle that first: answer it, or take it back");
    if (!answersOf(t, userId).wrong.mine && !back.short.includes(userId)) throw new ValidationError("There is nothing to take back here. Look at the trade again");
    sayTrade(userId, t, "settled", "It is settled.");
    return toView(loadTrade(userId, tradeId), userId);
  });
}

// "Give it back" and "We both have our own again": one says it, the other is asked, and only their yes moves a card (./given-back.ts).

/** So often one person can say it on one trade: enough for every mistake, and too few to pester somebody with. */
const MOST_SAID = 6;
const received = (t: TradeRow, userId: number) => cardRows(t).filter((r) => (r.side === "vendor") === (userId === t.attendee_id));
const them = (n: number) => (n === 1 ? "it" : "them");
/** The entry that whoever got this card has of it in My cards. */
const copyOf = (t: TradeRow, r: { id: number; side: "attendee" | "vendor"; card_id: number | null }) => {
  const owner = ownerOf(t, r.side);
  return getDb().prepare("SELECT id, new_card_id AS card FROM handovers WHERE from_id = ? AND to_id = ? AND status = 'done' AND (deal = ? OR deal = '' AND card_id = ? AND done_at >= ?) ORDER BY id DESC LIMIT 1")
    .get(owner, t.attendee_id + t.vendor_id - owner, `t:${r.id}`, r.card_id, t.created_at) as { id: number; card: number | null } | undefined;
};
/** They say that they gave this card of theirs back: it stays where it is, marked as gone, so nobody can sell it. Run it inside a transaction. */
export function freeze(userId: number, cardId: number): void {
  assertReturnable(userId, cardId);
  const now = nowIso();
  getDb().prepare("INSERT OR REPLACE INTO sales_kept (card_id, show_id, status, at, location, added_at) VALUES (?, NULL, 'traded', ?, 'off_site', ?)").run(cardId, now, now);
  offSellLists(userId, [cardId]);
  settleMissing([cardId]);
  settleLoops([cardId]);
}
export const unfreeze = (cardId: number): void => void getDb().prepare("DELETE FROM sales_kept WHERE card_id = ? AND show_id IS NULL AND status = 'traded'").run(cardId);

/** The card of this line is with its owner again, and for sale if it was. The entry that the other one had of it goes. Write down first that it is home. */
function comesHome(t: TradeRow, line: number): void {
  const db = getDb(), r = cardRows(t).find((x) => x.id === line)!, owner = ownerOf(t, r.side), other = t.attendee_id + t.vendor_id - owner, copy = copyOf(t, r);
  if (copy && isGoneAccount(other)) copyDenied(owner, copy.id);
  else if (copy?.card) returnCard(other, copy.card, new Date(), false);
  else if (copy) haveItAgain(owner, copy.id);
  else if (r.side === "attendee" && r.card_id !== null) mineAgain(t, r.id, r.card_id);
  if (r.side === "attendee" && r.card_id !== null) db.prepare("UPDATE cards SET mine_at = ? WHERE id = ?").run(nowIso(), r.card_id);
  for (const x of stillTraded(t, cardRows(t))) if (x.id === line) {
    const e = setStatus(owner, x.show_card_id!, "available");
    db.prepare("UPDATE trade_cards SET show_card_id = ?, card_id = ? WHERE id = ?").run(e.id, e.card_id, x.id);
  }
  // Out of the case since: the mark is in My cards.
  if (r.side === "vendor" && r.card_id !== null && cameHome(r.card_id, owner)) notTraded(owner, r.card_id);
}
const cameHome = (cardId: number, owner: number) => getDb().prepare("SELECT 1 FROM cards WHERE id = ? AND owner_id = ?").get(cardId, owner) !== undefined;
function allHome(t: TradeRow, lines: readonly number[]): void {
  const now = nowIso(), ok = getDb().prepare("UPDATE trade_cards SET back_ok = 'yes', back_at = CASE back_at WHEN '' THEN ? ELSE back_at END WHERE id = ?");
  for (const id of lines) ok.run(now, id);
  for (const id of lines) comesHome(t, id);
}
const tellBack = (t: TradeRow, from: number, what: string, text: string): void => {
  const to = t.attendee_id + t.vendor_id - from, dedupeKey = notKey(rowKey(t), t.show_id, `gave:${what}`);
  notApart([from], rowKey(t));
  if (isGoneAccount(to)) return;
  forgetKey(to, dedupeKey);
  notify(to, { kind: "trade", dedupeKey, href: `/inbox/${t.thread_id}#trade-${t.id}`, text: `${nameOf(from)} ${text}` });
};
/** Whoever says anything about a card that went back says with it that you swapped. */
function asSwapped(t: TradeRow, userId: number): TradeRow {
  if (t.says === "yes" || userId !== t.attendee_id) return t;
  saidYes(t, false);
  return loadTrade(userId, t.id);
}

/** From the first word about giving back, every card that is not home counts as traded, also one that its owner has marked "I still have it" since. One yes brings it back. */
function stillGone(t: TradeRow): void {
  const home = new Set(returnsOf(t).lines.filter((l) => l.home).map((l) => l.id)), db = getDb();
  for (const r of cardRows(t)) {
    if (home.has(r.id) || r.card_id === null || (r.side === "attendee" && t.says !== "yes") || (db.prepare("SELECT quantity AS n FROM cards WHERE id = ?").get(r.card_id) as { n: number } | undefined)?.n !== 1) continue;
    const went = gaveAway(r.card_id, t.attendee_id + t.vendor_id - ownerOf(t, r.side));
    if (went !== r.card_id) db.prepare("UPDATE trade_cards SET card_id = ? WHERE id = ?").run(went, r.id);
  }
}

/** `kind` "gave": "I gave it back". "both": "We both have our own again". `line`: from the page of one card in My cards. Nothing comes home by it. */
function sayBack(userId: number, tradeId: number, kind: Claim["kind"], line = 0): TradeView {
  return tx(() => {
    let t = loadTrade(userId, tradeId);
    const { undone, wrong } = answersOf(t, userId), was = returnsOf(t), other = t.attendee_id + t.vendor_id - userId, left = isGoneAccount(other), mine = was.claims.get(userId), theirs = was.claims.get(other);
    if (undone) return toView(t, userId);
    if (t.status !== "completed") throw new ValidationError("You can say that only of a trade that took place. Look at the trade again");
    if (kind === "both" && left) throw new ValidationError("This person has left ShowSwap and cannot answer. Say what you have yourself");
    if (!line && !was.any && !wrong.agreed && !(left && wrong.standing)) throw new ValidationError("You can say that once you both say that it was another card. Look at the trade again");
    // Both have said the same: that is each one's yes to the other.
    if (kind === "both" && theirs?.kind === "both" && theirs.answer !== "yes") return haveAgain(userId, tradeId, true);
    const got = was.lines.filter((l) => ownerOf(t, l.side) === other && !l.home && !l.claimed && (!line || l.id === line)), open = mine && mine.answer !== "yes" ? mine : undefined;
    if (open && !(line && got.length)) {
      if (open.kind === kind || line) return toView(t, userId);
      if (open.kind === "both") throw new ValidationError("You have said that you both have your own again. Take that back first");
    }
    if (kind === "gave" && !got.length) return toView(t, userId);
    if ((was.times.get(userId) ?? 0) >= MOST_SAID) throw new ValidationError("You have said that many times on this trade. Go over and talk, or ask the staff");
    // "We both have" is a yes as well, to what the other one says of this one's card.
    if (kind === "both" && theirs?.kind === "gave" && theirs.answer !== "yes") haveAgain(userId, tradeId, true);
    t = asSwapped(loadTrade(userId, tradeId), userId);
    if (t.says !== "yes") forgetKey(t.attendee_id, askKey(t));
    const at = nowIso();
    for (const r of received(t, userId)) if (got.some((l) => l.id === r.id)) {
      const copy = copyOf(t, r);
      if (copy?.card) freeze(userId, copy.card);
      getDb().prepare("UPDATE trade_cards SET back_at = ? WHERE id = ?").run(at, r.id);
    }
    stillGone(t);
    const now = returnsOf(t), of = (who: number, all = true) => now.lines.filter((l) => ownerOf(t, l.side) === who && (all || (l.claimed && !l.home))).map((l) => l.name);
    const asked = of(other, kind === "both"), home = now.lines.every((l) => ownerOf(t, l.side) !== other || l.home);
    if (kind === "gave") {
      sayTrade(userId, t, "says_gave", `I gave ${nameList(asked)} back. Do you have ${them(asked.length)} again?`);
      tellBack(t, userId, `said:${userId}`, `says that your ${nameList(asked)} ${asked.length === 1 ? "was" : "were"} given back. Do you have ${them(asked.length)} again? Answer on the trade.`);
    } else {
      sayTrade(userId, t, "says_both", "We both have our own cards again. Is that right?");
      tellBack(t, userId, `said:${userId}`, home ? `says that they have their ${nameList(of(userId))} again too. Is that right? Answer on the trade.`
        : `says that you both have your own cards again. ${asked.length ? `Do you have your ${nameList(asked)} again?` : "Is that right?"} Answer on the trade.`);
    }
    return toView(loadTrade(userId, tradeId), userId);
  });
}
/** "I gave it back", said on the trade, for everything they got. */
export function givenBack(userId: number, tradeId: number): TradeView {
  assertActive(userId);
  return sayBack(userId, tradeId, "gave");
}
/** "We both have our own again." */
export function bothBack(userId: number, tradeId: number): TradeView {
  assertActive(userId);
  return sayBack(userId, tradeId, "both");
}
/** "Do you have your Lugia again?", answered by whoever it belongs to. A no can become a yes later, and a yes stands. */
export function haveAgain(userId: number, tradeId: number, yes: boolean): TradeView {
  assertActive(userId);
  return tx(() => {
    let t = loadTrade(userId, tradeId);
    const other = t.attendee_id + t.vendor_id - userId, was = returnsOf(t), claim = was.claims.get(other);
    if (yes && (claim?.answer === "yes" || answersOf(t, userId).undone)) return toView(t, userId);
    if (!claim || claim.answer === "yes" || t.status !== "completed") throw new ValidationError(claim ? "You have said yes to that already. Look at the trade again" : "Nobody says that you have your card again. Look at the trade again");
    if (claim.answer === "no" && !yes) return toView(t, userId);
    t = asSwapped(t, userId);
    const both = claim.kind === "both", own = was.lines.filter((l) => ownerOf(t, l.side) === userId && !l.home && (both || l.claimed)), names = own.map((l) => l.name);
    if (!yes) {
      sayTrade(userId, t, "not_again", both ? "No, we do not both have our own cards again." : `No, I do not have ${nameList(names)} again.`);
      tellBack(t, userId, `no:${userId}`, both ? "says no: you do not both have your own cards again. See what to do now." : `says that they do not have their ${nameList(names)} again. See what to do now.`);
      return toView(loadTrade(userId, tradeId), userId);
    }
    allHome(t, (both ? was.lines.filter((l) => !l.home) : own).map((l) => l.id));
    sayTrade(userId, t, "have_again", both || !names.length ? "Yes, we both have our own cards again." : `Yes, I have ${nameList(names)} again.`);
    if (returnsOf(t).lines.every((l) => l.home)) undo(t, userId);
    else tellBack(t, userId, `yes:${userId}`, `says that they have their ${nameList(names)} again.`);
    return toView(loadTrade(userId, tradeId), userId);
  });
}
/** Whoever said that a card was given back takes it back, as long as the other one has not said yes. Also a paused person, because it only ends something. */
export function backOff(userId: number, tradeId: number): TradeView {
  return tx(() => {
    const t = loadTrade(userId, tradeId), was = returnsOf(t), mine = was.claims.get(userId);
    if (t.status !== "completed" || !mine || mine.answer === "yes") throw new ValidationError("There is nothing to take back here. Look at the trade again");
    for (const r of received(t, userId)) if (was.lines.find((l) => l.id === r.id)?.claimed) {
      const copy = copyOf(t, r);
      if (copy?.card) unfreeze(copy.card);
      getDb().prepare("UPDATE trade_cards SET back_at = '' WHERE id = ?").run(r.id);
    }
    sayTrade(userId, t, "claim_off", "Took back what I said about the cards being back.");
    forgetKey(t.attendee_id + t.vendor_id - userId, notKey(rowKey(t), t.show_id, `gave:said:${userId}`));
    if (!returnsOf(t).standing) notApart([userId, t.attendee_id + t.vendor_id - userId], rowKey(t));
    return toView(loadTrade(userId, tradeId), userId);
  });
}
/** The other one has deleted their account, and no answer comes any more: whoever stays says that they have their own card again. It counts as theirs, and says nothing about the one who left. */
export function haveOwn(userId: number, tradeId: number): TradeView {
  assertActive(userId);
  return tx(() => {
    const t = loadTrade(userId, tradeId), was = returnsOf(t), { wrong } = answersOf(t, userId), own = was.lines.filter((l) => ownerOf(t, l.side) === userId && !l.home);
    if (!isGoneAccount(t.attendee_id + t.vendor_id - userId)) throw new ValidationError("Say it so that the other one is asked: tap “We both have our own again”");
    if (t.status !== "completed" || (!was.any && !wrong.standing)) throw new ValidationError("There is nothing open on this trade. Look at it again");
    if (!own.length) return toView(t, userId);
    allHome(t, own.map((l) => l.id));
    sayTrade(userId, t, "have_own", `I have ${nameList(own.map((l) => l.name))} again.`);
    notApart([userId], rowKey(t));
    return toView(loadTrade(userId, tradeId), userId);
  });
}

/** A card of theirs goes back to whoever it came from. One from a trade only when that person says that they have it. Returns where that is asked. */
export function giveBack(userId: number, cardId: number, at: Clock = new Date()): string | null {
  return tx(() => {
    const from = cameBy(userId, cardId);
    if (!from) { returnCard(userId, cardId, at); return null; }
    if ("loop" in from) return legBack(userId, from.loop, from.pos, cardId);
    const t = loadTrade(userId, from.trade);
    if (t.status !== "completed") throw new ValidationError(`This trade is not done yet. Say on it first that you swapped the cards, or ask ${nameOf(t.attendee_id + t.vendor_id - userId)} to take this one back`);
    sayBack(userId, t.id, "gave", from.line);
    return `/inbox/${t.thread_id}#trade-${t.id}`;
  });
}
/** The same between three, about one card: the one they got. It stands on its own row. */
function legBack(userId: number, loopId: number, pos: number, cardId: number): string | null {
  const db = getDb(), g = db.prepare("SELECT g.*, l.show_id, l.created_at, l.size, l.status, s.slug, s.name AS show FROM loop_legs g JOIN loops l ON l.id = g.loop_id JOIN shows s ON s.id = l.show_id WHERE g.loop_id = ? AND g.pos = ? AND g.receiver_id = ?").get(loopId, pos, userId) as { giver_id: number; title: string; back_at: string; show_id: number; created_at: string; size: number; slug: string; show: string } | undefined;
  if (!g) { returnCard(userId, cardId); return null; }
  const href = `/shows/${g.slug}/loops#loop-${loopId}`;
  if (g.back_at) return href;
  freeze(userId, cardId);
  db.prepare("UPDATE loop_legs SET back_at = ?, back_says = '', back_says_at = '' WHERE loop_id = ? AND pos = ?").run(nowIso(), loopId, pos);
  const dedupeKey = notKey(`loop:${rowKey({ id: loopId, created_at: g.created_at })}`, g.show_id, `gave:said:${pos}`);
  forgetKey(g.giver_id, dedupeKey);
  if (!isGoneAccount(g.giver_id)) notify(g.giver_id, { kind: "loop", dedupeKey, href, text: `${nameOf(userId)} says that your ${g.title} was given back, from your ${g.size === 2 ? "swap" : "three-way trade"} at ${g.show}. Do you have it again? Answer on the trade.` });
  return href;
}
/** Both have their own again, and both have said so. */
function undo(t: TradeRow, userId: number): void {
  const db = getDb(), other = t.attendee_id + t.vendor_id - userId;
  for (const r of cardRows(t)) if (r.reservation_id) db.prepare("UPDATE reservations SET status = 'cancelled', outcome = '', was = '' WHERE id = ? AND status = 'completed'").run(r.reservation_id);
  setTradeStatus(t.id, "cancelled");
  db.prepare("UPDATE trades SET says = '' WHERE id = ?").run(t.id);
  forgetKey(t.vendor_id, cameKey(t));
  forgetKey(t.attendee_id, askKey(t));
  notApart([userId, other], rowKey(t));
  if (!isGoneAccount(other)) notify(other, { kind: "trade", dedupeKey: `undone:${rowKey(t)}`, href: `/inbox/${t.thread_id}#trade-${t.id}`, text: `${nameOf(userId)} says too that you both have your own cards again. The trade counts no more.` });
}
/** What "Give it back" asks first on the page of a card that a trade brought them: who is asked then, and what they gave for it. Null: no trade did. */
export function returnAsk(userId: number, cardId: number): { who: string; gave: string[]; /** The other one has deleted their account. */ left: boolean; /** They have said it. */ said: boolean } | null {
  const from = cameBy(userId, cardId), db = getDb(), said = backMarks(userId, [cardId]).size > 0;
  if (!from) return null;
  if ("loop" in from) {
    const legs = db.prepare("SELECT pos, giver_id, receiver_id, title FROM loop_legs WHERE loop_id = ?").all(from.loop) as { pos: number; giver_id: number; receiver_id: number; title: string }[], leg = legs.find((g) => g.pos === from.pos && g.receiver_id === userId);
    return leg ? { who: nameOf(leg.giver_id), gave: legs.filter((g) => g.giver_id === userId).map((g) => g.title), left: isGoneAccount(leg.giver_id), said } : null;
  }
  const t = loadTrade(userId, from.trade), other = t.attendee_id + t.vendor_id - userId, home = new Set(returnsOf(t).lines.filter((l) => l.home).map((l) => l.id));
  return { who: nameOf(other), gave: cardRows(t).filter((r) => ownerOf(t, r.side) === userId && !home.has(r.id)).map((r) => r.name), left: isGoneAccount(other), said };
}
/** "Lugia for Jordan", as this person sees it: what they get comes first. */
function bothWays(t: TradeRow, viewer: number): string {
  const of = (mine: boolean) => nameList(cardRows(t).filter((r) => (r.side === "vendor") === ((viewer === t.vendor_id) === mine)).map((r) => r.name));
  return [of(false), of(true)].filter(Boolean).join(" for ") || "the cards";
}
const ownCards = (t: TradeRow, userId: number) => cardRows(t).flatMap((r) => ((r.side === "vendor") === (userId === t.vendor_id) && r.card_id !== null ? [r.card_id] : []));

/** Taking the card is no answer that nobody gave: whoever adds one from a trade that only the vendor called done says first whether it took place. */
export function assertSaid(userId: number, deal: string): void {
  const t = getDb().prepare("SELECT trade_id AS id FROM trade_cards WHERE id = ?").get(deal.startsWith("t:") ? Number(deal.slice(2)) : 0) as { id: number } | undefined;
  if (t && getTrade(userId, t.id).unsaid) throw new ValidationError("Say first whether you swapped the cards. The question is on the trade");
}

/** Takes away the mark that this trade put on a card of theirs (./gave-away.ts), wherever it is. One they have marked otherwise since stays so. */
function mineAgain(t: TradeRow, line: number, cardId: number): void {
  const db = getDb();
  const later = "SELECT 1 FROM trade_cards x JOIN trades o ON o.id = x.trade_id WHERE x.card_id = ? AND x.side = 'attendee' AND o.status = 'completed' AND o.id <> ? AND o.updated_at >= ?";
  if (db.prepare(later).get(cardId, t.id, t.updated_at)) return;
  // The vendor has it among their cards already.
  const h = db.prepare("SELECT id FROM handovers WHERE from_id = ? AND to_id = ? AND status = 'done' AND (deal = ? OR deal = '' AND card_id = ? AND done_at >= ?)").get(t.attendee_id, t.vendor_id, `t:${line}`, cardId, t.created_at) as { id: number } | undefined;
  if (h) copyDenied(t.attendee_id, h.id);
  else copyStands(`t:${line}`, true);
  notTraded(t.attendee_id, cardId);
}
/** Their own card is not traded after all, wherever it was marked so. One they have marked otherwise since stays so. */
export function notTraded(userId: number, cardId: number): void {
  const db = getDb(), at = db.prepare("SELECT id FROM show_cards WHERE card_id = ? AND status = 'traded' AND lent = 0 ORDER BY id DESC LIMIT 1").get(cardId) as { id: number } | undefined;
  if (at) setStatus(userId, at.id, "available");
  else if (db.prepare("SELECT 1 FROM sales_kept WHERE card_id = ? AND status = 'traded'").get(cardId)) notSold(userId, cardId);
}
