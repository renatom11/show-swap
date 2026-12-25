// What a vendor says they buy, once, kept from show to show. Public, like the sign on their table: their name stands by it on their page
// and on the round of somebody with cards to sell (./selling). Never a price: ShowSwap does not record offers.
import { getDb, kept } from "@/lib/db";
import { showPhase, showToday, type Clock } from "@/lib/format";
import { KINDS, NO_BUYING, cleanBuying, isBuying, kindLabel, kindsOf, saysMoney, type Buying } from "@/lib/sell/kinds";
import type { Show } from "@/lib/types";
import { ValidationError } from "./errors";
import { assertOwnWords } from "./own-line";
import { counted, enough } from "./small-groups";
import { assertActive } from "./standing";
import { nowIso } from "./util";
import { getRegistration } from "./vendors";

interface Row { user_id: number; says: string; full_show: number; full_on: string; counts: number }
export interface MyBuying { says: Buying; /** "Not today" at the show asked about. */ full: boolean; counts: boolean; /** They have saved it at least once. */ saved: boolean }
const read = (json: string): Buying => { try { return cleanBuying(JSON.parse(json)); } catch { return NO_BUYING; } };
const isFull = (r: Row, show: Pick<Show, "id" | "timezone">, at: Clock) => r.full_show === show.id && r.full_on === showToday(show.timezone, at);

export function myBuying(userId: number, show: Pick<Show, "id" | "timezone">, at: Clock = new Date()): MyBuying {
  const r = getDb().prepare("SELECT * FROM buying_lines WHERE user_id = ?").get(userId) as Row | undefined;
  return r ? { says: read(r.says), full: isFull(r, show, at), counts: r.counts === 1, saved: true } : { says: NO_BUYING, full: false, counts: false, saved: false };
}
/** What stands on a vendor's page. Null: they have said nothing. */
export function buyingOf(vendorUserId: number, show: Pick<Show, "id" | "timezone">, at: Clock = new Date()): { says: Buying; full: boolean } | null {
  const b = myBuying(vendorUserId, show, at);
  return isBuying(b.says) || b.full ? { says: b.says, full: b.full } : null;
}
/** The same for everybody at a show: user id -> what they say. */
export function buyingAt(show: Pick<Show, "id" | "timezone">, at: Clock = new Date()): Map<number, { says: Buying | null; full: boolean }> {
  const rows = kept<Row & Record<string, unknown>>("SELECT b.* FROM show_vendors sv JOIN buying_lines b ON b.user_id = sv.user_id WHERE sv.show_id = ? AND sv.removed_at = ''", show.id);
  return new Map(rows.map((r) => { const says = read(r.says); return [r.user_id, { says: isBuying(says) ? says : null, full: isFull(r, show, at) }]; }));
}

const MONEY = "Leave out prices, percentages and budgets. You agree a price at the table, and ShowSwap does not record offers.";
export function saveBuying(userId: number, input: { says: unknown; counts?: boolean }): Buying {
  assertActive(userId);
  const says = cleanBuying(input.says);
  if ([says.line, ...says.names].some(saysMoney)) throw new ValidationError(MONEY);
  if (says.line && !isBuying(says)) throw new ValidationError("Tap at least one thing you buy, so that people with those cards are sent to you.");
  const json = JSON.stringify(says), counts = input.counts ? 1 : 0;
  const old = getDb().prepare("SELECT says, counts FROM buying_lines WHERE user_id = ?").get(userId) as Row | undefined;
  if (old?.says === json && old.counts === counts) return says;
  assertOwnWords(userId, { words: says.line });
  getDb().prepare("INSERT INTO buying_lines (user_id, says, counts, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT (user_id) DO UPDATE SET says = excluded.says, counts = excluded.counts, updated_at = excluded.updated_at").run(userId, json, counts, nowIso());
  return says;
}
/** "Not today, I am full", and back. For this show and this day only: tomorrow they buy again. */
export function setBuyingFull(userId: number, show: Show, full: boolean, at: Clock = new Date()): void {
  assertActive(userId);
  if (!getRegistration(userId, show.id)) throw new ValidationError("You are not a vendor at this show");
  if (showPhase(show, at) !== "live") throw new ValidationError("That is for a day of the show");
  getDb().prepare("INSERT INTO buying_lines (user_id, says, full_show, full_on, updated_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT (user_id) DO UPDATE SET full_show = excluded.full_show, full_on = excluded.full_on, updated_at = excluded.updated_at")
    .run(userId, JSON.stringify(NO_BUYING), full ? show.id : 0, full ? showToday(show.timezone, at) : "", nowIso());
}

