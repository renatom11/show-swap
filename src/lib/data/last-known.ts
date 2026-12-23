// "Not back in the box yet": slabs that were at the table and are not ticked back in, and the last thing that is known about each.
// Only what somebody did on ShowSwap, in the words of what they did. It does not say that anybody saw the slab later than that.
import { getDb } from "@/lib/db";
import { nowIso, showToday, type Clock } from "@/lib/format";
import type { PackList } from "./pack";

export interface LastKnown { at: string; /** "2:40 PM, when you moved it behind the case" */ words: string }

const clock = (at: string, tz: string) => new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" }).format(new Date(at)).replace(/\u202f/g, " ");
const day = (at: string, tz: string) => new Intl.DateTimeFormat("en-US", { timeZone: tz, month: "short", day: "numeric" }).format(new Date(at));

type Fact = { id: number; at: string; what: string };
/** The latest moment of each card in this case, by card id. For the vendor's own packing pages, which have checked who asks. */
export function lastKnown(list: Pick<PackList, "show" | "show_vendor_id">, at: Clock = new Date()): Map<number, LastKnown> {
  const db = getDb();
  const reg = list.show_vendor_id;
  const here = (id: string) => `JOIN show_cards sc ON sc.id = ${id} WHERE sc.show_vendor_id = ?`;
  const facts = (sql: string) => db.prepare(sql).all(reg) as Fact[];
  const all = [
    ...facts("SELECT card_id AS id, added_at AS at, 'when you put it in your case' AS what FROM show_cards WHERE show_vendor_id = ? AND added_at <> ''"),
    ...facts(`SELECT card_id AS id, moved_at AS at, CASE location WHEN 'behind_case' THEN 'when you moved it behind the case' WHEN 'on_floor' THEN 'when you moved it to the floor' ELSE 'when you marked it as not at the show' END AS what
              FROM show_cards WHERE show_vendor_id = ? AND moved_at <> ''`),
    ...facts(`SELECT sc.card_id AS id, m.marked_at AS at, CASE WHEN m.back_day <> '' THEN 'when you ticked it back into the box' ELSE 'when you last ticked it on your packing list' END AS what
              FROM pack_marks m ${here("m.show_card_id")} AND (m.back_day <> '' OR m.decision = 'packed')`),
    ...facts(`SELECT sc.card_id AS id, r.updated_at AS at, 'when you said yes to a hold on it' AS what FROM reservations r ${here("r.show_card_id")} AND r.status = 'confirmed'`),
    ...facts(`SELECT sc.card_id AS id, h.started_at AS at, 'when somebody at your table had it on their list' AS what FROM handshake_cards hc JOIN handshakes h ON h.id = hc.handshake_id ${here("hc.show_card_id")}`),
    ...facts(`SELECT sc.card_id AS id, a.created_at AS at, 'when somebody took a second look at it' AS what FROM eyes_answers a JOIN eyes_requests q ON q.id = a.request_id ${here("q.show_card_id")}`),
    ...facts(`SELECT sc.card_id AS id, t.seen_at AS at, 'when somebody got its stamp at your table' AS what FROM stamps t JOIN show_vendors sv ON sv.show_id = t.show_id AND sv.user_id = t.vendor_id
              JOIN show_cards sc ON sc.show_vendor_id = sv.id AND sc.card_id = t.card_id WHERE sv.id = ?`),
  ];
  const now = typeof at === "string" ? at : at.toISOString();
  const last = new Map<number, Fact>();
  // On a tie the later line of the list above says more.
  for (const f of all) if (f.at <= (now.length > 10 ? now : nowIso()) && f.at >= (last.get(f.id)?.at ?? "")) last.set(f.id, f);
  const tz = list.show.timezone;
  const today = showToday(tz, at);
  return new Map([...last].map(([id, f]) => [id, { at: f.at, words: `${showToday(tz, f.at) === today ? clock(f.at, tz) : `${day(f.at, tz)}, ${clock(f.at, tz)}`}, ${f.what}` }]));
}

/** Packing up has begun, and these graded cards are not ticked back in. Empty before the first tick: until then everything is out. */
export function slabsOut(list: Pick<PackList, "items" | "phase">): PackList["items"] {
  if (list.phase === "upcoming" || !list.items.some((i) => i.back)) return [];
  return list.items.filter((i) => i.grader !== "" && !i.back && i.location !== "off_site");
}
