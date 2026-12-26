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
//  - Whoever has added a card of the trade to theirs has it, so they give it back first.
import { getDb } from "@/lib/db";
import { setStatus } from "./case";
import { NotAllowedError, ValidationError } from "./errors";
import { askKey, cameKey, saidYes } from "./gave-away";
import { copyDenied, copyStands } from "./handover";
import { forgetKey } from "./hold-news";
import { notKey } from "./news";
import { notSold } from "./kept-sales";
import { notify, rowKey } from "./notifications";
import { assertActive } from "./standing";
import { settleLoops } from "./loop-settle";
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
      const got = rows.find((r) => tookIt(t, r));
      if (got) throw new ValidationError(`You have added ${got.name} to your cards. If you do not have it, open it in My cards and tap “Give it back” first`);
      for (const r of rows) if (r.side === "attendee" && r.card_id !== null) mineAgain(t, r.id, r.card_id);
      for (const id of holds) db.prepare("UPDATE reservations SET status = 'cancelled', outcome = '', was = '', not_me = 'trade' WHERE id = ? AND status = 'completed'").run(id);
      setTradeStatus(t.id, "cancelled");
      db.prepare("UPDATE trades SET says = 'no' WHERE id = ?").run(t.id);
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
    notify(other, { kind: "trade", dedupeKey: notKey(rowKey(t), t.show_id, `wrong:${other}:${yes}`), href: `/inbox/${t.thread_id}#trade-${t.id}`, text: `${nameOf(userId)} says that ${yes ? "it was another card" : "you got the card you agreed on"}: ${nameList(gotBy(t, other))}. See what to do now.` });
    return toView(loadTrade(userId, tradeId), userId);
  });
}
/** Whoever said it takes it back, at any time. Also a paused person, because it only ends something. */
export function wrongSettled(userId: number, tradeId: number): TradeView {
  return tx(() => {
    const t = loadTrade(userId, tradeId);
    if (!answersOf(t, userId).wrong.mine) throw new ValidationError("There is nothing to take back here. Look at the trade again");
    sayTrade(userId, t, "settled", "It is settled.");
    return toView(loadTrade(userId, tradeId), userId);
  });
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
