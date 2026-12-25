// A card is about to leave a case or a collection for good: whoever was counting on it hears that, and alerts they already
// have stop pointing at a page that is about to be gone. Called before the rows are deleted, because holds go with them.
import { getDb } from "@/lib/db";
import { CARD_BOOTH } from "@/lib/booths";
import { cardTitle, showPhase } from "@/lib/format";
import type { Card, Show } from "@/lib/types";
import { endBring } from "./bring";
import { leavingCovers } from "./covers";
import { settleEyes } from "./eyes-settle";
import { keepSales } from "./kept-sales";
import { leavingLots } from "./lot-settle";
import { missingLeaves, rememberLetGo } from "./missing-settle";
import { notify, rowKey } from "./notifications";
import { ringLost } from "./ring";
import { freezeShowSizes } from "./show-size";
import { chunks, cleanIds, placeholders } from "./util";

const JUST = { sold: "has been sold", traded: "has been traded", out: "is no longer in their case" };

/**
 * Everyone with a confirmed hold on these case entries hears that it has ended. When the card goes out of the case, so does everyone who has asked
 * and got no answer: their question goes with the entry, and they may be on their way to the table. Not after the show: nobody is waiting then.
 */
export function tellHolders(showCardIds: readonly number[], why: keyof typeof JUST): void {
  for (const ids of chunks(cleanIds(showCardIds))) {
    const rows = getDb()
      .prepare(
        `SELECT c.*, r.id AS hold, r.created_at AS asked_at, r.requester_id AS person, r.status AS hold_status, v.name AS vendor, s.name AS show_name, s.id AS at_show, ${CARD_BOOTH} AS booth, s.starts_on AS starts_on, s.ends_on AS ends_on, s.timezone AS timezone
         FROM reservations r JOIN show_cards sc ON sc.id = r.show_card_id JOIN show_vendors sv ON sv.id = sc.show_vendor_id
         JOIN shows s ON s.id = sv.show_id JOIN users v ON v.id = sv.user_id JOIN cards c ON c.id = sc.card_id
         WHERE (r.status = 'confirmed' OR (r.status = 'pending' AND ?)) AND r.show_card_id IN (${placeholders(ids.length)}) ORDER BY r.id`,
      )
      .all(Number(why === "out"), ...ids) as (Card & Pick<Show, "starts_on" | "ends_on" | "timezone"> & { hold: number; asked_at: string; person: number; hold_status: string; vendor: string; show_name: string; at_show: number; booth: string })[];
    for (const r of rows) {
      if (showPhase(r) === "past") continue;
      notify(r.person, {
        kind: "hold", dedupeKey: `hold-end:${rowKey({ id: r.hold, created_at: r.asked_at })}`, href: "/reservations",
        text: r.hold_status === "pending" ? `You asked ${r.vendor} to hold ${cardTitle(r)} at ${r.show_name}. It ${JUST[why]}, so nobody is holding it for you.` : `${r.vendor} was holding ${cardTitle(r)} for you at ${r.show_name}. It ${JUST[why]}, so your hold has ended.`,
      });
      // The hold goes with the card, so what the phone says is written now. Sold or traded, the hold stays and says it itself.
      if (why === "out") ringLost(r.person, r.hold, r.at_show, r.booth);
    }
  }
}

/** Alerts keep their text. One that opened a page that is going now opens the nearest one that stays. */
function repoint(to: Record<string, string>): void {
  const map = JSON.stringify(to);
  getDb()
    .prepare("UPDATE notifications SET href = (SELECT j.value FROM json_each(?) j WHERE j.key = notifications.href) WHERE href IN (SELECT key FROM json_each(?))")
    .run(map, map);
}

/** These entries are about to be deleted. `vendorToo`: the vendor is leaving the show, so their page there goes as well. */
export function leavingCase(showCardIds: readonly number[], vendorToo = false): void {
  const ids = cleanIds(showCardIds);
  if (!ids.length) return;
  freezeShowSizes(ids);
  rememberLetGo(ids);
  keepSales(ids);
  leavingLots(ids, vendorToo); // first: it tells a group once, not once per card on hold
  tellHolders(ids, "out");
  endBring(ids, vendorToo);
  settleEyes(ids, true);
  for (const part of chunks(ids)) {
    const rows = getDb()
      .prepare(
        `SELECT sc.id AS id, sv.id AS reg, sv.covers AS covers, s.slug AS slug FROM show_cards sc JOIN show_vendors sv ON sv.id = sc.show_vendor_id JOIN shows s ON s.id = sv.show_id
         WHERE sc.id IN (${placeholders(part.length)})`,
      )
      .all(...part) as { id: number; reg: number; covers: string; slug: string }[];
    for (const r of new Map(rows.filter((x) => x.covers).map((x) => [x.reg, x])).values()) leavingCovers(r.reg, r.covers, new Set(part));
    repoint(Object.fromEntries(rows.map((r) => [`/shows/${r.slug}/cards/${r.id}`, vendorToo ? `/shows/${r.slug}` : `/shows/${r.slug}/vendors/${r.reg}`])));
  }
}

