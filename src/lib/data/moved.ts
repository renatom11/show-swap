// A table changes its number during the show, or on the day before (PRIYA-30, ADA-5). Whoever has an open hold there, a number in its line or the
// table on their walk hears it once, with both numbers, and beside the new one stands "was B10" for the rest of that day.
// - It does not matter who changed it: the organizer (./organizer), or the vendor (./vendors). Earlier than the day before nobody is on their
//   way and nobody has learned a number, so then the new number alone is enough.
// - A number that is changed back within STANDS_MIN minutes never counted: the alert goes again, and nothing says "was".
// - The phone rings only for a card that is kept there or a number in its line, and only while the doors are open: before that nobody walks there.
// - One row for a table (booth_moves), none for a visitor. The alerts are the only thing that is written about anybody.
import { tablesOf } from "@/lib/booths";
import { getDb, kept } from "@/lib/db";
import { isNoBooth } from "@/lib/floormap";
import { showPhase, showToday, type Clock } from "@/lib/format";
import { sameBooth } from "@/lib/paper-list";
import { SAID } from "@/lib/ring/words";
import type { Show } from "@/lib/types";
import { boothInAlerts } from "./hold-news";
import { doorsNow } from "./hours";
import { stir } from "./news";
import { notify } from "./notifications";
import { nameAt } from "./old-names";
import { hush, ring } from "./ring";
import { closedTo } from "./standing";

export const STANDS_MIN = 5;
const DAY_MS = 86_400_000;
interface Move { show_vendor_id: number; day: string; /** The number of the morning. */ first: string; /** The one before this one. */ last: string; at: string }
const iso = (at: Clock) => new Date(at).toISOString();
const each = (booth: string): readonly string[] => { const several = tablesOf(booth); return several.length ? several : isNoBooth(booth) ? [] : [booth.trim()]; };
/** The tables of `was` that are not among those of `now`: where somebody would stand in vain. */
const left = (was: string, now: string): string[] => each(was).filter((t) => !each(now).some((n) => sameBooth(n, t)));
const saidAs = (booth: string) => (/^\d/.test(booth) ? `booth ${booth}` : booth);
const and = (list: readonly string[]) => (list.length < 2 ? list.join("") : `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`);

/** Whoever goes there: an open hold, a number in its line, a card they put on their walk, or one that their walk has shown them, and that they have not been to. */
const goingTo = (showId: number, table: number): number[] => (getDb().prepare(
  `SELECT r.requester_id AS id FROM show_cards sc JOIN reservations r ON r.show_card_id = sc.id WHERE sc.show_vendor_id = ? AND r.status IN ('pending','confirmed')
   UNION SELECT user_id FROM line_places WHERE show_vendor_id = ? AND state IN ('waiting','called')
   UNION SELECT w.user_id FROM show_cards sc JOIN walk_cards w ON w.show_card_id = sc.id WHERE sc.show_vendor_id = ? AND w.saved_at IS NOT NULL AND w.done_at IS NULL AND sc.status IN ('available','reserved')
   UNION SELECT x.user_id FROM walk_seen x JOIN show_cards sc ON sc.id = x.show_card_id AND sc.show_vendor_id = ? AND sc.status IN ('available','reserved')
     LEFT JOIN walk_cards w ON w.user_id = x.user_id AND w.show_card_id = x.show_card_id WHERE x.show_id = ? AND x.show_vendor_id = ? AND w.done_at IS NULL`).all(table, table, table, table, showId, table) as { id: number }[]).map((r) => r.id);

/** Of those: a card is kept for them, or they stand in its line. */
const heldAt = (table: number): Set<number> => new Set((getDb().prepare(
  `SELECT r.requester_id AS id FROM show_cards sc JOIN reservations r ON r.show_card_id = sc.id WHERE sc.show_vendor_id = ? AND r.status = 'confirmed'
   UNION SELECT user_id FROM line_places WHERE show_vendor_id = ? AND state IN ('waiting','called')`).all(table, table) as { id: number }[]).map((x) => x.id));

