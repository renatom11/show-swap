// The PC trail: the personal collection cards that are in the room at a show, as exhibits in the order you would walk
// them, each with a few words from its owner. Nothing about the trail is stored but those words: a card joins it when its
// owner brings it, and leaves when they take it home. The stamps people collect on it are in ./stamps.
import { getDb } from "@/lib/db";
import { boothIndex, isNoBooth, matchBooths } from "@/lib/floormap";
import { planRoute } from "@/lib/route";
import type { Clock } from "@/lib/format";
import type { CaseEntry } from "@/lib/types";
import { getMyCard } from "./cards";
import { CASE_SELECT } from "./case";
import { asShown } from "./lent-settle";
import { ValidationError } from "./errors";
import { getShowMap } from "./maps";
import { seenCounts, stampedCardIds, type SeenCount } from "./stamps";
import { chunks, cleanIds, nowIso, placeholders, tx } from "./util";
import { MAX_WALK_CARDS, MAX_WALK_STOPS, addToWalk, walkOverview } from "./walk";
import { assertActive } from "./standing";
import { isThere, listedAt, listedIn } from "./sheets";

/** A placard, not an essay. */
export const MAX_STORY = 240;

export interface Exhibit extends CaseEntry {
  /** Its place on the trail, from 1. */
  number: number;
  /** What the owner says about it. "" when they have not. */
  story: string;
  /** How many people have stood in front of it. Show it through seenLine, which keeps small numbers to itself. */
  seen: SeenCount;
}

/** Personal collection, still the owner's, and in the room. Aliases as in CASE_SELECT. */
/** Not a card shown for a collector: the vendor has no stamp and no story for it. */
const ON_TRAIL = "c.intent = 'pc' AND sc.lent = 0 AND sc.status IN ('available','reserved') AND sc.location <> 'off_site'";

/** Vendors in the order a visitor coming in at the entrance passes them; by booth number without a map. The same for everyone. */
function hangingOrder(showId: number, vendors: readonly { id: number; booth: string }[]): number[] {
  const sorted = [...vendors].sort(
    (a, b) => Number(isNoBooth(a.booth)) - Number(isNoBooth(b.booth)) || a.booth.localeCompare(b.booth, "en", { numeric: true, sensitivity: "base" }) || a.id - b.id,
  );
  const map = getShowMap(showId);
  if (!map || sorted.length > MAX_WALK_STOPS) return sorted.map((v) => v.id);
  const index = boothIndex(map.booths.map((b) => b.label));
  const plan = planRoute({ map, stops: sorted.map((v) => ({ id: v.id, booths: matchBooths(v.booth, index) })) });
  return [...plan.legs.map((l) => l.id), ...plan.unreachable];
}

/** Every exhibit at a show, in trail order (public). At one booth the oldest card comes first. */
export function getTrail(showId: number): Exhibit[] {
  const entries = (getDb().prepare(`${CASE_SELECT} WHERE sv.show_id = ? AND sv.removed_at = '' AND ${ON_TRAIL} ORDER BY sc.id`).all(showId) as CaseEntry[]).map(asShown);
  if (!entries.length) return [];
  const vendors = [...new Map(entries.map((e) => [e.show_vendor_id, { id: e.show_vendor_id, booth: e.booth }])).values()];
  const place = new Map(hangingOrder(showId, vendors).map((id, i) => [id, i]));
  entries.sort(
    (a, b) =>
      place.get(a.show_vendor_id)! - place.get(b.show_vendor_id)! || (a.year ?? 9999) - (b.year ?? 9999) ||
      a.name.localeCompare(b.name, "en", { sensitivity: "base" }) || a.show_card_id - b.show_card_id,
  );
  const ids = entries.map((e) => e.id);
  const stories = getStories(ids);
  const seen = seenCounts(ids, showId);
  return entries.map((e, i) => ({ ...e, number: i + 1, story: e.lent ? "" : stories.get(e.id) ?? "", seen: seen.get(e.id) ?? { total: 0, here: 0 } }));
}

/** For the one line on the show page. */
export function countTrail(showId: number): number {
  return listedAt(showId).reduce((n, l) => n + Number(onTrail(l)), 0);
}

export function onTrail(e: Pick<CaseEntry, "intent" | "status" | "location" | "lent">): boolean {
  return e.intent === "pc" && (e.status === "available" || e.status === "reserved") && e.location !== "off_site";
}

/** Personal collection cards vendors have listed but left at home: worth a "Bring it" (public). */
export function trailAtHome(showId: number): CaseEntry[] {
  return (getDb()
    .prepare(
      `${CASE_SELECT} WHERE sv.show_id = ? AND sv.removed_at = '' AND c.intent = 'pc' AND sc.status IN ('available','reserved') AND sc.location = 'off_site'
       ORDER BY c.name COLLATE NOCASE, sc.id LIMIT 60`,
    )
    .all(showId) as CaseEntry[]).map(asShown);
}

// ---------------------------------------------------------------- the owner's words

