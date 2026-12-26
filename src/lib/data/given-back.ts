// "I gave it back." One side says so, the other is asked "Do you have your Lugia again?", and only their yes makes it a fact. ShowSwap never decides
// who is right, so until that yes the card is nobody's to sell: out of the hands of whoever says it (their entry is marked as gone, freeze in
// ./trade-happened.ts), and in its owner's case and cards still marked traded. "We both have our own again" is the same question about both sides at once.
// - Said and answered are steps of the trade (trade_messages): says_gave, says_both, have_again, not_again, claim_off, have_own. Which cards it is about
//   stands on their lines: trade_cards.back_at (since when somebody says it was given back) and back_ok (it is home). Between three each card has its
//   own row, so it stands on that: loop_legs.back_at and back_says.
// - Nobody gets their own card back by their own word: not by saying that they gave the other one back, not with "We did not swap" after that, and not
//   with "I still have it" in My cards or in the case (assertHome).
// - A trade ends by it only when every card of it is home by the yes of the other side. After a no both read the page for a disagreement.
// - No answer never becomes a yes. When the other one has deleted their account, whoever stays can say what they have themselves (have_own), and it
//   says nothing about the one who left.
// Before this a card moved with the first word (events gave_back, gave_all, both_back). Those trades read as they did: such a card counts as home.
// This file only reads. It knows the database and nothing else, so that ./handed.ts can ask it.
import { getDb } from "@/lib/db";
import { ValidationError } from "./errors";

type Between = { id: number; attendee_id: number; vendor_id: number; status: string };
export interface BackLine { id: number; side: "attendee" | "vendor"; name: string; home: boolean; /** Whoever got it says that they gave it back. */ claimed: boolean }
export interface Claim { kind: "gave" | "both"; answer: "" | "yes" | "no" }
export interface Returns {
  lines: BackLine[];
  /** What each of the two says last, while it stands. */
  claims: Map<number, Claim>;
  /** How often each of them has said so. */
  times: Map<number, number>;
  /** Somebody has said that a card was given back, now or before. */
  any: boolean;
  /** Whose other card is home while their own is not, and who has not called it settled. */
  short: number[];
  /** Something is open. */
  standing: boolean;
}
const goneFor = (id: number) => getDb().prepare("SELECT 1 FROM accounts_off WHERE user_id = ? AND why = 'gone'").get(id) !== undefined;
export const ownerOf = (t: Pick<Between, "attendee_id" | "vendor_id">, side: "attendee" | "vendor"): number => (side === "vendor" ? t.vendor_id : t.attendee_id);

export function returnsOf(t: Between): Returns {
  const db = getDb(), claims = new Map<number, Claim>(), times = new Map<number, number>(), gaveAll = new Set<number>(), settled = new Set<number>();
  const steps = db.prepare(
    `SELECT tm.event AS event, m.sender_id AS who FROM trade_messages tm JOIN messages m ON m.id = tm.message_id
     WHERE tm.trade_id = ? AND tm.event IN ('says_gave','says_both','have_again','not_again','claim_off','settled','gave_back','gave_all') ORDER BY tm.message_id`,
  ).all(t.id) as { event: string; who: number }[];
  let before = false;
  for (const { event, who } of steps) {
    const other = t.attendee_id + t.vendor_id - who, theirs = claims.get(other);
    if (event.startsWith("says_")) { claims.set(who, { kind: event.slice(5) as Claim["kind"], answer: "" }); times.set(who, (times.get(who) ?? 0) + 1); settled.clear(); }
    else if (event === "claim_off") claims.delete(who);
    else if (event === "settled") settled.add(who);
    else if (/^gave_/.test(event)) { before = true; if (event === "gave_all") gaveAll.add(who); }
    else if (theirs) theirs.answer = event === "have_again" ? "yes" : "no";
  }
  const any = times.size > 0 || before, rows = db.prepare("SELECT id, side, name, back_at, back_ok FROM trade_cards WHERE trade_id = ? ORDER BY id").all(t.id) as { id: number; side: BackLine["side"]; name: string; back_at: string; back_ok: string }[];
  // From before: it went back with the first word.
  const moved = before ? new Set((db.prepare("SELECT deal FROM handovers WHERE status = 'back' AND deal IN (SELECT value FROM json_each(?))").all(JSON.stringify(rows.map((r) => `t:${r.id}`))) as { deal: string }[]).map((h) => h.deal)) : null;
  const lines = rows.map((r): BackLine => {
    const home = r.back_ok !== "" || gaveAll.has(ownerOf(t, r.side === "vendor" ? "attendee" : "vendor")) || Boolean(moved?.has(`t:${r.id}`));
    return { id: r.id, side: r.side, name: r.name, home, claimed: !home && r.back_at !== "" };
  });
  const of = (who: number) => lines.filter((l) => ownerOf(t, l.side) === who);
  const short = !any ? [] : [t.attendee_id, t.vendor_id].filter((who) => of(who).some((l) => !l.home) && of(t.attendee_id + t.vendor_id - who).some((l) => l.home) && !settled.has(who));
  return { lines, claims, times, any, short, standing: t.status === "completed" && ([...claims.values()].some((c) => c.answer !== "yes") || short.length > 0) };
}

