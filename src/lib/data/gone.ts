// "Sold or gone" for many cards of one's own at once: what is not in the file any more, or anything else that is ticked in My cards. It is the
// sale that "Sold it" marks (./sold-home.ts), so everything that knows a sold card knows these too, and each comes back on its own. The whole
// line goes, once: cards.gone_qty keeps how many copies there were, and by it the lists of a show leave the card out instead of calling it sold
// (./sheets.ts, ./pocket.ts, getVendorCase), because nobody knows that it was. Whatever undoes the sale (applyShowCardStatus in ./util.ts,
// notSold in ./kept-sales.ts, putBack here) puts the number back.
import { getDb } from "@/lib/db";
import { assertOwnsCards } from "./cards";
import { HANDED, MARKED_GONE, handedOverIds } from "./handed";
import { lentLocked } from "./lent-settle";
import { settleLoops } from "./loop-settle";
import { settleMissing } from "./missing-settle";
import { setStatus } from "./case";
import { assertActive } from "./standing";
import { holdsToday } from "./trades";
import { applyShowCardStatus, nowIso, tx } from "./util";
import { IN_LOT } from "./lot-guard";

const ON_SHOW = `sv.user_id = ? AND sc.lent = 0 AND sc.status IN ('available','reserved') AND s.ends_on >= (SELECT value FROM json_each(?) WHERE key = s.timezone)`;

/** The case each of these cards lies in at a show that is not over, the first one of several. */
export function casesOf(userId: number, cardIds: readonly number[]): Map<number, { entry: number; show: string }> {
  if (!cardIds.length) return new Map();
  const rows = getDb().prepare(
    `SELECT sc.card_id AS id, sc.id AS entry, s.name AS show FROM json_each(?) j CROSS JOIN show_cards sc ON sc.card_id = j.value JOIN show_vendors sv ON sv.id = sc.show_vendor_id JOIN shows s ON s.id = sv.show_id
     WHERE ${ON_SHOW} ORDER BY s.starts_on DESC, sc.id DESC`,
  ).all(JSON.stringify(cardIds), userId, holdsToday()) as { id: number; entry: number; show: string }[];
  return new Map(rows.map(({ id, ...at }) => [id, at])); // the last one said wins
}

/** Those somebody waits for: on hold or asked for in a case, in an agreed trade or loop, in a standing lot, or in somebody else's case. */
function promised(userId: number, cardIds: readonly number[]): Set<number> {
  const ids = JSON.stringify(cardIds);
  const rows = getDb().prepare(
    `SELECT sc.card_id AS id FROM json_each(?) j CROSS JOIN show_cards sc ON sc.card_id = j.value JOIN show_vendors sv ON sv.id = sc.show_vendor_id JOIN shows s ON s.id = sv.show_id
       WHERE ${ON_SHOW} AND (sc.status = 'reserved' OR sc.held > 0 OR ${IN_LOT} OR EXISTS (SELECT 1 FROM reservations r WHERE r.show_card_id = sc.id AND r.status IN ('pending','confirmed')))
     UNION SELECT tc.card_id FROM json_each(?) j CROSS JOIN trade_cards tc ON tc.card_id = j.value JOIN trades t ON t.id = tc.trade_id WHERE t.status = 'accepted'
     UNION SELECT g.card_id FROM json_each(?) j CROSS JOIN loop_legs g ON g.card_id = j.value JOIN loops l ON l.id = g.loop_id WHERE l.status = 'agreed'`,
  ).all(ids, userId, holdsToday(), ids, ids) as { id: number }[];
  return new Set([...rows.map((r) => r.id), ...lentLocked(userId, cardIds).keys()]);
}

