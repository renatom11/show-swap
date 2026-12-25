// Sightings: where a card like the one somebody is after has turned up, and who had it. The answer to "nobody has it".
//
// Made only of cases that anybody could look into while the show was open: never a personal collection card, a card that was listed as
// staying home, or anything outside a case. It is worked out from those cases each time and kept nowhere, so a case that is taken
// down, a card that is deleted and a vendor who leaves ShowSwap are gone from it at once. Nothing about what anything sold for.
//
// "A card like this" is whatever the want matches. Whether it was one card travelling or several is told by the slab's certificate
// number, or by the card's own row in its owner's collection, followed through a sale at the table (handovers).
import { getDb } from "@/lib/db";
import { cardTitle, showPhase, showToday, type Clock } from "@/lib/format";
import type { Card, Want } from "@/lib/types";
import type { SightingFacts } from "@/lib/worth/words";
import { tellLatest } from "./bring";
import { NotAllowedError, NotFoundError, ValidationError } from "./errors";
import { rowKey } from "./notifications";
import { nameAt } from "./old-names";
import { assertActive, assertReach, closedTo } from "./standing";
import { getShow } from "./shows";
import { nowIso, showTodaySql } from "./util";
import { caseMatcher, meantBy, type MatchableCard, type WantCriteria } from "./want-match";
import { showPlans } from "./worth";

/** Older shows than this say little about where a card turns up now. */
export const SIGHTING_DAYS = 400;
/** Cards one person can ask for at one show, as with "Bring it". */
export const MAX_SIGHTING_ASKS = 25;
const DAY_MS = 86_400_000;

type SeenCard = Pick<Card, "name" | "set_name" | "card_number" | "year" | "variant" | "grader" | "grade">;
interface Seen extends Omit<MatchableCard, "text">, SeenCard {
  show_card_id: number; card_id: number; cert_number: string; quantity: number; status: string; updated_at: string; added_at: string; condition: string;
  vendor_id: number; vendor: string;
  show_id: number; show_name: string; slug: string; city: string; starts_on: string; ends_on: string; timezone: string;
}
export interface Sighting extends SightingFacts {
  /** The latest one, for a link to it. */
  card: SeenCard & { show_card_id: number; slug: string };
  /** Who can be asked to bring one: they showed one, and are signed up for a show this person has not ruled out. */
  ask: { vendor: string; show_name: string; show_id: number; show_card_id: number; asked: boolean } | null;
}

/** Every card in an open case since `SIGHTING_DAYS` that one of these wants means, latest show first. */
function seenCards(wants: readonly Pick<WantCriteria, "query">[], at: Clock): Seen[] {
  if (!wants.length) return [];
  const today = showTodaySql(at);
  const from = new Date((at instanceof Date ? at : new Date(at)).getTime() - SIGHTING_DAYS * DAY_MS).toISOString().slice(0, 10);
  const only = meantBy(wants);
  const rows = getDb()
    .prepare(
      `SELECT sc.id AS show_card_id, sc.status AS status, sc.updated_at AS updated_at, sc.added_at AS added_at, sv.user_id AS vendor_id, sv.user_id AS owner_id, u.name AS vendor,
              c.id AS card_id, c.name AS name, c.set_name AS set_name, c.card_number AS card_number, c.year AS year, c.variant AS variant, c.condition AS condition,
              c.grader AS grader, c.grade AS grade, CASE WHEN sc.lent > 0 THEN '' ELSE c.cert_number END AS cert_number, c.quantity AS quantity,
              s.id AS show_id, s.name AS show_name, s.slug AS slug, s.city AS city, s.starts_on AS starts_on, s.ends_on AS ends_on, s.timezone AS timezone
       FROM shows s JOIN show_vendors sv ON sv.show_id = s.id JOIN show_cards sc ON sc.show_vendor_id = sv.id JOIN cards c ON c.id = sc.card_id
       JOIN users u ON u.id = sv.user_id
       WHERE s.removed_at = '' AND sv.removed_at = '' AND s.ends_on >= ? AND s.starts_on <= ${today.sql} AND c.intent <> 'pc' AND c.gone_qty = 0 AND (c.copy_of IS NULL OR c.quantity > 0)
         AND ${only.sql}
         AND NOT EXISTS (SELECT 1 FROM accounts_off o WHERE o.user_id = sv.user_id)
         AND (sc.location <> 'off_site' OR EXISTS (SELECT 1 FROM pack_marks m WHERE m.show_card_id = sc.id AND m.back_day <> ''))
       ORDER BY s.starts_on DESC, sc.id DESC`,
    )
    .all(from, ...today.params, ...only.params) as Seen[];
  for (const r of rows) r.vendor = nameAt(r.show_id, r.vendor_id, r.vendor);
  // The rules of the passport: put into the case after the show, or sold before it opened, and it was not there.
  const gone = new Map<number, string>();
  for (const r of rows) if (isGone(r) && r.quantity <= 1 && r.updated_at < (gone.get(r.card_id) ?? "~")) gone.set(r.card_id, r.updated_at);
  return rows.filter((r) => {
    if (r.added_at && showToday(r.timezone, r.added_at) > r.ends_on) return false;
    const sold = gone.get(r.card_id);
    return !sold || showToday(r.timezone, sold) >= r.starts_on;
  });
}
const isGone = (r: Pick<Seen, "status">) => r.status === "sold" || r.status === "traded";

