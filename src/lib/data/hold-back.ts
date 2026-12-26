// "Undo" of "Take out": the holds and requests that ended because the card left the case are there again, as they were (./case-out.ts keeps them
// meanwhile, in out_links). Only right after, with Undo: for a card that is put in again later nobody holds anything by itself, and whoever had
// it reads that it is back. What was over before, a no or a hold somebody let go of, is written down again either way.
import { getDb } from "@/lib/db";
import { showPhase } from "@/lib/format";
import type { Reservation, Show } from "@/lib/types";
import { backToAsk, newsAsItWas, newsOf, tellHold, type OldNews } from "./hold-news";
import { settleLoops } from "./loop-settle";
import { ringHold } from "./ring";
import { closedTo } from "./standing";
import { stir } from "./news";
import { knowsItIsThere } from "./told-gone";
import { nowIso, sameCardKey } from "./util";
import { shownSql } from "./part";

type Stored = Omit<Reservation, "id" | "show_card_id" | "requester_id"> & Record<string, string | number>;
interface Had { row: Stored; news: OldNews; /** A trade, a loop or a lot had made it, and that has its own end. */ deal: boolean }
type Link = { show_card_id: number; user_id: number; ref: number; what: "hold" | "aside" | "word"; had: string };
/** Somebody whose hold can't come back, for the vendor alone. */
export interface LostHold { name: string; card: string; entry: number; person: number }
const isOpen = (h: Had) => h.row.status === "pending" || h.row.status === "confirmed";
const put = (l: Link) => getDb().prepare("INSERT OR REPLACE INTO out_links (what, show_card_id, user_id, ref, had) VALUES (?, ?, ?, ?, ?)").run(l.what, l.show_card_id, l.user_id, l.ref, l.had);

/** These are about to go from their case. Call it before ./leaving tells anybody: what they had read until then is kept too. */
export function noteHolds(showCardIds: readonly number[]): void {
  const db = getDb(), ids = JSON.stringify(showCardIds);
  const rows = db.prepare(
    `SELECT r.*, sv.show_id AS at_show, EXISTS (SELECT 1 FROM trade_cards x WHERE x.reservation_id = r.id) OR EXISTS (SELECT 1 FROM loop_legs x WHERE x.reservation_id = r.id) OR EXISTS (SELECT 1 FROM lot_holds x WHERE x.reservation_id = r.id) AS deal
     FROM json_each(?) j CROSS JOIN reservations r ON r.show_card_id = j.value JOIN show_cards sc ON sc.id = r.show_card_id JOIN show_vendors sv ON sv.id = sc.show_vendor_id ORDER BY r.id`,
  ).all(ids) as (Reservation & { at_show: number; deal: number })[];
  for (const { id, show_card_id, requester_id, at_show, deal, ...row } of rows) {
    const had: Had = { row: row as unknown as Stored, news: newsOf(requester_id, { id, created_at: row.created_at, asked_with: row.asked_with, show_id: at_show }), deal: deal === 1 };
    put({ what: "hold", show_card_id, user_id: requester_id, ref: id, had: JSON.stringify(had) });
  }
  // What the vendor had put aside by hand.
  for (const c of db.prepare(
    `SELECT sc.id, sv.user_id, sc.held FROM json_each(?) j CROSS JOIN show_cards sc ON sc.id = j.value JOIN show_vendors sv ON sv.id = sc.show_vendor_id
     WHERE sc.held > 0 OR (sc.status = 'reserved' AND NOT EXISTS (SELECT 1 FROM reservations r WHERE r.show_card_id = sc.id AND r.status = 'confirmed'))`,
  ).all(ids) as { id: number; user_id: number; held: number }[]) put({ what: "aside", show_card_id: c.id, user_id: c.user_id, ref: 0, had: JSON.stringify(Math.max(1, c.held)) });
  // And for whom, until the doors close (./aside.ts).
  for (const { id, show_card_id, owner, ...w } of db.prepare("SELECT w.*, sv.user_id AS owner FROM json_each(?) j CROSS JOIN aside_words w ON w.show_card_id = j.value JOIN show_cards sc ON sc.id = w.show_card_id JOIN show_vendors sv ON sv.id = sc.show_vendor_id").all(ids) as { id: number; show_card_id: number; owner: number }[]) put({ what: "word", show_card_id, user_id: owner, ref: id, had: JSON.stringify(w) });
}

/** What waits for these, out of out_links. */
export function takeHolds(showCardIds: readonly number[]): Link[] {
  const where = "WHERE what IN ('hold','aside','word') AND show_card_id IN (SELECT value FROM json_each(?))", ids = JSON.stringify(showCardIds), db = getDb();
  const links = db.prepare(`SELECT show_card_id, user_id, ref, what, had FROM out_links ${where} ORDER BY ref`).all(ids) as Link[];
  if (links.length) db.prepare(`DELETE FROM out_links ${where}`).run(ids);
  return links;
}

/** These holds are about to stand again, so nobody has to hear that their card is back. Call it before the cards go in. */
export function holdsWaiting(links: readonly Link[], showId: number, was: ReadonlyMap<number, { entry?: number }>): void {
  const cardOf = new Map([...was].map(([card, w]) => [w.entry, card]));
  for (const l of links) {
    const h = l.what === "hold" ? (JSON.parse(l.had) as Had) : null;
    if (!h || !isOpen(h) || h.deal) continue;
    const c = getDb().prepare("SELECT name, set_name, card_number, variant FROM cards WHERE id = ?").get(cardOf.get(l.show_card_id) ?? 0) as Parameters<typeof sameCardKey>[0] | undefined;
    if (c) knowsItIsThere(l.user_id, showId, sameCardKey(c));
  }
}