export interface GoneAsk { /** The cards it would be. */ ids: number[]; /** How many of them lie in a case, by show. */ cases: { show: string; n: number }[]; /** Left out, by name. */ promised: string[] }
/** Owner only. What "Sold or gone" would do with these cards. Changes nothing. */
export function aboutGone(userId: number, cardIds: readonly number[]): GoneAsk {
  const rows = getDb().prepare(
    `SELECT c.id, c.name FROM json_each(?) j CROSS JOIN cards c ON c.id = j.value WHERE c.quantity > 0 AND NOT ${HANDED("c")} AND NOT (c.quantity = 1 AND ${MARKED_GONE("c")}) ORDER BY c.name COLLATE NOCASE, c.id`,
  ).all(JSON.stringify(assertOwnsCards(userId, cardIds))) as { id: number; name: string }[];
  const wait = promised(userId, rows.map((r) => r.id)), ids = rows.filter((r) => !wait.has(r.id)).map((r) => r.id), cases = new Map<string, number>();
  for (const { show } of casesOf(userId, ids).values()) cases.set(show, (cases.get(show) ?? 0) + 1);
  return { ids, cases: [...cases].map(([show, n]) => ({ show, n })), promised: rows.filter((r) => wait.has(r.id)).map((r) => r.name) };
}

/** Owner only: they went. Whoever is promised one keeps it. Returns the cards that are marked now. */
export function markGone(userId: number, cardIds: readonly number[]): number[] {
  assertActive(userId);
  return tx(() => {
    const db = getDb(), { ids } = aboutGone(userId, cardIds), now = nowIso(), cases = casesOf(userId, ids);
    if (!ids.length) return ids;
    db.prepare("UPDATE cards SET gone_qty = quantity, quantity = 1, updated_at = ? WHERE id IN (SELECT value FROM json_each(?))").run(now, JSON.stringify(ids));
    for (const { entry } of cases.values()) applyShowCardStatus(entry, "sold", { elsewhere: true, confirmedTo: "declined" });
    const home = ids.filter((id) => !cases.has(id));
    if (home.length) {
      db.prepare("INSERT OR REPLACE INTO sales_kept (card_id, show_id, status, at, location, added_at) SELECT value, NULL, 'sold', ?, 'off_site', ? FROM json_each(?)").run(now, now, JSON.stringify(home));
      settleMissing(home);
      settleLoops(home);
    }
    return ids;
  });
}

/** Owner only: they did not go. Each is as it was, in its case too. What was put back or handed over since is left alone. Returns how many came back. */
export function putBack(userId: number, cardIds: readonly number[]): number {
  assertActive(userId);
  return tx(() => {
    const own = assertOwnsCards(userId, cardIds), theirs = handedOverIds(own);
    const db = getDb(), rows = (db.prepare(
      `SELECT c.id, (SELECT g.id FROM show_cards g WHERE g.card_id = c.id AND g.status = 'sold' ORDER BY g.gone_at DESC, g.id DESC LIMIT 1) AS entry
       FROM json_each(?) j CROSS JOIN cards c ON c.id = j.value WHERE c.quantity = 1 AND ${MARKED_GONE("c")}
         AND (entry IS NOT NULL OR EXISTS (SELECT 1 FROM sales_kept k WHERE k.card_id = c.id AND k.status = 'sold'))`,
    ).all(JSON.stringify(own)) as { id: number; entry: number | null }[]).filter((r) => !theirs.has(r.id));
    for (const { entry } of rows) if (entry !== null) setStatus(userId, entry, "available");
    // Those that lay in no case, as notSold does it for one, in as many statements for all of them.
    const home = rows.filter((r) => r.entry === null).map((r) => r.id), ids = JSON.stringify(home), those = "IN (SELECT value FROM json_each(?))", now = nowIso();
    if (home.length) {
      db.prepare(`UPDATE handovers SET status = 'off', done_at = ? WHERE status IN ('open','held') AND card_id ${those}`).run(now, ids);
      for (const table of ["sales_kept", "took_in"]) db.prepare(`DELETE FROM ${table} WHERE card_id ${those}`).run(ids);
      db.prepare(`UPDATE cards SET mine_at = ?, quantity = MAX(quantity, gone_qty), gone_qty = 0 WHERE id ${those}`).run(now, ids);
      settleLoops(home);
    }
    return rows.length;
  });
}