/** How many physical cards these are, or null when an entry stands for several. */
function copiesAmong(seen: readonly Seen[]): number | null {
  if (seen.some((r) => r.quantity > 1)) return null;
  const moved = new Map(
    (getDb()
      .prepare("SELECT card_id AS a, new_card_id AS b FROM handovers WHERE status = 'done' AND whole = 1 AND card_id IS NOT NULL AND new_card_id IN (SELECT value FROM json_each(?))")
      .all(JSON.stringify(seen.map((r) => r.card_id))) as { a: number; b: number }[]).map((h) => [h.b, h.a]),
  );
  const first = (id: number) => { for (let i = 0; i < 20 && moved.has(id); i++) id = moved.get(id)!; return id; };
  return new Set(seen.map((r) => (r.cert_number.trim() ? `cert ${r.grader.trim().toLowerCase()} ${r.cert_number.trim()}` : `row ${first(r.card_id)}`))).size;
}

export interface ComingShow { id: number; name: string; slug: string; city: string; starts_on: string; ends_on: string }
/** Vendor -> the shows to come that they are signed up for, soonest first. That list is public. */
export function comingUp(vendorIds: readonly number[], at: Clock): Map<number, ComingShow[]> {
  const today = showTodaySql(at);
  const rows = getDb()
    .prepare(
      `SELECT sv.user_id AS vendor, s.id AS id, s.name AS name, s.slug AS slug, s.city AS city, s.starts_on AS starts_on, s.ends_on AS ends_on FROM show_vendors sv JOIN shows s ON s.id = sv.show_id
       WHERE sv.user_id IN (SELECT value FROM json_each(?)) AND sv.removed_at = '' AND s.removed_at = '' AND s.starts_on > ${today.sql} ORDER BY s.starts_on, s.id`,
    )
    .all(JSON.stringify([...new Set(vendorIds)]), ...today.params) as (ComingShow & { vendor: number })[];
  const out = new Map<number, ComingShow[]>();
  for (const r of rows) out.set(r.vendor, [...(out.get(r.vendor) ?? []), r]);
  return out;
}

/** The answer to each of these wants, by its place in the list. Wants that never turned up are left out. `viewerId`: null for a visitor. */
export function sightingsOf<W extends WantCriteria & { id?: number; show_id?: number | null }>(viewerId: number | null, wants: readonly W[], at: Clock = new Date()): Map<W, Sighting> {
  const out = new Map<W, Sighting>();
  const closed = viewerId === null ? new Set<number>() : closedTo(viewerId);
  const all = seenCards(wants, at).filter((r) => !closed.has(r.vendor_id));
  if (!all.length) return out;
  const find = caseMatcher(all);
  const found = wants.flatMap((want) => { const seen = find(want); return seen.length ? [{ want, seen }] : []; });
  const coming = comingUp(found.flatMap((f) => f.seen.map((r) => r.vendor_id)), at);
  const plans = viewerId === null ? new Map<number, string>() : showPlans(viewerId);
  const asked = new Set(viewerId === null ? [] : (getDb().prepare("SELECT want_id, vendor_id, show_id FROM sighting_asks WHERE user_id = ?").all(viewerId) as { want_id: number; vendor_id: number; show_id: number }[])
    .map((a) => `${a.want_id}:${a.vendor_id}:${a.show_id}`));
  for (const { want, seen } of found) {
    const last = seen[0];
    const shows = new Map(seen.map((r) => [r.show_id, r.starts_on]));
    // The vendor who had it last, or the latest one before who will be somewhere. A show they are going to comes before the others.
    const options = seen.flatMap((r) => {
      const next = (coming.get(r.vendor_id) ?? []).filter((s) => plans.get(s.id) !== "far" && (!want.show_id || want.show_id === s.id));
      const show = next.find((s) => plans.get(s.id) === "going") ?? next[0];
      return show ? [{ r, show, asked: asked.has(`${want.id}:${r.vendor_id}:${show.id}`) }] : [];
    });
    const best = options.find((o) => o.asked) ?? options[0];
    out.set(want, {
      shows: shows.size, since: [...shows.values()].sort()[0], copies: copiesAmong(seen),
      last: { place: last.city || last.show_name, on: last.starts_on, vendor: last.vendor, gone: isGone(last) },
      next: best ? { vendor: best.r.vendor, show: best.show.name, on: best.show.starts_on } : null,
      card: { show_card_id: last.show_card_id, slug: last.slug, name: last.name, set_name: last.set_name, card_number: last.card_number, year: last.year, variant: last.variant, grader: last.grader, grade: last.grade },
      ask: best ? { vendor: best.r.vendor, show_name: best.show.name, show_id: best.show.id, show_card_id: best.r.show_card_id, asked: best.asked } : null,
    });
  }
  return out;
}