/** What JSON lists about a table that is going: other people's ticks, and how many hunts led past it. The next table to join gets its number. */
export function leavingTables(showVendorIds: readonly number[]): void {
  const db = getDb();
  for (const id of showVendorIds) {
    const show = (db.prepare("SELECT show_id FROM show_vendors WHERE id = ?").get(id) as { show_id: number } | undefined)?.show_id;
    if (show === undefined) continue;
    const without = (json: string) => JSON.stringify((JSON.parse(json) as number[]).filter((v) => v !== id));
    for (const r of db.prepare("SELECT d.show_vendor_id AS id, d.been FROM show_vendors sv CROSS JOIN dealer_doors d ON d.show_vendor_id = sv.id WHERE sv.show_id = ? AND d.been <> '[]'").all(show) as { id: number; been: string }[]) {
      const been = without(r.been);
      if (been !== r.been) db.prepare("UPDATE dealer_doors SET been = ? WHERE show_vendor_id = ?").run(been, r.id);
    }
    for (const r of db.prepare("SELECT p.user_id, p.fixed, p.self, p.been FROM hunt_people p JOIN hunt_groups g ON g.id = p.group_id WHERE g.show_id = ?").all(show) as { user_id: number; fixed: string; self: string; been: string }[]) {
      const [fixed, self, been] = [r.fixed, r.self, r.been].map(without);
      if (fixed !== r.fixed || self !== r.self || been !== r.been) db.prepare("UPDATE hunt_people SET fixed = ?, self = ?, been = ? WHERE user_id = ? AND show_id = ?").run(fixed, self, been, r.user_id, show);
    }
    db.prepare("UPDATE kids_hunts SET led = json_remove(led, ?) WHERE show_id = ? AND json_type(led, ?) IS NOT NULL").run(`$."${id}"`, show, `$."${id}"`);
  }
}

/** Quick lines of these cards count as taken out, so that a phone which still has one does not write on the next card with the same number. */
function leavingQuick(cardIds: readonly number[]): void {
  const db = getDb(), going = new Set(cardIds);
  const tables = db.prepare("SELECT q.show_vendor_id AS id, q.lines FROM quick_tables q JOIN show_vendors sv ON sv.id = q.show_vendor_id WHERE sv.user_id IN (SELECT owner_id FROM cards WHERE id IN (SELECT value FROM json_each(?)))")
    .all(JSON.stringify(cardIds)) as { id: number; lines: string }[];
  for (const t of tables) {
    const lines = JSON.stringify(Object.fromEntries(Object.entries(JSON.parse(t.lines) as Record<string, number>).map(([key, card]) => [key, going.has(Math.abs(card)) ? 0 : card])));
    if (lines !== t.lines) db.prepare("UPDATE quick_tables SET lines = ? WHERE show_vendor_id = ?").run(lines, t.id);
  }
}

/** These cards are about to be deleted: out of every case, and out of agreed trades their owner promised them in. */
export function leavingCollection(cardIds: readonly number[]): void {
  const db = getDb();
  if (cardIds.length) leavingQuick(cardIds);
  for (const ids of chunks(cleanIds(cardIds))) {
    const marks = placeholders(ids.length);
    missingLeaves(ids);
    leavingCase((db.prepare(`SELECT id FROM show_cards WHERE card_id IN (${marks})`).all(...ids) as { id: number }[]).map((r) => r.id));
    // The other direction, a vendor's own card in an agreed trade, is a hold and was told as one.
    const promised = db
      .prepare(
        `SELECT t.id AS trade, t.created_at AS made_at, MIN(tc.id) AS line, t.vendor_id AS person, u.name AS who, MIN(tc.name) AS name, COUNT(*) AS n FROM trade_cards tc JOIN trades t ON t.id = tc.trade_id JOIN users u ON u.id = t.attendee_id
         WHERE tc.side = 'attendee' AND t.status = 'accepted' AND tc.card_id IN (${marks}) GROUP BY t.id`,
      )
      .all(...ids) as { trade: number; made_at: string; line: number; person: number; who: string; name: string; n: number }[];
    for (const p of promised) {
      notify(p.person, {
        kind: "trade", dedupeKey: `trade:${rowKey({ id: p.trade, created_at: p.made_at })}:gone:${p.line}`, href: "/trades",
        text: `${p.name}${p.n > 1 ? ` and ${p.n - 1} more` : ""} ${p.n > 1 ? "are" : "is"} no longer available for your agreed trade with ${p.who}. Look at what is left before you go ahead.`,
      });
    }
    repoint(Object.fromEntries(ids.map((id) => [`/cards/${id}`, "/cards"])));
  }
}