/** After the number of a table was written. `was`: the one before. `by`: who did it, and need not be told. Returns who was told, for a count and never for names. */
export function tableMoved(show: Show, reg: { id: number; user_id: number; name: string; removed_at?: string }, was: string, now: string, by: number, at: Clock = new Date()): number[] {
  const day = showToday(show.timezone, at), t = iso(at), db = getDb(), soon = showToday(show.timezone, new Date(Date.parse(t) + DAY_MS));
  // "Holding Charizard for you: ..., booth A12" was written before, whenever that was.
  boothInAlerts(reg.id);
  if (reg.removed_at || (showPhase(show, at) !== "live" && soon !== show.starts_on)) return [];
  // Only written another way.
  if (!left(was, now).length && !left(now, was).length) return [];
  const row = db.prepare("SELECT * FROM booth_moves WHERE show_vendor_id = ? AND day = ?").get(reg.id, day) as Move | undefined;
  // The one before stood too short to be learned by anybody: then what counts is the one before that.
  const short = row !== undefined && (isNoBooth(was) || Date.parse(t) - Date.parse(row.at) < STANDS_MIN * 60_000), last = short ? row.last : was, key = `moved:${reg.id}:${day}`, ringKey = (since: string) => `moved:${reg.id}:${since}`;
  if (isNoBooth(last)) return [];
  const people = goingTo(show.id, reg.id), gone = left(last, now), first = row?.first ?? last;
  // One alert, the newest.
  const drop = db.prepare("DELETE FROM notifications WHERE user_id = ? AND dedupe_key = ?");
  for (const id of people) {
    if (drop.run(id, key).changes) stir(id);
    if (row) hush(id, ringKey(row.at));
  }
  if (!gone.length && !left(first, now).length) {
    db.prepare("DELETE FROM booth_moves WHERE show_vendor_id = ?").run(reg.id);
    return [];
  }
  db.prepare("INSERT OR REPLACE INTO booth_moves (show_vendor_id, day, first, last, at) VALUES (?, ?, ?, ?, ?)").run(reg.id, day, first, gone.length ? last : first, t);
  db.prepare("DELETE FROM booth_moves WHERE day < ?").run(iso(new Date(Date.parse(t) - 3 * DAY_MS)).slice(0, 10));
  // Without a number there is nowhere to send them yet. The next number says it.
  if (isNoBooth(now)) return [];
  const old = gone.length ? gone : left(first, now), closed = closedTo(reg.user_id), to = people.filter((id) => id !== reg.user_id && id !== by && !closed.has(id));
  const text = `${nameAt(show.id, reg.user_id, reg.name)} is at ${and(each(now).map((b, i) => (i ? b : saidAs(b))))} now, not ${and(old)}.`;
  const href = `/shows/${show.slug}/vendors/${reg.id}`, rings = doorsNow(show, at)?.state === "open" ? heldAt(reg.id) : null;
  for (const id of to) {
    notify(id, { kind: "moved", dedupeKey: key, href, text });
    if (rings?.has(id)) ring(id, ringKey(t), "said", reg.id, { hint: JSON.stringify({ show: show.id, ...SAID.moved(each(now).join(", ")), u: href }) });
  }
  return to;
}
/** For the organizer who changed it: "2 people who are on their way are told." */
export const toldWords = (people: Iterable<number>): string => { const n = new Set(people).size; return n ? `${n} ${n === 1 ? "person who is" : "people who are"} on their way ${n === 1 ? "is" : "are"} told.` : ""; };

/** "B10", or "B10, then B12": where this table was earlier today. "" when it has not moved, and for a number that it still has. `booth`: the one that is shown. */
export function boothWas(table: number, booth: string, at: Clock = new Date()): string {
  const m = kept<Move & { timezone: string }>(
    "SELECT m.*, s.timezone FROM booth_moves m JOIN show_vendors sv ON sv.id = m.show_vendor_id JOIN shows s ON s.id = sv.show_id").find((x) => x.show_vendor_id === table);
  if (!m || m.day !== showToday(m.timezone, at)) return "";
  const first = left(m.first, booth), last = left(m.last, booth).filter((b) => !first.some((f) => sameBooth(f, b)));
  // A card of a shop with several tables, on one that it has had all day.
  if (each(m.first).length > 1 && each(booth).length === 1 && each(m.first).some((b) => sameBooth(b, booth))) return "";
  return [and(first), and(last)].filter(Boolean).join(", then ");
}