// ---------------------------------------------------------------- asking

/**
 * The vendor's one alert per card and show. It says that somebody is looking and what for, in terms of the vendor's own card. Not who,
 * and nothing about whether the vendor still has it: that is for them to know, and the person who asks is told nothing either.
 */
function tellVendor(vendorId: number, showId: number, cardId: number): void {
  const db = getDb();
  const rows = db.prepare("SELECT seen_in FROM sighting_asks WHERE vendor_id = ? AND show_id = ? AND card_id = ? ORDER BY id").all(vendorId, showId, cardId) as { seen_in: string }[];
  const card = db.prepare("SELECT * FROM cards WHERE id = ?").get(cardId) as Card, show = getShow(showId);
  if (!show) return;
  const topic = `sighting:show:${showId}:card:${rowKey(card)}`;
  if (!rows.length) {
    db.prepare("DELETE FROM notifications WHERE user_id = ? AND instr(dedupe_key, ?) = 1 AND read_at IS NULL").run(vendorId, `${topic}#`);
    return;
  }
  tellLatest(vendorId, topic,
    `${rows.length === 1 ? "Someone is" : `${rows.length} people are`} looking for a card you showed in ${rows[0].seen_in}: ${cardTitle(card)}. If you have one like it, bring it to ${show.name}. They hear when it is in your case.`,
    `/my-shows/${show.slug}/pack`);
}

function ownWant(userId: number, wantId: number): Want {
  const w = getDb().prepare("SELECT * FROM wants WHERE id = ?").get(wantId) as Want | undefined;
  if (!w || w.user_id !== userId) throw new NotFoundError("That is no longer on your want list");
  return w;
}

/**
 * Ask whoever showed one to bring it to a show they are signed up for. Only from a sighting of something on the asker's own want list,
 * so nobody can be asked about a card they never showed. The answer is the want's ordinary alert, when one is in their case.
 */
export function askFromSighting(userId: number, wantId: number, showCardId: number, showId: number, at: Clock = new Date()): void {
  assertActive(userId);
  const want = ownWant(userId, wantId);
  const seen = caseMatcher(seenCards([want], at))(want).find((r) => r.show_card_id === showCardId);
  if (!seen) throw new NotFoundError("That case is not on ShowSwap any more");
  assertReach(userId, seen.vendor_id);
  const show = getShow(showId);
  if (!show || showPhase(show, at) !== "upcoming") throw new ValidationError("That show has opened or is over. Search it to see what is there");
  if (!(comingUp([seen.vendor_id], at).get(seen.vendor_id) ?? []).some((s) => s.id === showId)) throw new NotAllowedError(`${seen.vendor} is not signed up for that show any more`);
  if (want.show_id !== null && want.show_id !== showId) throw new ValidationError("That want is limited to another show. Edit it first");
  // Otherwise the answer would never come.
  if (want.paused) throw new ValidationError("That want is paused, so you would not hear the answer. Resume it first");
  const db = getDb();
  const { n } = db.prepare("SELECT COUNT(*) AS n FROM sighting_asks WHERE user_id = ? AND show_id = ?").get(userId, showId) as { n: number };
  if (n >= MAX_SIGHTING_ASKS) throw new ValidationError(`You already asked for ${MAX_SIGHTING_ASKS} cards at this show. Take one back first`);
  const made = db.prepare("INSERT OR IGNORE INTO sighting_asks (user_id, want_id, vendor_id, show_id, card_id, seen_in, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .run(userId, wantId, seen.vendor_id, showId, seen.card_id, seen.city || seen.show_name, nowIso()).changes;
  if (made) tellVendor(seen.vendor_id, showId, seen.card_id);
}

/** Take it back. `vendorId`: only what was asked of that vendor. No want: everything. */
export function withdrawSightingAsks(userId: number, only: { wantId?: number; vendorId?: number } = {}): void {
  const db = getDb();
  const rows = db
    .prepare("DELETE FROM sighting_asks WHERE user_id = ? AND (? = 0 OR want_id = ?) AND (? = 0 OR vendor_id = ?) RETURNING vendor_id, show_id, card_id")
    .all(userId, only.wantId ?? 0, only.wantId ?? 0, only.vendorId ?? 0, only.vendorId ?? 0) as { vendor_id: number; show_id: number; card_id: number }[];
  for (const r of rows) tellVendor(r.vendor_id, r.show_id, r.card_id);
}

/** For the vendor's packing list: their cards that somebody who saw one asked them to bring. How many people, never who. */
export function sightingAsksFor(vendorId: number, showId: number): Map<number, number> {
  const rows = getDb().prepare("SELECT card_id AS id, COUNT(DISTINCT user_id) AS n FROM sighting_asks WHERE vendor_id = ? AND show_id = ? GROUP BY card_id").all(vendorId, showId) as { id: number; n: number }[];
  return new Map(rows.map((r) => [r.id, r.n]));
}
