// The night-before post: a picture of the case that the vendor's phone draws, a text to paste with it, and a link that stays right after
// the picture no longer is. What goes into it is chosen in src/lib/post/choose.ts from the facts gathered here; drawn in src/lib/post-art.
//
// Two rules:
// - Only what anybody can read in the open case is in the picture, the text or the link. What people look for only helps to choose, and
//   counts from three people on (./demand). The vendor reads how many, never who.
// - A card that somebody holds, that belongs to a lot, stays home or is being looked for as missing is not in it.
import { randomBytes } from "node:crypto";
import { getDb } from "@/lib/db";
import { cardTitle, showPhase, type Clock } from "@/lib/format";
import { isNoBooth, boothIndex, matchBooths, type FloorMap } from "@/lib/floormap";
import type { PlanMap } from "@/lib/post-art/sheet";
import { aboutCase, choose, isBehind, type CaseAbout, type PostCard } from "@/lib/post/choose";
import { nearest, type LikeCard } from "@/lib/post/nearest";
import { boothOnly } from "@/lib/post/words";
import type { CardLocation, Intent, Show } from "@/lib/types";
import { DEMAND_COLUMNS, DEMAND_JOINS, pullOf, sameCardKey, unmetDemand, type DemandCard } from "./demand";
import { NotAllowedError, ValidationError } from "./errors";
import { IN_LOT } from "./lot-guard";
import { getShowMap } from "./maps";
import { marketValues, sortByValue, type MarketValues } from "./market";
import { noticesForCards } from "./missing";
import { assertActive } from "./standing";
import { getRegistration } from "./vendors";
import { cleanIds, normalizeText, nowIso } from "./util";
import { isThere, listedAt } from "./sheets";

/** Fewer other cases than this, and "no other case has one" says nothing. */
const ENOUGH_CASES = 3;
/** Links kept per case that went out, and that did not (yet): one is made for every change of the picture. The oldest go first. */
export const MAX_POST_LINKS = 60;
const TRIED = 20;
/** Cards sent to the phone: the chosen ones, what they can be swapped for, and what lies behind them. */
const POOL = 90;

type Row = DemandCard & LikeCard & { id: number; intent: Intent; location: CardLocation; asked: number };

/** Every card of this case that may be in a picture. Open to anybody, so it may only be shown as public pages do. */
function showable(showVendorId: number): Row[] {
  return getDb()
    .prepare(
      `SELECT ${DEMAND_COLUMNS}, sc.id AS id, c.year AS year, c.category AS category, c.intent AS intent, sc.location AS location,
         EXISTS (SELECT 1 FROM reservations r WHERE r.show_card_id = sc.id AND r.status = 'pending') AS asked
       FROM show_cards sc JOIN show_vendors sv ON sv.id = sc.show_vendor_id JOIN cards c ON c.id = sc.card_id ${DEMAND_JOINS}
       WHERE sc.show_vendor_id = ? AND sv.removed_at = '' AND sc.status = 'available' AND sc.lent = 0 AND sc.location <> 'off_site' AND NOT ${IN_LOT}
         AND NOT EXISTS (SELECT 1 FROM reservations r WHERE r.show_card_id = sc.id AND r.status = 'confirmed')
         AND NOT EXISTS (SELECT 1 FROM missing_slabs m WHERE m.card_id = c.id AND m.status IN ('open','paused'))
       ORDER BY sc.id`,
    )
    .all(showVendorId) as Row[];
}

