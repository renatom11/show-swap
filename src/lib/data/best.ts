// "The best copy": every copy of one card at a show, for somebody who wants to hold them all, and what they saw. Which cards are copies
// of the same card is src/lib/best/printing.ts; the round, the comparing and the words are in src/lib/best and run on the phone as well.
// What somebody saw is one row for them and the show (copy_looks). Nobody else ever reads it: no vendor, no count, no list.
import { keyOf, isHere, MAX_OTHERS, mostly, otherWords, type BestCopy, type BestRound } from "@/lib/best/round";
import { cleanLooks, isLooked, mergeLooks, type Looks } from "@/lib/best/look";
import { kindOf, printingOf, relation } from "@/lib/best/printing";
import { getDb } from "@/lib/db";
import { keptRows } from "@/lib/db/kept";
import { matchBooths, boothIndex } from "@/lib/floormap";
import { showPhase, type Clock } from "@/lib/format";
import type { CaseEntry, Show } from "@/lib/types";
import { breaksAt } from "./away";
import { crowdFor, crowdOn } from "./crowd";
import { NotFoundError } from "./errors";
import { lotTags } from "./lot-guard";
import { getShowMap } from "./maps";
import { getCaseEntries } from "./market";
import { getShow } from "./shows";
import { chunks, nowIso, placeholders, tx } from "./util";
import { lookedOnWalk, minuteAt, standsAt, walkOverview } from "./walk";

/** The cards in this show's cases that have the same number, or for cards without one the same name. */
function alike(e: CaseEntry): CaseEntry[] {
  if (!printingOf(e)) return [];
  const slot = getDb().prepare("SELECT set_key, slot FROM card_slots WHERE card_id = ?").get(e.id) as { set_key: string; slot: string } | undefined;
  const at = "FROM show_vendors sv JOIN show_cards sc ON sc.show_vendor_id = sv.id";
  const rows = (slot?.set_key
    ? getDb().prepare(`SELECT sc.id AS id FROM card_slots s CROSS JOIN show_cards sc ON sc.card_id = s.card_id JOIN show_vendors sv ON sv.id = sc.show_vendor_id WHERE s.set_key = ? AND s.slot = ? AND sv.show_id = ? ORDER BY sc.id`).all(slot.set_key, slot.slot, e.show_id)
    // Goes through the whole show, so it is kept.
    : keptRows(getDb(), `SELECT sc.id AS id ${at} JOIN cards c ON c.id = sc.card_id WHERE sv.show_id = ? AND c.name = ? COLLATE NOCASE ORDER BY sc.id`, [e.show_id, e.name])) as { id: number }[];
  return getCaseEntries(rows.map((r) => r.id));
}
const forThem = (e: CaseEntry, userId: number | null) => e.intent !== "pc" && e.vendor_id !== userId;

export interface CopyCount { /** Open the round here. */ id: number; copies: { vendorId: number; quantity: number }[]; /** How many this person has held. */ looked: number; /** Those here, and those they have held. */ total: number }
/** How many copies of this card there are to compare, raw with raw and slabs with slabs. Null under two. */
export function copyCount(e: CaseEntry, userId: number | null): CopyCount | null {
  const kind = kindOf(e);
  const same = alike(e).filter((c) => kindOf(c) === kind && forThem(c, userId) && relation(e, c) === "same");
  const looks = userId === null || !same.length ? {} : myLooks(userId, e.show_id);
  const all = same.filter((c) => isHere(c) || isLooked(looks[c.show_card_id]));
  // One entry for three cards is one stack on one table: the vendor can hand them over together.
  if (all.length < 2 || !all.some(isHere)) return null;
  return {
    id: all.some((c) => c.show_card_id === e.show_card_id) ? e.show_card_id : all[0].show_card_id,
    copies: all.filter(isHere).map((c) => ({ vendorId: c.show_vendor_id, quantity: Math.max(1, c.quantity) })), looked: all.filter((c) => isLooked(looks[c.show_card_id])).length, total: all.length,
  };
}
/** The same for what a search or a want found, when most of it is one card. */
export function copiesFound(entries: readonly CaseEntry[], userId: number | null): CopyCount | null {
  const card = mostly(entries.filter((e) => e.vendor_id !== userId));
  return card && copyCount(card, userId);
}