/** The cards that somebody says they gave back, and the marks for whoever sees them in their own cards. */
export interface BackMark { words: string; href: string }
/** Of these cards of theirs: the ones they say they gave back, and their own that somebody says are back. Only while it is open. */
export function backMarks(userId: number, cardIds: readonly number[]): Map<number, BackMark> {
  const out = new Map<number, BackMark>(), ids = JSON.stringify(cardIds);
  if (!cardIds.length) return out;
  const rows = getDb().prepare(
    `SELECT c.id AS id, 1 AS mine, u.name AS who, '/inbox/' || t.thread_id || '#trade-' || t.id AS href FROM json_each(@ids) j CROSS JOIN cards c ON c.id = j.value JOIN handovers h ON h.new_card_id = c.id AND h.status = 'done'
       JOIN trade_cards tc ON h.deal = 't:' || tc.id OR h.deal = '' AND h.card_id = tc.card_id JOIN trades t ON t.id = tc.trade_id AND t.attendee_id + t.vendor_id = h.from_id + h.to_id AND (t.attendee_id = h.from_id OR t.vendor_id = h.from_id) JOIN users u ON u.id = h.from_id
     WHERE c.owner_id = @me AND t.status = 'completed' AND tc.back_at <> '' AND tc.back_ok = ''
     UNION ALL SELECT c.id, 0, u.name, '/inbox/' || t.thread_id || '#trade-' || t.id FROM json_each(@ids) j CROSS JOIN cards c ON c.id = j.value JOIN trade_cards tc ON tc.card_id = c.id JOIN trades t ON t.id = tc.trade_id JOIN users u ON u.id = t.attendee_id + t.vendor_id - c.owner_id
     WHERE c.owner_id = @me AND (t.attendee_id = @me OR t.vendor_id = @me) AND t.status = 'completed' AND tc.back_at <> '' AND tc.back_ok = ''
     UNION ALL SELECT c.id, 1, u.name, '/shows/' || s.slug || '/loops#loop-' || l.id FROM json_each(@ids) j CROSS JOIN cards c ON c.id = j.value JOIN handovers h ON h.new_card_id = c.id AND h.status = 'done' AND substr(h.deal, 1, 2) = 'l:'
       JOIN loop_legs g ON h.deal = 'l:' || g.loop_id || ':' || g.pos JOIN loops l ON l.id = g.loop_id JOIN shows s ON s.id = l.show_id JOIN users u ON u.id = g.giver_id WHERE c.owner_id = @me AND g.back_at <> '' AND g.back_says <> 'yes'
     UNION ALL SELECT c.id, 0, u.name, '/shows/' || s.slug || '/loops#loop-' || l.id FROM json_each(@ids) j CROSS JOIN cards c ON c.id = j.value JOIN loop_legs g ON g.card_id = c.id AND g.giver_id = c.owner_id JOIN loops l ON l.id = g.loop_id JOIN shows s ON s.id = l.show_id JOIN users u ON u.id = g.receiver_id
     WHERE c.owner_id = @me AND ${LEG_OPEN}`,
  ).all({ ids, me: userId }) as { id: number; mine: number; who: string; href: string }[];
  for (const r of rows) out.set(r.id, { words: r.mine ? "You say that you gave it back" : `${r.who} says it was given back`, href: r.href });
  return out;
}
/** SQL: whoever got the card of leg `g` says that they gave it back, and its giver has not said yes. Before that was asked, the card had moved with the word. */
export const LEG_OPEN = "(g.back_at <> '' AND g.back_says <> 'yes' AND EXISTS (SELECT 1 FROM handovers bh WHERE bh.deal = 'l:' || g.loop_id || ':' || g.pos AND bh.status = 'done'))";