/** `demand`: what people look for may weigh in. Not for pictures that strangers ask for. */
function weighed(vendorId: number, showId: number, showVendorId: number, demand: boolean): PostCard[] {
  let rows = showable(showVendorId);
  const missing = noticesForCards(vendorId, rows.map((r) => r.card_id));
  if (missing.size) rows = rows.filter((r) => !missing.has(r.card_id));
  return rows.length ? weigh(vendorId, showId, showVendorId, rows, marketValues(rows.map((r) => r.card_id)), demand).map((w) => w.card) : [];
}
type Weighable = Omit<PostCard, "behind" | "toSee" | "standing" | "wanted" | "alone" | "aloneByName" | "asked"> & DemandCard & { intent: Intent; location: CardLocation; asked: number | boolean };
/** What each of these cards has going for it at this show. `fills`: at least three people need it for a set they build. For ./case-plan too. */
export function weigh(vendorId: number, showId: number, showVendorId: number, rows: readonly Weighable[], values: MarketValues, demand: boolean): { card: PostCard; fills: boolean }[] {
  const others = listedAt(showId).filter((l) => l.show_vendor_id !== showVendorId && isThere(l));
  const enough = new Set(others.map((o) => o.show_vendor_id)).size >= ENOUGH_CASES;
  const there = new Set(others.map(sameCardKey)), names = new Set(others.map((o) => normalizeText(o.name)));
  const own = new Map<string, number>();
  for (const r of rows) { const n = normalizeText(r.name); own.set(n, (own.get(n) ?? 0) + 1); }
  const valued = sortByValue(rows.filter((r) => values[r.card_id]), (r) => r.card_id, values, "low");
  const place = new Map(valued.map((r, i) => [r.id, valued.length > 1 ? i / (valued.length - 1) : 0.6]));
  const wishes = demand ? unmetDemand(vendorId, showId, rows, true) : new Map();
  return rows.map((r) => {
    const pull = pullOf(wishes.get(r) ?? []);
    return {
      fills: pull?.ways.includes("set") ?? false,
      card: {
        id: r.id, name: r.name, set_name: r.set_name, card_number: r.card_number, year: r.year, variant: r.variant, grader: r.grader, grade: r.grade, category: r.category,
        behind: isBehind(r.location), toSee: r.intent === "pc", standing: place.get(r.id) ?? 0.35, wanted: pull?.people ?? 0,
        alone: enough && !there.has(sameCardKey(r)), aloneByName: enough && !names.has(normalizeText(r.name)) && own.get(normalizeText(r.name)) === 1, asked: demand && Boolean(r.asked),
      },
    };
  });
}

/** Only where things are, and which of the squares are this booth's. */
export function planOf(map: FloorMap | null, booth: string): PlanMap | null {
  if (!map) return null;
  const mine = new Set(isNoBooth(booth) ? [] : matchBooths(booth, boothIndex(map.booths.map((b) => b.label))));
  return mine.size
    ? { cols: map.cols, rows: map.rows, booths: map.booths.map((b) => [b.x, b.y] as const), mine: map.booths.filter((b) => mine.has(b.label)).map((b) => [b.x, b.y] as const), marks: map.landmarks }
    : null;
}
export const boothText = (booth: string) => (isNoBooth(booth) ? "" : boothOnly(booth));

export interface PostDesk {
  show_vendor_id: number;
  vendor: string;
  booth: string;
  /** Null without a map, or when the booth is not on it. */
  map: PlanMap | null;
  /** The chosen cards, the first one drawn large. Ids in `cards`. */
  picks: number[];
  /** What can be in the picture. Of a large case only the most fitting. */
  cards: PostCard[];
  about: CaseAbout;
  /** The case was taken off the public pages: a link to it opens nothing. */
  closed: boolean;
}

/** For the vendor: everything the phone needs to draw the picture and write the text. */
export function postDesk(userId: number, showId: number): PostDesk {
  const reg = getRegistration(userId, showId);
  if (!reg) throw new NotAllowedError("Register for this show first");
  const { name } = getDb().prepare("SELECT name FROM users WHERE id = ?").get(userId) as { name: string };
  const all = weighed(userId, showId, reg.id, true);
  const picks = choose(all);
  let cards = all;
  if (all.length > POOL) {
    // Swaps go through these in order; the rest lies behind the chosen ones, evenly from the whole case.
    const next = choose(all, 40, picks), rest = all.filter((c) => !next.includes(c)), step = rest.length / (POOL - next.length);
    cards = [...next, ...Array.from({ length: Math.min(rest.length, POOL - next.length) }, (_, i) => rest[Math.floor(i * step)])];
  }
  return { show_vendor_id: reg.id, vendor: name, booth: boothText(reg.booth), map: planOf(getShowMap(showId), reg.booth), picks: picks.map((c) => c.id), cards, about: aboutCase(all), closed: Boolean(reg.removed_at) };
}

