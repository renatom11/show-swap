// A card is about to leave a case or a collection for good: whoever was counting on it hears that, and alerts they already
// have stop pointing at a page that is about to be gone. Called before the rows are deleted, because holds go with them.
import { getDb } from "@/lib/db";
import { cardTitle, showPhase } from "@/lib/format";
import type { Card, Show } from "@/lib/types";
import { endBring } from "./bring";
import { settleEyes } from "./eyes-settle";
import { leavingLots } from "./lot-settle";
import { missingLeaves, rememberLetGo } from "./missing-settle";
import { notify, rowKey } from "./notifications";
import { freezeShowSizes } from "./show-size";
import { chunks, cleanIds, placeholders } from "./util";

const JUST = { sold: "has been sold", traded: "has been traded", out: "is no longer in their case" };

/** Everyone with a confirmed hold on these case entries hears that it has ended. Not after the show: nobody is waiting then. */
export function tellHolders(showCardIds: readonly number[], why: keyof typeof JUST): void {
  for (const ids of chunks(cleanIds(showCardIds))) {
    const rows = getDb()
      .prepare(
        `SELECT c.*, r.id AS hold, r.created_at AS asked_at, r.requester_id AS person, v.name AS vendor, s.name AS show_name, s.starts_on AS starts_on, s.ends_on AS ends_on, s.timezone AS timezone
         FROM reservations r JOIN show_cards sc ON sc.id = r.show_card_id JOIN show_vendors sv ON sv.id = sc.show_vendor_id
         JOIN shows s ON s.id = sv.show_id JOIN users v ON v.id = sv.user_id JOIN cards c ON c.id = sc.card_id
         WHERE r.status = 'confirmed' AND r.show_card_id IN (${placeholders(ids.length)}) ORDER BY r.id`,
      )
      .all(...ids) as (Card & Pick<Show, "starts_on" | "ends_on" | "timezone"> & { hold: number; asked_at: string; person: number; vendor: string; show_name: string })[];
    for (const r of rows) {
      if (showPhase(r) === "past") continue;
      notify(r.person, {
        kind: "hold", dedupeKey: `hold-end:${rowKey({ id: r.hold, created_at: r.asked_at })}`, href: "/reservations",
        text: `${r.vendor} was holding ${cardTitle(r)} for you at ${r.show_name}. It ${JUST[why]}, so your hold has ended.`,
      });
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
  leavingLots(ids, vendorToo); // first: it tells a group once, not once per card on hold
  tellHolders(ids, "out");
  endBring(ids, vendorToo);
  settleEyes(ids, true);
  for (const part of chunks(ids)) {
    const rows = getDb()
      .prepare(
        `SELECT sc.id AS id, sv.id AS reg, s.slug AS slug FROM show_cards sc JOIN show_vendors sv ON sv.id = sc.show_vendor_id JOIN shows s ON s.id = sv.show_id
         WHERE sc.id IN (${placeholders(part.length)})`,
      )
      .all(...part) as { id: number; reg: number; slug: string }[];
    repoint(Object.fromEntries(rows.map((r) => [`/shows/${r.slug}/cards/${r.id}`, vendorToo ? `/shows/${r.slug}` : `/shows/${r.slug}/vendors/${r.reg}`])));
  }
}

/** These cards are about to be deleted: out of every case, and out of agreed trades their owner promised them in. */
export function leavingCollection(cardIds: readonly number[]): void {
  const db = getDb();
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
