// "Vintage Vault says the cards changed hands": the vendor marks a trade as done, alone. The other person can say yes, say that it did not
// happen, or say nothing, and then it stays what the vendor says. The site does not decide who is right.
//  - "That did not happen": the trade is 'cancelled' with trades.says = 'no', as a hold is after "That wasn't me" (notMyHold in ./reservations.ts).
//    So everything that counts finished trades and holds leaves it out by itself. What they gave is theirs again, as after "I still have it".
//    The vendor's own cards stay as the vendor marked them: that is what the vendor says about their own case, and they can put them back there.
//  - "It did after all" makes it what it was, unless the vendor has put a card of it back on sale.
//  - Whoever has added a card of the trade to theirs has it, so they give it back first.
import { getDb } from "@/lib/db";
import { setStatus } from "./case";
import { NotAllowedError, ValidationError } from "./errors";
import { gaveAway } from "./gave-away";
import { haveItAgain } from "./handover";
import { notSold } from "./kept-sales";
import { assertActive } from "./standing";
import { cardRows, loadTrade, sayTrade, setTradeStatus, toView, tookIt, type TradeRow, type TradeView } from "./trades";
import { tx } from "./util";

/** Only the person who traded with the vendor. `yes` false: it did not happen. */
export function tradeHappened(userId: number, tradeId: number, yes: boolean): TradeView {
  assertActive(userId);
  return tx(() => {
    const t = loadTrade(userId, tradeId), db = getDb(), rows = cardRows(t);
    if (t.attendee_id !== userId) throw new NotAllowedError("The other person says whether it is right");
    const off = t.status === "cancelled" && t.says === "no";
    if (!off && t.status !== "completed") throw new ValidationError("Nobody has said that this trade is done");
    const write = (says: "yes" | "no") => db.prepare("UPDATE trades SET says = ? WHERE id = ?").run(says, t.id);
    const holds = rows.flatMap((r) => r.reservation_id ?? []);
    if (yes && off) {
      const back = rows.find((r) => r.side === "vendor" && r.show_card_id !== null && r.show_card_status !== "sold" && r.show_card_status !== "traded");
      if (back) throw new ValidationError(`${back.name} is back in the vendor’s case since. Write to them, or propose the trade again`);
      for (const id of holds) db.prepare("UPDATE reservations SET status = 'completed', outcome = 'traded', was = 'confirmed', not_me = '' WHERE id = ? AND not_me = 'trade'").run(id);
      setTradeStatus(t.id, "completed");
      for (const r of rows) if (r.side === "attendee" && r.card_id !== null) db.prepare("UPDATE trade_cards SET card_id = ? WHERE id = ?").run(gaveAway(r.card_id, t.vendor_id), r.id);
      sayTrade(userId, t, "did", "The cards did change hands after all.");
    }
    if (yes) write("yes");
    else if (!off) {
      const got = rows.find((r) => tookIt(t, r));
      if (got) throw new ValidationError(`You have added ${got.name} to your cards. If you do not have it, open it in My cards and tap “Give it back” first`);
      for (const r of rows) if (r.side === "attendee" && r.card_id !== null) mineAgain(t, r.id, r.card_id);
      for (const id of holds) db.prepare("UPDATE reservations SET status = 'cancelled', outcome = '', was = '', not_me = 'trade' WHERE id = ? AND status = 'completed'").run(id);
      setTradeStatus(t.id, "cancelled");
      write("no");
      sayTrade(userId, t, "did_not", "This trade did not happen.");
    }
    return toView(loadTrade(userId, tradeId), userId);
  });
}

/** Takes away the mark that this trade put on a card of theirs (./gave-away.ts), wherever it is. One they have marked otherwise since stays so. */
function mineAgain(t: TradeRow, line: number, cardId: number): void {
  const db = getDb();
  const later = "SELECT 1 FROM trade_cards x JOIN trades o ON o.id = x.trade_id WHERE x.card_id = ? AND x.side = 'attendee' AND o.status = 'completed' AND o.id <> ? AND o.updated_at >= ?";
  if (db.prepare(later).get(cardId, t.id, t.updated_at)) return;
  // The vendor has it among their cards already: that row stays theirs, and they hear about it.
  const h = db.prepare("SELECT id FROM handovers WHERE from_id = ? AND to_id = ? AND status = 'done' AND (deal = ? OR deal = '' AND card_id = ? AND done_at >= ?)").get(t.attendee_id, t.vendor_id, `t:${line}`, cardId, t.created_at) as { id: number } | undefined;
  if (h) haveItAgain(t.attendee_id, h.id);
  const at = db.prepare("SELECT id FROM show_cards WHERE card_id = ? AND status = 'traded' AND lent = 0 ORDER BY id DESC LIMIT 1").get(cardId) as { id: number } | undefined;
  if (at) setStatus(t.attendee_id, at.id, "available");
  else if (db.prepare("SELECT 1 FROM sales_kept WHERE card_id = ? AND status = 'traded'").get(cardId)) notSold(t.attendee_id, cardId);
}