/** For a link's picture: the cards of the newest post that are still there, and the most fitting ones for the others. Public. */
export function casePicks(vendorId: number, showId: number, showVendorId: number): PostCard[] {
  const all = weighed(vendorId, showId, showVendorId, false);
  const last = getDb().prepare("SELECT picked FROM post_pictures WHERE show_vendor_id = ? AND shared = 1 ORDER BY id DESC LIMIT 1").get(showVendorId) as { picked: string } | undefined;
  const ids = last?.picked.split(".").map(Number) ?? [];
  const kept = ids.flatMap((id) => all.find((c) => c.id === id) ?? []);
  return choose(all, Math.min(5, all.length), kept.slice(0, 5));
}

// ---- The link ----

const LETTERS = "abcdefghjkmnpqrstuvwxyz23456789";
const newCode = () => Array.from(randomBytes(8), (b) => LETTERS[b % LETTERS.length]).join("");

/** Remember which cards are in the picture and give it an address. The same cards in the same order keep theirs. `shared`: it goes out now. */
export function keepPost(userId: number, showId: number, showCardIds: readonly number[], shared = false): string {
  assertActive(userId);
  const reg = getRegistration(userId, showId);
  if (!reg) throw new NotAllowedError("Register for this show first");
  if (reg.removed_at) throw new ValidationError("Your case is not on this show’s pages, so a link to it would open nothing");
  const ids = cleanIds(showCardIds);
  if (!ids.length || ids.length > 12) throw new ValidationError("Pick the cards for the picture first");
  const open = new Map(showable(reg.id).map((r) => [r.id, r]));
  if (ids.some((id) => !open.has(id))) throw new ValidationError("One of these cards was sold, held or moved just now. Open this page again for a fresh picture");
  const db = getDb(), picked = ids.join(".");
  const had = db.prepare("SELECT id, code FROM post_pictures WHERE show_vendor_id = ? AND picked = ?").get(reg.id, picked) as { id: number; code: string } | undefined;
  if (had) {
    if (shared) db.prepare("UPDATE post_pictures SET shared = 1 WHERE id = ?").run(had.id);
    return had.code;
  }
  const code = newCode();
  const cards: PictureCard[] = ids.map((id) => { const c = open.get(id)!; return { id, card: c.card_id, name: c.name, set_name: c.set_name, card_number: c.card_number, year: c.year, variant: c.variant, grader: c.grader, grade: c.grade, category: c.category }; });
  db.prepare("INSERT INTO post_pictures (code, show_vendor_id, picked, cards, shared, created_at) VALUES (?, ?, ?, ?, ?, ?)").run(code, reg.id, picked, JSON.stringify(cards), shared ? 1 : 0, nowIso());
  const tidy = db.prepare("DELETE FROM post_pictures WHERE show_vendor_id = @at AND shared = @shared AND id NOT IN (SELECT id FROM post_pictures WHERE show_vendor_id = @at AND shared = @shared ORDER BY id DESC LIMIT @keep)");
  tidy.run({ at: reg.id, shared: 0, keep: TRIED });
  tidy.run({ at: reg.id, shared: 1, keep: MAX_POST_LINKS });
  return code;
}
/** Where the link leads. Null when there is no such picture, or its case is closed. Public. */
export function openPost(code: string): { slug: string; show_vendor_id: number } | null {
  if (!/^[a-z2-9]{8}$/.test(code)) return null;
  return (getDb()
    .prepare("SELECT s.slug AS slug, sv.id AS show_vendor_id FROM post_pictures p JOIN show_vendors sv ON sv.id = p.show_vendor_id JOIN shows s ON s.id = sv.show_id WHERE p.code = ? AND sv.removed_at = '' AND s.removed_at = ''")
    .get(code) as { slug: string; show_vendor_id: number } | undefined) ?? null;
}