/** Everything the page needs to walk past the copies and compare them. */
export function bestRound(userId: number | null, show: Show, e: CaseEntry, titles: Pick<BestRound, "title" | "line">, at: Clock = new Date()): BestRound | null {
  const key = keyOf(e);
  if (!key) return null;
  const live = showPhase(show, at) === "live", kind = kindOf(e);
  const near = alike(e).filter((c) => forThem(c, userId)).map((c) => ({ c, r: relation(e, c) }));
  const same = near.filter((x) => x.r === "same").map((x) => x.c);
  const mine = same.filter((c) => kindOf(c) === kind);
  const ids = mine.map((c) => c.show_card_id);
  const lots = lotTags(ids), away = live ? breaksAt(show, at) : new Map<number, never>(), holds = new Map<number, "asked" | "held">();
  if (userId !== null) {
    for (const part of chunks(ids, 90)) {
      const rows = getDb().prepare(`SELECT show_card_id AS id, status FROM reservations WHERE requester_id = ? AND status IN ('pending','confirmed') AND show_card_id IN (${placeholders(part.length)})`).all(userId, ...part) as { id: number; status: string }[];
      for (const r of rows) holds.set(r.id, r.status === "confirmed" ? "held" : "asked");
    }
  }
  const copies = mine.map((c): BestCopy => {
    const lot = lots.get(c.show_card_id), gone = away.get(c.show_vendor_id);
    return {
      name: c.name, category: c.category, set_name: c.set_name, card_number: c.card_number, year: c.year, variant: c.variant, condition: c.condition, grader: c.grader, grade: c.grade, image_url: c.image_url,
      id: c.show_card_id, vendorId: c.show_vendor_id, vendor: c.vendor_name, booth: c.booth, location: c.location, status: c.status, intent: c.intent, quantity: Math.max(1, c.quantity),
      lot: lot ? { size: lot.size, href: `/shows/${show.slug}/lots/${lot.lot_id}` } : null, hold: holds.get(c.show_card_id) ?? "", away: gone ? { about: gone.about, until: gone.until, minute: gone.minute } : null,
    };
  });
  const map = getShowMap(show.id), now = live ? minuteAt(show, at) : null;
  const other = same.filter((c) => kindOf(c) !== kind && isHere(c));
  const walk = userId === null ? null : walkOverview(userId, show.id, at);
  return {
    showId: show.id, slug: show.slug, id: e.show_card_id, kind, key, ...titles, copies,
    others: near.filter((x) => x.r === "other" && isHere(x.c)).slice(0, MAX_OTHERS).map(({ c }) => ({ id: c.show_card_id, what: otherWords(c), vendor: c.vendor_name, booth: c.booth })),
    otherKind: other.length ? { id: other[0].show_card_id, count: other.length } : null,
    map, here: userId === null || !live ? null : standsAt(userId, show, map, at), now, live,
    crowd: map && now !== null ? traffic(userId, show, map, copies, now, at) : null,
    walk: walk && { booths: walk.booths, on: ids.filter((id) => walk.cards[id]) },
  };
}
function traffic(userId: number | null, show: Show, map: NonNullable<BestRound["map"]>, copies: readonly BestCopy[], now: number, at: Clock): BestRound["crowd"] {
  // Nobody has the account 0: somebody signed out is counted nowhere yet.
  const t = crowdFor(userId ?? 0, show, map, at);
  if (!t) return null;
  const index = boothIndex(map.booths.map((b) => b.label));
  const stops = [...new Map(copies.map((c) => [c.vendorId, { id: c.vendorId, booths: matchBooths(c.booth, index) }])).values()];
  const { slot, costs } = t.crowd(stops, [], now, () => {});
  return { slot, costs: Object.fromEntries([...costs].map(([id, c]) => [id, Array.from(c, (v) => Math.round(v * 10) / 10)])), areas: crowdOn(show, map, at)?.areas ?? [] };
}

/** What this person has noted at a show. */
export function myLooks(userId: number, showId: number): Looks {
  const row = getDb().prepare("SELECT looks FROM copy_looks WHERE user_id = ? AND show_id = ?").get(userId, showId) as { looks: string } | undefined;
  try {
    return row ? cleanLooks(JSON.parse(row.looks), Date.now()) : {};
  } catch {
    return {};
  }
}
/**
 * What they noted on their phone, now or while it had no signal. The newest remark on a copy counts, so sending one twice, or late, changes
 * nothing. One row for a person and a show, however many copies. Returns what the server has after it.
 */
export function saveLooks(userId: number, showId: number, sent: unknown, at: Date = new Date()): Looks {
  const show = getShow(showId);
  if (!show) throw new NotFoundError("Show not found");
  const fresh = cleanLooks(sent, at.getTime());
  return tx(() => {
    const old = myLooks(userId, showId);
    // Only cards of this show, unless there is a remark on it already: the card may have left the case since.
    const here = new Set<number>();
    for (const part of chunks(Object.keys(fresh).map(Number), 90)) {
      const rows = getDb().prepare(`SELECT sc.id FROM show_cards sc JOIN show_vendors sv ON sv.id = sc.show_vendor_id WHERE sv.show_id = ? AND sc.id IN (${placeholders(part.length)})`).all(showId, ...part) as { id: number }[];
      for (const r of rows) here.add(r.id);
    }
    const good = Object.fromEntries(Object.entries(fresh).filter(([id]) => here.has(Number(id)) || old[Number(id)]));
    const looks = cleanLooks(mergeLooks(old, good), at.getTime());
    if (JSON.stringify(looks) === JSON.stringify(old)) return old;
    getDb().prepare("INSERT INTO copy_looks (user_id, show_id, looks, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT (user_id, show_id) DO UPDATE SET looks = excluded.looks, updated_at = excluded.updated_at").run(userId, showId, JSON.stringify(looks), nowIso());
    const changed = Object.entries(good).filter(([id, l]) => l.at > (old[Number(id)]?.at ?? 0) && isLooked(l)).map(([id, l]) => ({ show_card_id: Number(id), at: l.at }));
    if (changed.length) lookedOnWalk(userId, show, changed, at);
    return looks;
  });
}

/** For the list of ways into a show: where they left off. Null when they have not held anything here. */
export function lastLook(userId: number, showId: number): { id: number; count: number } | null {
  const seen = Object.entries(myLooks(userId, showId)).filter(([, l]) => isLooked(l)).sort((a, b) => b[1].at - a[1].at);
  const still = seen.length ? getCaseEntries(seen.map(([id]) => Number(id))).find((e) => e.show_id === showId) : undefined;
  return still ? { id: still.show_card_id, count: seen.length } : null;
}
