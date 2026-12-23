// The cards of a show as the warm-up reads them (./taste). Working out what 15,000 cards have in common takes most of a second, and
// anybody can ask for it, signed in or not. So it is kept in memory for the shows asked about last. What may never be out of date
// is read every time: which cards are there. A sold card is gone from the next answer and a new one is in it.
// Only the statistics ("so many Charizards here") may lag, by one card in fifty, and prices by a few minutes.
import { getDb } from "@/lib/db";
import { dealDeck, indexCards, isProduct, sameDesign, type CardIndex, type TasteCard } from "@/lib/taste";
import type { CardLocation, Intent, ShowCardStatus } from "@/lib/types";
import { marketValues } from "./market";
import { chunks, placeholders } from "./util";
import { wantMatcher, type MatchableCard, type WantCriteria } from "./want-match";

export interface RoomCard extends TasteCard, MatchableCard {
  card_id: number; image_url: string; condition: string; intent: Intent; show_vendor_id: number;
  /** Whose case it is in. */
  vendor_id: number;
  /** As of the last look. */
  location: CardLocation; status: ShowCardStatus;
  updated_at: string;
}
export const FIELDS = "c.name AS name, c.category AS category, c.set_name AS set_name, c.card_number AS card_number, c.year AS year, c.variant AS variant, c.grader AS grader, c.grade AS grade";
const SELECT = `SELECT sc.id AS id, c.id AS card_id, ${FIELDS}, c.image_url AS image_url, c.condition AS condition, c.intent AS intent, c.owner_id AS owner_id, c.updated_at AS updated_at,
  t.text AS text, sc.location AS location, sc.status AS status, sc.show_vendor_id AS show_vendor_id, sv.user_id AS vendor_id
  FROM show_vendors sv JOIN show_cards sc ON sc.show_vendor_id = sv.id JOIN cards c ON c.id = sc.card_id JOIN card_search t ON t.card_id = c.id`;

/** Shows and cards kept at once: some 30 MB at the most. A bigger show than that is worked out each time. */
const MAX_ROOMS = 4;
const MAX_CARDS = 30_000;
/** So many prices are read again at most every so often, in turn: all of them at once would be a long wait for whoever comes then. */
const PRICES_AT_ONCE = 1000;
const PRICES_MS = 5_000;
const IDLE_MS = 10 * 60_000;
/** The statistics are made again when one card in so many has changed. */
const STALE_PART = 50;

const canSee = (c: RoomCard) => (c.status === "available" || c.status === "reserved") && c.location !== "off_site";
type Live = Pick<RoomCard, "id" | "card_id" | "updated_at" | "location" | "status">;

export class Room {
  /** Every card in a case, sold ones and those left at home too, by show card id. */
  readonly all = new Map<number, RoomCard>();
  /** Those somebody can still go and look at, oldest entry first. */
  here: RoomCard[] = [];
  usedAt = 0;
  private pricedAt = 0;
  /** The last card whose price was read again. */
  private pricedTo = 0;
  private statistics: { index: CardIndex; find: (want: WantCriteria) => RoomCard[]; of: Set<RoomCard> } | null = null;
  /** Cards that came, went or changed since the statistics were made. */
  private changed = 0;
  private dealt: { deck: RoomCard[]; different: number } | null = null;
  private late: ((want: WantCriteria) => RoomCard[]) | null = null;

  constructor(private readonly showId: number) {}