/** `card`: cards.id, which stays when the card is taken out and put back. Pictures from before that was written down have none. */
type PictureCard = LikeCard & { id: number; card?: number };
const printed = (c: LikeCard) => JSON.stringify([c.name, c.set_name, c.card_number, c.year, c.variant, c.grader, c.grade].map((v) => normalizeText(String(v ?? ""))));
export interface LeftPicture {
  title: string;
  /** gone: sold, traded or taken out. home: it stays at home after all. held: somebody has it on hold. */
  how: "gone" | "home" | "held";
  /** The closest thing the vendor still has at the show, and in what way. */
  nearest: { show_card_id: number; how: string } | null;
}
export interface PostNews {
  /** Cards in the picture. */
  size: number;
  /** Those that are still there, in the order of the picture. Ids of the case. */
  there: number[];
  left: LeftPicture[];
  /** This vendor's next show with an open case, once this one is over. */
  next: { slug: string; name: string; starts_on: string; ends_on: string; show_vendor_id: number; booth: string } | null;
}

/** For whoever opens the link: what of the picture is not there any more. Public, and says only what the case itself says. */
export function postNews(code: string, showVendorId: number, at: Clock = new Date()): PostNews | null {
  const db = getDb();
  const row = db
    .prepare("SELECT p.cards AS cards, sv.user_id AS user_id, sv.show_id AS show_id FROM post_pictures p JOIN show_vendors sv ON sv.id = p.show_vendor_id WHERE p.code = ? AND sv.id = ? AND sv.removed_at = ''")
    .get(code, showVendorId) as { cards: string; user_id: number; show_id: number } | undefined;
  if (!row) return null;
  const cards = JSON.parse(row.cards) as PictureCard[];
  const entry = (by: "id" | "card_id") => db.prepare(`SELECT id, status, location FROM show_cards WHERE show_vendor_id = ? AND ${by} = ?`);
  const byCard = entry("card_id"), byId = entry("id");
  const nowOf = (c: PictureCard) => (c.card ? byCard.get(showVendorId, c.card) : byId.get(showVendorId, c.id)) as { id: number; status: string; location: CardLocation } | undefined;
  const left: LeftPicture[] = [], there: number[] = [];
  const show = db.prepare("SELECT * FROM shows WHERE id = ?").get(row.show_id) as Show;
  const past = showPhase(show, at) === "past";
  let open: Row[] | null = null;
  const offered = new Set<number>(), nows = cards.map(nowOf), shown = new Set(nows.map((n) => n?.id));
  for (const [i, c] of cards.entries()) {
    let is = nows[i];
    if (!is && !past) {
      // Out and back as a new entry, or typed again: a card that reads the same is the one in the picture.
      const back = (open ??= showable(showVendorId)).find((r) => !shown.has(r.id) && printed(r) === printed(c));
      if (back) { shown.add(back.id); is = { id: back.id, status: "available", location: back.location }; }
    }
    const how = !is || is.status === "sold" || is.status === "traded" ? "gone" : is.location === "off_site" ? "home" : is.status === "reserved" ? "held" : null;
    if (!how) { there.push(is!.id); continue; }
    const near = past ? null : nearest(c, (open ??= showable(showVendorId)).filter((r) => r.intent !== "pc" && !offered.has(r.id)));
    if (near) offered.add(near.card.id);
    left.push({ title: cardTitle(c), how, nearest: near && { show_card_id: near.card.id, how: near.how } });
  }
  const next = past
    ? (db
        .prepare(
          `SELECT s.slug AS slug, s.name AS name, s.starts_on AS starts_on, s.ends_on AS ends_on, s.timezone AS timezone, sv.id AS show_vendor_id, sv.booth AS booth
           FROM show_vendors sv JOIN shows s ON s.id = sv.show_id WHERE sv.user_id = ? AND sv.removed_at = '' AND s.removed_at = '' AND s.ends_on > ?
             AND EXISTS (SELECT 1 FROM show_cards sc WHERE sc.show_vendor_id = sv.id) ORDER BY s.starts_on, s.id`,
        )
        .all(row.user_id, show.ends_on) as (NonNullable<PostNews["next"]> & Pick<Show, "timezone">)[]).find((s) => showPhase(s, at) !== "past") ?? null
    : null;
  return { size: cards.length, there, left, next: next && { slug: next.slug, name: next.name, starts_on: next.starts_on, ends_on: next.ends_on, show_vendor_id: next.show_vendor_id, booth: next.booth } };
}
