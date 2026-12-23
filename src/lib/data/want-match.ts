// Matching wants against cards in memory, both ways round: one vendor's new cards against everyone's wants, and one
// person's wants against every card on show. Kept apart from wants.ts so case.ts can import it without a cycle.
import { getDb } from "@/lib/db";
import { cardTitle, showPhase, type Clock } from "@/lib/format";
import type { Card, CardLocation, Intent, Show, Want } from "@/lib/types";
import { searchNeedles } from "@/lib/search/match";
import { notify, rowKey } from "./notifications";
import { chunks, placeholders, tokenize, tx } from "./util";

/** What matching needs to know about a card. `text` is its card_search row. */
export interface MatchableCard { owner_id: number; text: string; grader: string; grade: string }
export type WantCriteria = Pick<Want, "user_id" | "query" | "form" | "min_grade">;

/** "10" -> 10, "GEM MT 9.5" -> 9.5, "Authentic" -> null. */
export function gradeNumber(grade: string): number | null {
  const m = /\d+(\.\d+)?/.exec(grade);
  return m ? Number(m[0]) : null;
}

function rightKind(want: WantCriteria, card: MatchableCard): boolean {
  if (card.owner_id === want.user_id) return false;
  const graded = Boolean(card.grader.trim() || card.grade.trim());
  if (want.form !== "any" && graded !== (want.form === "graded")) return false;
  if (want.min_grade === null) return true;
  const grade = gradeNumber(card.grade);
  return graded && grade !== null && grade >= want.min_grade;
}

/**
 * Returns a function that finds the cards a want matches, in the order given. The text rule is tokenClauses' (util.ts):
 * every word must start a word of the card, and a number must be a whole word.
 * The cards' words are indexed once and each search word is looked up once, so 500 cards against thousands of wants
 * costs a few set intersections per want and not 500 text scans.
 */
export function wantMatcher<C extends MatchableCard>(cards: readonly C[]): (want: WantCriteria) => C[] {
  const byWord = new Map<string, number[]>();
  cards.forEach((c, i) => {
    for (const w of new Set(c.text.split(" "))) {
      if (!w) continue;
      const at = byWord.get(w);
      if (at) at.push(i);
      else byWord.set(w, [i]);
    }
  });
  const words = [...byWord.keys()].sort();
  const seen = new Map<string, Set<number>>();
  const lookup = (token: string): Set<number> => {
    let hit = seen.get(token);
    if (hit) return hit;
    hit = new Set();
    if (/^\d+(\.\d+)?$/.test(token)) {
      for (const i of byWord.get(token) ?? []) hit.add(i);
    } else {
      let lo = 0;
      for (let hi = words.length; lo < hi; ) {
        const mid = (lo + hi) >> 1;
        if (words[mid] < token) lo = mid + 1;
        else hi = mid;
      }
      for (; lo < words.length && words[lo].startsWith(token); lo++) for (const i of byWord.get(words[lo])!) hit.add(i);
    }
    seen.set(token, hit);
    return hit;
  };
  return (want) => {
    const sets: Set<number>[] = [];
    for (const token of tokenize(want.query)) {
      const hit = lookup(token);
      if (!hit.size) return [];
      sets.push(hit);
    }
    if (!sets.length) return [];
    sets.sort((a, b) => a.size - b.size);
    return [...sets[0]]
      .filter((i) => sets.every((s) => s.has(i)) && rightKind(want, cards[i]))
      .sort((a, b) => a - b)
      .map((i) => cards[i]);
  };
}

/** The word of each want that fewest cards can have, roughly: its longest. A card without one of these answers none of them. */
export function tellingWords(wants: readonly Pick<WantCriteria, "query">[]): string[] {
  return [...new Set(wants.flatMap((w) => [...(searchNeedles(w.query) ?? [])].sort((a, b) => b.length - a.length).slice(0, 1)))];
}
/** With more words than this, reading every card costs less than asking the database for each of them. */
const MOST_WORDS = 50;
/**
 * SQL, for cards `c`: only those with one of these words. `at`: a SELECT of the card ids that come into question. A card is at many
 * shows and its text is long, so it is looked at once and not once for every case it is in.
 */
export function withWords(words: readonly string[], at: { sql: string; params: readonly (string | number)[] }): { sql: string; params: (string | number)[] } {
  if (!words.length) return { sql: "0", params: [] };
  if (words.length > MOST_WORDS) return { sql: "1", params: [] };
  return {
    // The plus keeps SQLite from looking up every pair of case and card instead.
    sql: `+c.id IN (SELECT x.card_id FROM card_search x WHERE x.card_id IN (${at.sql}) AND EXISTS (SELECT 1 FROM json_each(?) w WHERE instr(x.text, w.value) > 0))`,
    params: [...at.params, JSON.stringify(words)],
  };
}

/** Everyone else's active wants that count at this show. */
export function activeWantsFor(vendorId: number, showId: number): Want[] {
  return getDb()
    .prepare("SELECT * FROM wants WHERE paused = 0 AND user_id <> ? AND (show_id IS NULL OR show_id = ?) ORDER BY id")
    .all(vendorId, showId) as Want[];
}