const NOT_HOME = "This card is part of a trade that is not settled, so one side alone cannot say who has it. Say it on the trade. You find it under Trades";
/** One's own card does not come back by one's own word while the two do not agree about the trade it went in. Once the other one has left, it does. */
export function assertHome(cardId: number): void {
  const db = getDb();
  if (db.prepare(
    `SELECT 1 FROM handovers h JOIN trade_cards tc ON h.deal = 't:' || tc.id OR h.deal = '' AND h.card_id = tc.card_id JOIN trades t ON t.id = tc.trade_id AND t.attendee_id IN (h.from_id, h.to_id) AND t.vendor_id IN (h.from_id, h.to_id)
     WHERE h.new_card_id = @id AND h.status = 'done' AND t.status = 'completed' AND tc.back_at <> '' AND tc.back_ok = ''
     UNION ALL SELECT 1 FROM handovers h JOIN loop_legs g ON h.deal = 'l:' || g.loop_id || ':' || g.pos WHERE h.new_card_id = @id AND h.status = 'done' AND g.back_at <> '' AND g.back_says <> 'yes'
     UNION ALL SELECT 1 FROM loop_legs g JOIN loops l ON l.id = g.loop_id WHERE g.card_id = @id AND g.back_says <> 'yes' AND l.status IN ('agreed','done') AND (g.wrong_at <> '' OR ${LEG_OPEN})
       AND NOT EXISTS (SELECT 1 FROM accounts_off a WHERE a.user_id = g.receiver_id AND a.why = 'gone') LIMIT 1`,
  ).get({ id: cardId })) throw new ValidationError(NOT_HOME);
  const rows = db.prepare(
    `SELECT t.id, t.attendee_id, t.vendor_id, t.status, tc.id AS line, tc.side FROM trade_cards tc JOIN trades t ON t.id = tc.trade_id
     WHERE tc.card_id = ? AND t.status = 'completed' AND EXISTS (SELECT 1 FROM trade_messages tm WHERE tm.trade_id = t.id AND tm.event IN ('wrong','says_gave','says_both','gave_all','gave_back'))`,
  ).all(cardId) as (Between & { line: number; side: BackLine["side"] })[];
  for (const t of rows) {
    if (goneFor(t.attendee_id + t.vendor_id - ownerOf(t, t.side))) continue;
    const r = returnsOf(t);
    if (!r.lines.find((l) => l.id === t.line)?.home && (r.any || wrongOn(t.id))) throw new ValidationError(NOT_HOME);
  }
}
/** What went in a trade here and is in My cards of whoever got it: they say that they gave it back, and its owner is asked. Of a sale the seller's word is enough. */
export function assertNotTheirs(h: { deal: string; to_id: number | null; new_card_id: number | null; card_id: number | null; from_id: number | null }): void {
  if (h.to_id === null || h.new_card_id === null || goneFor(h.to_id)) return;
  const traded = /^[tl]:/.test(h.deal) || (h.card_id !== null && getDb().prepare("SELECT 1 FROM trade_cards tc JOIN trades t ON t.id = tc.trade_id WHERE tc.card_id = ? AND t.status = 'completed' AND ? IN (t.attendee_id, t.vendor_id) AND ? IN (t.attendee_id, t.vendor_id)").get(h.card_id, h.from_id, h.to_id) !== undefined);
  const has = traded && (getDb().prepare("SELECT u.name AS name FROM cards c JOIN users u ON u.id = c.owner_id WHERE c.id = ? AND c.owner_id = ? AND c.quantity > 0").get(h.new_card_id, h.to_id) as { name: string } | undefined);
  if (has) throw new ValidationError(`This card went in a trade, and ${has.name} has it in My cards. Ask them to tap “Give it back” there. Then you are asked whether you have it, and with your yes it is yours again`);
}
/** Somebody says that the card they got is another one, and has not called it settled. */
const wrongOn = (tradeId: number): boolean => {
  const last = new Map((getDb().prepare("SELECT m.sender_id AS who, tm.event AS event FROM trade_messages tm JOIN messages m ON m.id = tm.message_id WHERE tm.trade_id = ? AND tm.event IN ('wrong','settled') ORDER BY tm.message_id").all(tradeId) as { who: number; event: string }[]).map((r) => [r.who, r.event]));
  return [...last.values()].includes("wrong");
};