  /** Make it agree with the cases as they are now. */
  look(now: number): void {
    const db = getDb();
    const priced = now - this.pricedAt >= PRICES_MS || now < this.pricedAt;
    let moved = 0;
    if (!this.all.size) {
      const rows = db.prepare(`${SELECT} WHERE sv.show_id = ? AND sv.removed_at = '' ORDER BY sc.id`).all(this.showId) as Omit<RoomCard, "cents">[];
      const values = marketValues(rows.map((r) => r.card_id));
      for (const r of rows) this.all.set(r.id, { ...r, cents: values[r.card_id]?.cents ?? null });
      moved = rows.length;
      this.pricedAt = now;
    } else {
      const live = db
        .prepare("SELECT sc.id AS id, sc.card_id AS card_id, c.updated_at AS updated_at, sc.location AS location, sc.status AS status FROM show_vendors sv JOIN show_cards sc ON sc.show_vendor_id = sv.id JOIN cards c ON c.id = sc.card_id WHERE sv.show_id = ? AND sv.removed_at = ''")
        .all(this.showId) as Live[];
      const fresh: number[] = [];
      const seen = new Set<number>();
      for (const r of live) {
        seen.add(r.id);
        const c = this.all.get(r.id);
        // The number of a deleted entry or card can be given out again.
        if (!c || c.card_id !== r.card_id || c.updated_at !== r.updated_at) { fresh.push(r.id); continue; }
        if (c.status === r.status && c.location === r.location) continue;
        const before = canSee(c);
        c.status = r.status;
        c.location = r.location;
        if (canSee(c) !== before) moved++;
      }
      if (seen.size < this.all.size) for (const id of [...this.all.keys()]) if (!seen.has(id)) { this.all.delete(id); moved++; }
      if (fresh.length) {
        const rows = chunks(fresh).flatMap((ids) => db.prepare(`${SELECT} WHERE sc.id IN (${placeholders(ids.length)})`).all(...ids) as Omit<RoomCard, "cents">[]);
        const values = marketValues(rows.map((r) => r.card_id));
        for (const r of rows) this.all.set(r.id, { ...r, cents: values[r.card_id]?.cents ?? null });
        moved += fresh.length;
      }
      if (priced) {
        const turn: RoomCard[] = [];
        for (const c of this.all.values()) if (c.id > this.pricedTo && turn.push(c) >= PRICES_AT_ONCE) break;
        if (turn.length < PRICES_AT_ONCE) this.pricedTo = 0; else this.pricedTo = turn[turn.length - 1].id;
        const values = marketValues(turn.map((c) => c.card_id));
        for (const c of turn) {
          const cents = values[c.card_id]?.cents ?? null;
          // A new object: what was worked out about the old one went by its price.
          if (cents !== c.cents) { this.all.set(c.id, { ...c, cents }); moved++; }
        }
        this.pricedAt = now;
      }
    }
    if (!moved) return;
    this.here = [...this.all.values()].filter(canSee).sort((a, b) => a.id - b.id);
    this.changed += moved;
    this.dealt = this.late = null;
    if (this.changed * STALE_PART > this.here.length) this.statistics = null;
  }

  private stats() {
    if (!this.statistics) {
      const here = new Set(this.here);
      this.statistics = { index: indexCards(this.here, [...this.all.values()].filter((c) => !here.has(c))), find: wantMatcher(this.here), of: here };
      this.changed = 0;
      this.late = null;
    }
    return this.statistics;
  }
  /** What the cards have in common. */
  index(): CardIndex {
    return this.stats().index;
  }
  /** What a want finds among the cards that are here now, whatever the statistics are made of. */
  find(want: WantCriteria): RoomCard[] {
    const { find, of } = this.stats();
    this.late ??= wantMatcher(this.here.filter((c) => !of.has(c)));
    return [...find(want).filter((c) => this.all.get(c.id) === c && canSee(c)), ...this.late(want)];
  }
  /** Cards to ask about, and how many different ones there are. A vendor is not asked about their own. */
  deal(viewerId: number | null): { deck: RoomCard[]; different: number } {
    const own = viewerId !== null && this.here.some((c) => c.vendor_id === viewerId);
    if (!own && this.dealt) return this.dealt;
    const cards = own ? this.here.filter((c) => c.vendor_id !== viewerId) : this.here;
    const dealt = { deck: dealDeck(cards), different: new Set(cards.filter((c) => !isProduct(c)).map(sameDesign)).size };
    if (!own) this.dealt = dealt;
    return dealt;
  }
}

/** By database: a test that opens a new one starts with nothing. */
const kept = new WeakMap<object, Map<number, Room>>();

export function roomOf(showId: number, now = Date.now()): Room {
  const db = getDb();
  const rooms = kept.get(db) ?? new Map<number, Room>();
  kept.set(db, rooms);
  const known = rooms.get(showId);
  const room = known && now - known.usedAt < IDLE_MS ? known : new Room(showId);
  room.look(now);
  room.usedAt = now;
  // The one used last stands last.
  rooms.delete(showId);
  if (room.all.size) rooms.set(showId, room);
  let cards = [...rooms.values()].reduce((n, r) => n + r.all.size, 0);
  for (const [id, r] of rooms) {
    if (rooms.size <= MAX_ROOMS && cards <= MAX_CARDS && now - r.usedAt < IDLE_MS) continue;
    rooms.delete(id);
    cards -= r.all.size;
  }
  return room;
}