/** One batch of cards gives a want this many alerts of its own; the rest are counted in one more. */
export const ALERTS_PER_BATCH = 5;

/** "is at Big Show with Vintage Vault, booth A1. On the floor." */
function whereText(location: CardLocation, showName: string, live: boolean, place: string): string {
  if (location === "off_site") return `is listed for ${showName} by ${place}. The card itself stays home: ask the vendor to arrange a look.`;
  return `${live ? "is" : "will be"} at ${showName} with ${place}. ${location === "on_floor" ? "On the floor." : "Behind the case, ask to see it."}`;
}

interface NewCard extends Card, MatchableCard { show_card_id: number; location: CardLocation; intent: Intent }
interface Booth { id: number; booth: string; user_id: number; vendor: string }

/**
 * Tell people that cards they want have just gone into a case. Call it with the card ids that are new in it.
 * Nothing is sent for a show that has ended. A person hears about a card at a show once per want, even if the vendor
 * takes it out and puts it back. Never throws: adding cards must work whatever happens here.
 * `arrived`: the cards were listed as not at the show and are at the booth now. That is news of its own, once per want.
 * `only`: tell nobody but these people (the demo data uses it).
 */
export function alertWants(showVendorId: number, cardIds: readonly number[], at: Clock = new Date(), arrived = false, only?: ReadonlySet<number>): number {
  if (!cardIds.length) return 0;
  try {
    const db = getDb();
    const reg = db
      .prepare("SELECT sv.id, sv.booth, sv.user_id, sv.show_id, u.name AS vendor FROM show_vendors sv JOIN users u ON u.id = sv.user_id WHERE sv.id = ? AND sv.removed_at = ''")
      .get(showVendorId) as (Booth & { show_id: number }) | undefined;
    const show = reg && (db.prepare("SELECT * FROM shows WHERE id = ?").get(reg.show_id) as Show);
    if (!reg || !show || showPhase(show, at) === "past") return 0;
    const wants = activeWantsFor(reg.user_id, show.id).filter((w) => !only || only.has(w.user_id));
    if (!wants.length) return 0;

    const cards: NewCard[] = [];
    for (const part of chunks(cardIds)) {
      cards.push(
        ...(db
          .prepare(
            `SELECT c.*, t.text AS text, sc.id AS show_card_id, sc.location AS location
             FROM show_cards sc JOIN cards c ON c.id = sc.card_id JOIN card_search t ON t.card_id = c.id
             WHERE sc.show_vendor_id = ? AND sc.status IN ('available','reserved') AND sc.card_id IN (${placeholders(part.length)})`,
          )
          .all(reg.id, ...part) as NewCard[]),
      );
    }
    // Someone who asked for this very card to be brought gets that answer (settleBring), so not this as well.
    const asked = new Set<string>();
    if (arrived) {
      for (const part of chunks(cards.map((c) => c.show_card_id))) {
        const rows = db
          .prepare(`SELECT user_id, show_card_id FROM bring_requests WHERE status IN ('waiting','coming','staying') AND show_card_id IN (${placeholders(part.length)})`)
          .all(...part) as { user_id: number; show_card_id: number }[];
        for (const r of rows) asked.add(`${r.user_id}:${r.show_card_id}`);
      }
    }
    const matches = wantMatcher(cards);
    const live = showPhase(show, at) === "live";
    const place = [reg.vendor, reg.booth && `booth ${reg.booth}`].filter(Boolean).join(", ");
    return tx(() => {
      let sent = 0;
      for (const want of wants) {
        const found = matches(want).filter((c) => !asked.has(`${want.user_id}:${c.show_card_id}`));
        if (!found.length) continue;
        const key = `want:${rowKey(want)}:show:${show.id}`;
        // One left over would be summed up as "1 more", so it gets its own alert.
        const own = found.length <= ALERTS_PER_BATCH + 1 ? found : found.slice(0, ALERTS_PER_BATCH);
        // Newest is listed first, so the summary goes in first and shows under the cards it adds to.
        if (own.length < found.length) {
          const more = found.length - own.length;
          sent += Number(notify(want.user_id, {
            kind: "want",
            text: `${more} more cards that match “${want.query}” are in the case of ${place}, for ${show.name}.`,
            href: `/wants#want-${want.id}`,
            dedupeKey: `${key}:${arrived ? "more-here" : "more"}:${rowKey(found[own.length])}`,
          }));
        }
        for (const c of [...own].reverse()) {
          sent += Number(notify(want.user_id, {
            kind: "want",
            text:
              `${cardTitle(c)} ${whereText(c.location, show.name, live, place)}` +
              `${c.intent === "pc" ? " Personal collection, not for sale." : ""} You want “${want.query}”.`,
            href: `/shows/${show.slug}/cards/${c.show_card_id}`,
            dedupeKey: `${key}:${arrived ? "here" : "card"}:${rowKey(c)}`,
          }));
        }
      }
      return sent;
    });
  } catch (err) {
    console.error("want alerts failed", err);
    return 0;
  }
}