export interface BuyingIdea { key: string; /** "You deal in Vintage Pokemon: 220 of your 251 cards here, and 6 sold today." */ text: string; says: Partial<Buying> }
/** Worked out from their own case, sales and want list, for them alone. Nothing they have said already. */
export function buyingIdeas(userId: number, showId: number, says: Buying): BuyingIdea[] {
  const rows = getDb().prepare(
    `SELECT c.name, c.category, c.set_name, c.year, c.variant, c.grader <> '' AS slab, sc.status = 'sold' AS sold FROM show_vendors sv JOIN show_cards sc ON sc.show_vendor_id = sv.id JOIN cards c ON c.id = sc.card_id
     WHERE sv.show_id = ? AND sv.user_id = ?`,
  ).all(showId, userId) as { name: string; category: string; set_name: string; year: number | null; variant: string; slab: number; sold: number }[];
  const tally = new Map<string, { n: number; sold: number; slabs: number }>(), sets = new Map<string, { name: string; sold: number }>();
  for (const r of rows) {
    const k = kindsOf(r);
    for (const kind of k.kinds) { const t = tally.get(kind) ?? { n: 0, sold: 0, slabs: 0 }; t.n++; t.sold += r.sold; t.slabs += r.slab; tally.set(kind, t); }
    if (r.sold && k.setName) { const s = sets.get(k.set) ?? { name: k.setName, sold: 0 }; s.sold++; sets.set(k.set, s); }
  }
  const known = new Set(KINDS.map(([k]) => k)), out: BuyingIdea[] = [];
  const top = [...tally].filter(([k, t]) => known.has(k) && !says.kinds.includes(k) && (t.n >= 5 || t.sold >= 2) && t.n >= rows.length * 0.08).sort((a, b) => b[1].sold * 8 + b[1].n - (a[1].sold * 8 + a[1].n));
  for (const [k, t] of top.slice(0, 3)) {
    const all = t.n === rows.length, slabs = t.slabs >= t.n * 0.9 && t.n >= 10;
    out.push({ key: k, says: { kinds: [k], ...(slabs && !says.kinds.length ? { form: "slab" as const } : {}) }, text: `${kindLabel(k)}: ${all ? `all ${t.n}` : `${t.n} of your ${rows.length}`} cards here${slabs ? ", nearly all slabs" : ""}${t.sold ? `, and ${t.sold} sold` : ""}.` });
  }
  const said = new Set(says.names.map((n) => n.toLowerCase()));
  const wants = getDb().prepare("SELECT query FROM wants WHERE user_id = ? AND paused = 0 AND (show_id IS NULL OR show_id = ?) ORDER BY id DESC LIMIT 20").all(userId, showId) as { query: string }[];
  const [set] = [...sets.values()].filter((s) => s.sold >= 2 && !said.has(s.name.toLowerCase())).sort((a, b) => b.sold - a.sold);
  if (set) out.push({ key: `set:${set.name}`, says: { names: [set.name] }, text: `${set.name}: you sold ${set.sold} of them here.` });
  for (const w of wants.filter((x) => x.query.length <= 40 && !said.has(x.query.toLowerCase())).slice(0, 2)) out.push({ key: `want:${w.query}`, says: { names: [w.query] }, text: `“${w.query}” is on your want list.` });
  return out;
}

/** How many people came to sell what, for a vendor who asked to see it. Three people or more, or it is not said at all. */
export function peopleSelling(userId: number, show: Show, at: Clock = new Date()): { kind: string; people: number }[] {
  if (showPhase(show, at) === "past" || !getRegistration(userId, show.id) || !myBuying(userId, show, at).counts) return [];
  const rows = getDb().prepare("SELECT user_id, kinds FROM selling_lists WHERE show_id = ? AND kinds <> ''").all(show.id) as { user_id: number; kinds: string }[];
  const who = counted(userId, rows.map((r) => r.user_id)), by = new Map<string, number>();
  for (const r of rows) if (who.has(r.user_id)) for (const k of new Set(r.kinds.split("|").filter(Boolean))) by.set(k, (by.get(k) ?? 0) + 1);
  return [...by].filter(([, n]) => enough(n)).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([kind, people]) => ({ kind, people }));
}