/** Its number again, unless another one has got that. */
function insert(l: Link, row: Stored): number {
  const db = getDb(), keys = Object.keys(row), free = !db.prepare("SELECT 1 FROM reservations WHERE id = ?").get(l.ref);
  return Number(db.prepare(`INSERT INTO reservations (id, show_card_id, requester_id, ${keys.join(", ")}) VALUES (?, ?, ?, ${keys.map(() => "?").join(", ")})`)
    .run(free ? l.ref : null, l.show_card_id, l.user_id, ...keys.map((k) => row[k])).lastInsertRowid);
}

/** The cards are in the case again, by whatever way but Undo. */
export function holdsOver(links: readonly Link[]): void {
  for (const l of links) {
    if (l.what !== "hold") continue;
    const h = JSON.parse(l.had) as Had;
    if (isOpen(h)) backToAsk(l.user_id, { id: l.ref, created_at: h.row.created_at }, l.show_card_id);
    else insert(l, h.row);
  }
}

/** "Undo". A card that could not be put back keeps what waits for it. Run it inside a transaction. */
export function holdsAgain(links: readonly Link[], vendorId: number, regId: number): { back: number; lost: LostHold[] } {
  const db = getDb(), by = new Map<number, Link[]>(), out = { back: 0, lost: [] as LostHold[] }, moved = new Map<number, number>();
  for (const l of links) by.set(l.show_card_id, [...(by.get(l.show_card_id) ?? []), l]);
  const shut = links.length ? closedTo(vendorId) : new Set<number>();
  const nameOf = (id: number) => (db.prepare("SELECT name FROM users WHERE id = ?").get(id) as { name: string }).name;
  for (const [entry, all] of by) {
    const line = db.prepare(
      `SELECT c.id AS card, c.name, CASE WHEN sc.lent > 0 THEN 1 ELSE MAX(1, ${shownSql()}) END AS copies, s.starts_on, s.ends_on, s.timezone FROM show_cards sc JOIN cards c ON c.id = sc.card_id
       JOIN show_vendors sv ON sv.id = sc.show_vendor_id JOIN shows s ON s.id = sv.show_id WHERE sc.id = ?`).get(entry) as (Pick<Show, "starts_on" | "ends_on" | "timezone"> & { card: number; name: string; copies: number }) | undefined;
    const card = line?.name ?? (db.prepare("SELECT c.name FROM case_out o CROSS JOIN json_each(o.cards) j JOIN cards c ON c.id = json_extract(j.value, '$[0]') WHERE o.show_vendor_id = ? AND json_extract(j.value, '$[4]') = ?").get(regId, entry) as { name: string } | undefined)?.name ?? "that card";
    const holds = all.filter((l) => l.what === "hold").map((l) => ({ l, h: JSON.parse(l.had) as Had })), lose = (person: number) => {
      out.lost.push({ name: nameOf(person), card, entry, person });
      db.prepare("INSERT OR REPLACE INTO out_links (what, show_card_id, user_id, ref) VALUES ('lost', ?, ?, ?)").run(entry, person, regId);
    };
    if (!line) {
      for (const l of all) put(l);
      for (const { l, h } of holds) if (h.row.status === "confirmed") lose(l.user_id);
      continue;
    }
    let room = line.copies;
    // A yes before a question: what is kept comes first.
    for (const { l, h } of [...holds].sort((a, b) => Number(b.h.row.status === "confirmed") - Number(a.h.row.status === "confirmed"))) {
      const kept = h.row.status === "confirmed", over = showPhase(line) === "past";
      if (isOpen(h) && (h.deal || shut.has(l.user_id) || closedTo(l.user_id).has(vendorId) || (kept && room < 1))) {
        if (kept) lose(l.user_id);
        continue;
      }
      const n = kept ? Math.min(h.row.copies, room) : h.row.copies;
      if (kept) room -= n;
      const id = insert(l, { ...h.row, copies: n, asked_with: moved.get(h.row.asked_with) ?? h.row.asked_with, ...(isOpen(h) && { updated_at: nowIso() }) });
      if (id !== l.ref) { moved.set(l.ref, id); db.prepare("UPDATE reservations SET asked_with = ? WHERE asked_with = ? AND requester_id = ?").run(id, l.ref, l.user_id); }
      if (!isOpen(h)) continue;
      out.back++;
      if (!over && !newsAsItWas(id, l.ref, h.news)) tellHold(id, "back");
      ringHold(l.user_id, id);
      stir(l.user_id);
    }
    const aside = Math.min(all.filter((l) => l.what === "aside").reduce((n, l) => n + Number(l.had), 0), room);
    db.prepare("UPDATE show_cards SET held = ?, status = CASE WHEN ? THEN 'reserved' ELSE status END, updated_at = ? WHERE id = ?").run(line.copies > 1 ? aside : 0, Number(room - aside < 1), nowIso(), entry);
    for (const l of aside ? all.filter((l) => l.what === "word").slice(0, aside) : []) db.prepare(`INSERT INTO aside_words (show_card_id, word, back, by_id, at, until, tap) SELECT ?, j ->> 'word', j ->> 'back', j ->> 'by_id', j ->> 'at', j ->> 'until', j ->> 'tap' FROM (SELECT ? AS j) WHERE j ->> 'until' > ?`).run(entry, l.had, nowIso());
    settleLoops([line.card]);
  }
  return out;
}
/** Whom a vendor may write to because their hold could not be brought back. */
export const lostHold = (vendorId: number, entry: number, person: number): { show_id: number } | null =>
  (getDb().prepare("SELECT sv.show_id FROM out_links o JOIN show_vendors sv ON sv.id = o.ref WHERE o.what = 'lost' AND o.show_card_id = ? AND o.user_id = ? AND sv.user_id = ?").get(entry, person, vendorId) as { show_id: number } | undefined) ?? null;
