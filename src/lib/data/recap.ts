// "How it went": one vendor's look back at one show. What went, what people asked about, what sat there, and what the room
// wanted that they had none of. Only what ShowSwap really knows: cards marked sold or traded, holds, stamps, lists shown at the
// table and searches. Never an amount, and never a search that fewer than MIN_ASKERS people made.
import { getDb } from "@/lib/db";
import { showPhase, showToday, type Clock, type ShowPhase } from "@/lib/format";
import type { CaseEntry, Show } from "@/lib/types";
import { ASKS_KEPT_DAYS, MIN_ASKERS, askersAt } from "./asks";
import { getCase } from "./case";
import { NotAllowedError, NotFoundError, ValidationError } from "./errors";
import { getShow } from "./shows";
import { normalizeText } from "./util";
import { getRegistration } from "./vendors";
import { wantMatcher } from "./want-match";

const LISTED = 5;
/** Cards are still being marked in the days after the doors close. */
const GRACE_DAYS = 3;

export interface Crowd {
  /** People who asked for a hold. The vendor has answered each of them by name. */
  holds: number;
  /** People who came for its stamp. */
  stamps: number;
  /** Lists it was on at the table. */
  lists: number;
  /** People whose search it answered, or 0 when that is fewer than MIN_ASKERS. */
  searches: number;
}
export interface RecapLine extends Crowd { card: CaseEntry; /** Cards of the same name and set this stands for. */ cards: number }
export interface Recap {
  show: Show;
  phase: Exclude<ShowPhase, "upcoming">;
  sold: number;
  traded: number;
  /** What went, with what happened around it first. */
  gone: RecapLine[];
  goneMore: number;
  /** Asked about, and still theirs. */
  drew: RecapLine[];
  drewMore: number;
  /** In the room, still theirs, and none of the above. */
  quiet: CaseEntry[];
  quietMore: number;
  /** Kinds of cards at least MIN_ASKERS people searched for and this vendor had none of. */
  missed: { category: string; people: number }[];
  /** False: searches have been deleted, so nothing here says anything about them. */
  searchesKept: boolean;
}

const plusDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/**
 * Cards marked sold or traded while this show was on, or just after. One card in several cases gets the mark in all of them at
 * once, so a mark made after this show while another of theirs was running belongs to that one.
 */
export function goneHere(show: Show, entries: readonly CaseEntry[], marked: ReadonlyMap<number, string>, vendorId: number): CaseEntry[] {
  const others = getDb()
    .prepare("SELECT s.starts_on AS starts_on, s.ends_on AS ends_on, s.timezone AS timezone, sc.card_id AS card_id FROM show_vendors sv JOIN shows s ON s.id = sv.show_id JOIN show_cards sc ON sc.show_vendor_id = sv.id WHERE sv.user_id = ? AND s.id <> ? AND sc.status IN ('sold','traded') AND s.ends_on >= ?")
    .all(vendorId, show.id, show.starts_on) as (Pick<Show, "starts_on" | "ends_on" | "timezone"> & { card_id: number })[];
  return entries.filter((e) => {
    if (e.status !== "sold" && e.status !== "traded") return false;
    const at = marked.get(e.show_card_id)!;
    const day = showToday(show.timezone, at);
    if (day < show.starts_on || day > plusDays(show.ends_on, GRACE_DAYS)) return false;
    return day <= show.ends_on || !others.some((o) => o.card_id === e.id && showPhase(o, at) === "live");
  });
}