/** Card id -> story, for the cards that have one (public, but not of a card shown for a collector: it says whose it is). */
export function getStories(cardIds: readonly number[]): Map<number, string> {
  const out = new Map<number, string>();
  for (const ids of chunks(cleanIds(cardIds))) {
    const rows = getDb().prepare(`SELECT card_id, story FROM card_stories WHERE story <> '' AND card_id IN (${placeholders(ids.length)})`).all(...ids) as {
      card_id: number; story: string;
    }[];
    for (const r of rows) out.set(r.card_id, r.story);
  }
  return out;
}

/** Owner only, and only for a personal collection card. "" takes the story down. Returns what was stored. */
export function setStory(userId: number, cardId: number, story: string): string {
  assertActive(userId);
  const card = getMyCard(userId, cardId);
  // One run of text: a placard has no paragraphs.
  const text = String(story ?? "").replace(/[\s\u0000-\u001f\u007f]+/g, " ").trim();
  if (text && card.intent !== "pc") throw new ValidationError("Only a personal collection card has a placard");
  if (text.length > MAX_STORY) throw new ValidationError(`Keep it under ${MAX_STORY} characters. It has to fit on a placard.`);
  getDb()
    .prepare("INSERT INTO card_stories (card_id, story, updated_at) VALUES (?, ?, ?) ON CONFLICT (card_id) DO UPDATE SET story = excluded.story, updated_at = excluded.updated_at")
    .run(cardId, text, nowIso());
  return text;
}

export interface StoryPrompt { card_id: number; name: string; people: number }
/**
 * The one card worth asking its owner about: somebody has just been to see it here, so they have just told its story out
 * loud, and it has none written down. Null when there is nothing to ask. A card is never asked about again after a no.
 */
export function storyPrompt(userId: number, showId: number): StoryPrompt | null {
  return (
    (getDb()
      .prepare(
        `SELECT c.id AS card_id, c.name AS name, COUNT(*) AS people FROM stamps st JOIN cards c ON c.id = st.card_id
         WHERE c.owner_id = ? AND st.show_id = ? AND c.intent = 'pc' AND NOT EXISTS (SELECT 1 FROM card_stories cs WHERE cs.card_id = c.id)
         GROUP BY c.id ORDER BY MAX(st.seen_at) DESC, c.id LIMIT 1`,
      )
      .get(userId, showId) as StoryPrompt | undefined) ?? null
  );
}

/** "Not this one": do not ask for this card's story again. One already written stays. */
export function declineStory(userId: number, cardId: number): void {
  getMyCard(userId, cardId);
  getDb().prepare("INSERT OR IGNORE INTO card_stories (card_id, story, updated_at) VALUES (?, '', ?)").run(cardId, nowIso());
}

export interface TrailPiece extends CaseEntry { story: string; seen: SeenCount }
/** The vendor's own personal collection cards in their case for a show: those in the room first, most visited first. */
export function myTrailPieces(userId: number, showId: number): TrailPiece[] {
  const reg = getDb().prepare("SELECT id FROM show_vendors WHERE show_id = ? AND user_id = ?").get(showId, userId) as { id: number } | undefined;
  const own = reg ? listedIn(reg.id, userId).filter((l) => l.intent === "pc" && !l.lent && isThere(l)) : [];
  const entries = own.length === 0 ? [] : getDb()
    .prepare(`${CASE_SELECT} WHERE sc.id IN (SELECT value FROM json_each(?)) ORDER BY sc.location = 'off_site', c.name COLLATE NOCASE, sc.id`)
    .all(JSON.stringify(own.map((l) => l.id))) as CaseEntry[];
  const ids = entries.map((e) => e.id);
  const stories = getStories(ids);
  const seen = seenCounts(ids, showId);
  const pieces = entries.map((e) => ({ ...e, story: stories.get(e.id) ?? "", seen: seen.get(e.id) ?? { total: 0, here: 0 } }));
  // Sorting is stable, so cards nobody has been to see yet stay in name order.
  return pieces.sort((a, b) => Number(a.location === "off_site") - Number(b.location === "off_site") || b.seen.here - a.seen.here);
}

// ---------------------------------------------------------------- walking it

/** "Walk the trail": every exhibit this person has not stamped yet goes on their walk. Returns how many are on it now. */
export function walkTrail(userId: number, showId: number, at: Clock = new Date()): number {
  const stamped = new Set(stampedCardIds(userId, showId));
  const todo = getTrail(showId).filter((e) => e.vendor_id !== userId && !stamped.has(e.id));
  if (!todo.length) throw new ValidationError("There is nothing left to go and see");
  return tx(() => {
    const on = walkOverview(userId, showId, at).cards;
    // A walk has room for so many cards. What does not fit is added next time, once these are stamped.
    let room = MAX_WALK_CARDS - Object.values(on).filter((w) => w === "saved").length;
    let n = 0;
    for (const e of todo) {
      if (on[e.show_card_id] !== "saved" && room-- <= 0) break;
      addToWalk(userId, e.show_card_id, at);
      n++;
    }
    if (!n) throw new ValidationError(`A walk holds ${MAX_WALK_CARDS} added cards. Take some off to make room.`);
    return n;
  });
}