/** Vendors at the show only, from the moment it opens: after the first of two days it is worth reading too. */
export function showRecap(userId: number, showId: number, at: Clock = new Date()): Recap {
  const show = getShow(showId);
  if (!show) throw new NotFoundError("Show not found");
  const reg = getRegistration(userId, showId);
  if (!reg) throw new NotAllowedError("You were not a vendor at this show");
  const phase = showPhase(show, at);
  if (phase === "upcoming") throw new ValidationError("This show has not opened yet");
  const db = getDb();
  const extra = new Map(
    (db
      .prepare(
        `SELECT sc.id AS id, sc.updated_at AS updated_at, sc.added_at AS added_at, t.text AS text, COALESCE(h.lists, 0) AS lists,
                (sc.location <> 'off_site' OR (COALESCE(m.back_day, '') >= ? AND m.prev_location NOT IN ('', 'off_site'))) AS here
         FROM show_cards sc JOIN card_search t ON t.card_id = sc.card_id LEFT JOIN pack_marks m ON m.show_card_id = sc.id LEFT JOIN handshake_counts h ON h.show_card_id = sc.id
         WHERE sc.show_vendor_id = ?`,
      )
      .all(show.starts_on, reg.id) as { id: number; updated_at: string; added_at: string; text: string; lists: number; here: number }[]).map((r) => [r.id, r]),
  );
  const entries = getCase(reg.id).filter((e) => extra.has(e.show_card_id));
  const people = (sql: string, ...params: number[]) => {
    const out = new Map<number, Set<number>>();
    for (const r of db.prepare(sql).all(...params) as { card_id: number; user_id: number }[]) out.set(r.card_id, (out.get(r.card_id) ?? new Set()).add(r.user_id));
    return out;
  };
  const holds = people("SELECT sc.card_id AS card_id, r.requester_id AS user_id FROM reservations r JOIN show_cards sc ON sc.id = r.show_card_id WHERE sc.show_vendor_id = ?", reg.id);
  const stamps = people("SELECT card_id, user_id FROM stamps WHERE vendor_id = ? AND show_id = ? AND card_id IS NOT NULL", userId, show.id);

  const questions = askersAt(show.id);
  const find = wantMatcher(entries.map((e) => ({ card_id: e.id, owner_id: e.owner_id, grader: e.grader, grade: e.grade, text: extra.get(e.show_card_id)!.text })));
  const searched = new Map<number, Set<string>>();
  for (const q of questions) {
    for (const c of find({ user_id: 0, query: q.key, form: "any", min_grade: null, asked: true })) {
      const all = searched.get(c.card_id) ?? new Set<string>();
      searched.set(c.card_id, all);
      for (const a of q.askers) all.add(a);
    }
  }
  /** Everything about some cards together, each person once per kind. */
  const crowd = (cards: readonly CaseEntry[]): Crowd => {
    const count = <T>(of: ReadonlyMap<number, ReadonlySet<T>>) => new Set(cards.flatMap((c) => [...(of.get(c.id) ?? [])])).size;
    const searches = count(searched);
    return {
      holds: count(holds), stamps: count(stamps), searches: searches >= MIN_ASKERS ? searches : 0,
      lists: cards.reduce((n, c) => n + extra.get(c.show_card_id)!.lists, 0),
    };
  };
  const size = (c: Crowd) => 3 * c.holds + 3 * c.lists + 2 * c.stamps + c.searches;
  const strongest = (a: RecapLine, b: RecapLine) => size(b) - size(a) || (b.card.market_cents ?? 0) - (a.card.market_cents ?? 0) || a.card.show_card_id - b.card.show_card_id;

  const gone = goneHere(show, entries, new Map([...extra].map(([id, r]) => [id, r.updated_at])), userId);
  const theirs = entries.filter((e) => e.status === "available" || e.status === "reserved");
  const lines = new Map<string, CaseEntry[]>();
  for (const e of theirs) {
    const key = `${normalizeText(e.name)}|${normalizeText(e.set_name)}`;
    lines.set(key, [...(lines.get(key) ?? []), e]);
  }
  const drew: RecapLine[] = [], quiet: CaseEntry[] = [];
  for (const cards of lines.values()) {
    const c = crowd(cards);
    if (size(c)) drew.push({ ...c, card: [...cards].sort((a, b) => size(crowd([b])) - size(crowd([a])))[0], cards: cards.length });
    // Not a word about cards that were not there to be seen, or were never offered.
    else quiet.push(...cards.filter((e) => {
      const x = extra.get(e.show_card_id)!;
      return x.here && e.intent !== "pc" && e.status === "available" && (!x.added_at || showToday(show.timezone, x.added_at) <= show.ends_on);
    }));
  }
  const went = gone.map((card): RecapLine => ({ ...crowd([card]), card, cards: 1 })).sort(strongest);
  drew.sort(strongest);
  quiet.sort((a, b) => (b.market_cents ?? 0) - (a.market_cents ?? 0) || a.show_card_id - b.show_card_id);

  const had = new Set(entries.map((e) => normalizeText(e.category)));
  const kinds = new Map<string, { category: string; askers: Set<string> }>();
  for (const q of questions) {
    const key = normalizeText(q.category);
    if (!key || had.has(key)) continue;
    const kind = kinds.get(key) ?? { category: q.category, askers: new Set<string>() };
    kinds.set(key, kind);
    for (const a of q.askers) kind.askers.add(a);
  }
  return {
    show, phase, sold: gone.filter((e) => e.status === "sold").length, traded: gone.filter((e) => e.status === "traded").length,
    gone: went.slice(0, LISTED), goneMore: Math.max(0, went.length - LISTED), drew: drew.slice(0, LISTED), drewMore: Math.max(0, drew.length - LISTED),
    quiet: quiet.slice(0, LISTED), quietMore: Math.max(0, quiet.length - LISTED),
    missed: [...kinds.values()].filter((k) => k.askers.size >= MIN_ASKERS).map((k) => ({ category: k.category, people: k.askers.size }))
      .sort((a, b) => b.people - a.people || a.category.localeCompare(b.category)).slice(0, LISTED),
    searchesKept: showToday(show.timezone, at) <= plusDays(show.ends_on, ASKS_KEPT_DAYS),
  };
}
