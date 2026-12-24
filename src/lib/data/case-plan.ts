// "Lay out my case": which cards go under the glass and where. The choice itself is made on the phone (src/lib/glass/plan.ts); here is what it
// chooses from, and the one stored row for each table at a show. Private to the vendor: no public page, alert or picture says any of it.
//
// ROWS READ: everything about the cards comes from the lists that are kept (./sheets, ./case-desk, ./market), as on the vendor's other pages.
import { getDb, kept } from "@/lib/db";
import { rowsOfMarks } from "@/lib/glass/photo";
import { MAX_CASES, MAX_IN_ROW, MAX_NOT, MAX_PLACES, MAX_ROWS, canPut, canStay, size, type Can, type GlassCard, type GlassPlan } from "@/lib/glass/plan";
import { showPhase, type Clock } from "@/lib/format";
import type { Show } from "@/lib/types";
import { bulkUpdateCase } from "./case";
import { holdsIn, visitsIn } from "./case-desk";
import { casePhotoRows } from "./case-photo";
import { NotAllowedError, NotFoundError, ValidationError } from "./errors";
import { lotTags } from "./lot-guard";
import { caseValues } from "./market";
import { noticesOn } from "./missing";
import { weigh } from "./post";
import { cardsIn, isAtTable, listedIn, type Listed } from "./sheets";
import { getShow } from "./shows";
import { assertActive } from "./standing";
import { nowIso, tx } from "./util";
import { getRegistration } from "./vendors";

/** A place: the card in it. Both numbers, because the number of a deleted case entry is given to the next one. */
type Place = [show_card_id: number, card_id: number, pinned?: 1] | 0;
interface Stored { cases: number[][]; at: Place[]; not: number[]; laid: Place[] | null; /** The phone that saved it last. */ by?: string }

/** Whether each card of a case can lie in the glass, and if not, why. */
function canOf(regId: number, userId: number, cards: readonly Listed[]): Map<number, Can> {
  const print = cardsIn(regId), lots = lotTags(cards.map((c) => c.id));
  const missing = noticesOn(userId, cards.map((c) => ({ id: c.card_id, owner_id: userId, grader: c.grader, cert: print.get(c.card_id)?.cert_number ?? "" })));
  const lost = new Set(kept<{ id: number }>("SELECT card_id AS id FROM missing_slabs WHERE owner_id = ? AND status IN ('open','paused')", userId).map((r) => r.id));
  const held = new Set<number>(), asked = new Set<number>();
  for (const h of holdsIn(regId)) if (h.status === "confirmed") held.add(h.show_card_id); else if (h.status === "pending") asked.add(h.show_card_id);
  for (const v of visitsIn(regId)) if (v.status !== "staying") asked.add(v.show_card_id);
  return new Map(cards.map((c): [number, Can] => [c.id,
    c.status === "sold" || c.status === "traded" ? "sold" : c.status === "reserved" || held.has(c.id) ? "held" : missing.has(c.card_id) || lost.has(c.card_id) ? "missing" : lots.has(c.id) ? "lot" : c.location === "off_site" ? "home"
      : asked.has(c.id) ? "asked" : c.intent === "pc" ? "see" : c.location === "behind_case" ? "behind" : ""]));
}

/** `v`: this state of the plan, for the phone that shows it. */
const read = (regId: number): (Stored & { v: string }) | null => {
  const row = getDb().prepare("SELECT plan, updated_at FROM case_plans WHERE show_vendor_id = ?").get(regId) as { plan: string; updated_at: string } | undefined, plan = row && (JSON.parse(row.plan) as Stored);
  return plan ? { ...plan, v: `${plan.by ?? ""}@${row.updated_at}` } : null;
};
/** What lies in the glass by their own photo of it, for a vendor who marked the cards and never made a plan. */
function photographed(regId: number, userId: number): Stored | null {
  const cases = casePhotoRows(regId, userId).map((p) => rowsOfMarks(p.dots, p)).filter((rows) => rows.length);
  const fits = cases.length > 0 && cases.length <= MAX_CASES && cases.every((rows) => rows.length <= MAX_ROWS && rows.every((r) => r.length <= MAX_IN_ROW)) && size(cases.map((rows) => rows.map((r) => r.length))) <= MAX_PLACES;
  if (!fits) return null;
  const at = cases.flat(2).map((d): Place => [d.show_card_id, d.card_id]);
  // A few marks are not a case: "ask me about these three".
  return at.length >= 6 ? { cases: cases.map((rows) => rows.map((r) => r.length)), at, not: [], laid: at } : null;
}
/** The entry it was, if it is still the same card in the same case. */
const still = (cards: ReadonlyMap<number, Listed>, p: Place) => (p && cards.get(p[0])?.card_id === p[1] ? p[0] : -1);

export interface GlassDesk {
  regId: number;
  /** Null: nothing is planned. Then `rows` is how they laid their case last time, if there was one. */
  plan: GlassPlan | null;
  rows: number[][] | null;
  /** The plan was read off the marks in their photo. */
  photo: boolean;
  /** Which state of the plan this is, "" while none is saved. */
  v: string;
  cards: GlassCard[];
}
export function glassDesk(userId: number, show: Pick<Show, "id">): GlassDesk {
  const reg = getRegistration(userId, show.id);
  if (!reg) throw new NotAllowedError("Join this show as a vendor first");
  const listed = listedIn(reg.id, userId), print = cardsIn(reg.id), can = canOf(reg.id, userId, listed), by = new Map(listed.map((l) => [l.id, l]));
  const saved = read(reg.id), stored = saved ?? photographed(reg.id, userId);
  // Cards that are gone are only sent when they lay in the glass: the picture says what is missing.
  const named = new Set([...(stored?.at ?? []), ...(stored?.laid ?? [])].map((p) => still(by, p)));
  const rows = listed.filter((l) => ["", "behind", "see", "asked"].includes(can.get(l.id)!) || named.has(l.id));
  const values = caseValues(reg.id, listed);
  const cards = weigh(userId, show.id, reg.id, rows.map((l) => ({ ...l, year: print.get(l.card_id)?.year ?? null, asked: can.get(l.id) === "asked" })), values, true)
    .map(({ card, fills }, i): GlassCard => ({ ...card, fills, can: can.get(card.id)!, card_id: rows[i].card_id, image_url: print.get(rows[i].card_id)?.image_url ?? "" }));
  const plan = stored && {
    cases: stored.cases, at: stored.at.map((p) => Math.max(0, still(by, p))), pins: stored.at.flatMap((p) => (p && p[2] && still(by, p) > 0 ? [p[0]] : [])),
    not: stored.not.filter((id) => by.has(id)), laid: stored.laid?.map((p) => (p ? still(by, p) : 0)) ?? null,
  };
  const before = stored ? null : (getDb().prepare("SELECT p.plan FROM show_vendors sv CROSS JOIN case_plans p ON p.show_vendor_id = sv.id WHERE sv.user_id = ? ORDER BY p.updated_at DESC LIMIT 1").get(userId) as { plan: string } | undefined);
  return { regId: reg.id, plan, rows: before ? (JSON.parse(before.plan) as Stored).cases : null, photo: !saved && stored !== null, v: saved?.v ?? "", cards };
}

const whole = (n: unknown, most: number) => (Number.isSafeInteger(n) && (n as number) > 0 && (n as number) <= most ? (n as number) : 0);
/** From the phone. `at`: show card ids place by place, a pinned one as a negative number, 0 for an empty place. */
export interface GlassInput { cases: unknown; at: unknown; not?: unknown; /** "They are in the glass now." */ laid?: boolean; /** The cards' own numbers, place by place. */ of?: unknown; /** Which phone this is, and the state of the plan (`v`) it went on from. An older page says neither. */ me?: string; after?: string }
export function saveGlass(userId: number, showId: number, input: GlassInput, now: Clock = new Date()): void {
  assertActive(userId);
  const show = getShow(showId), reg = getRegistration(userId, showId);
  if (!show) throw new NotFoundError("That show is no longer listed");
  if (!reg) throw new NotAllowedError("Join this show as a vendor first");
  if (showPhase(show, now) === "past") throw new ValidationError("This show is over");
  const cases = (Array.isArray(input.cases) ? input.cases : []).map((c) => (Array.isArray(c) ? c.map((n) => whole(n, MAX_IN_ROW)) : [])), places = size(cases);
  if (!cases.length || cases.length > MAX_CASES || cases.some((c) => !c.length || c.length > MAX_ROWS || c.includes(0)) || places > MAX_PLACES) throw new ValidationError("That is not how a case can be laid");
  const listed = listedIn(reg.id, userId), by = new Map(listed.map((l) => [l.id, l])), can = canOf(reg.id, userId, listed), seen = new Set<number>();
  const had = read(reg.id);
  if (input.me && had && had.by !== input.me && had.v !== (input.after ?? "")) throw new ValidationError("The plan was changed on another phone since. Load the plan again and go on from there");
  const lay = had ?? photographed(reg.id, userId), there = new Set([...(lay?.at ?? []), ...(lay?.laid ?? [])].flatMap((p) => (p ? [p[0]] : [])));
  const asked = Array.isArray(input.at) ? input.at : [], of = Array.isArray(input.of) ? input.of : [];
  // A lot that is laid out together stays; nothing else of one gets in. A card that was sold or held while the phone had no signal leaves its place empty. Everything else is as they said.
  const at = Array.from({ length: places }, (_, i): Place => {
    const n = Number(asked[i]), l = Number.isSafeInteger(n) ? by.get(Math.abs(n)) : undefined;
    if (!l || (of[i] && of[i] !== l.card_id) || seen.has(l.id) || !(there.has(l.id) ? canStay : canPut)({ can: can.get(l.id)! })) return 0;
    seen.add(l.id);
    return n < 0 ? [l.id, l.card_id, 1] : [l.id, l.card_id];
  });
  const not = [...new Set((Array.isArray(input.not) ? input.not : []).filter((id): id is number => by.has(id as number)))].slice(-MAX_NOT);
  tx(() => {
    const laid = input.laid ? at.map((p): Place => (p ? [p[0], p[1]] : 0)) : (lay?.laid ?? null);
    const next: Stored = { cases, at, not, laid }, plan = JSON.stringify(input.me ? { ...next, by: input.me } : next);
    if (JSON.stringify(next) !== JSON.stringify(had && { cases: had.cases, at: had.at, not: had.not, laid: had.laid })) getDb().prepare("INSERT INTO case_plans (show_vendor_id, plan, updated_at) VALUES (?, ?, ?) ON CONFLICT (show_vendor_id) DO UPDATE SET plan = excluded.plan, updated_at = excluded.updated_at").run(reg.id, plan, nowIso());
    // Only those that were somewhere else. A hold that was asked for stays as it is.
    if (input.laid) bulkUpdateCase(userId, at.flatMap((p) => (p && by.get(p[0])!.location !== "on_floor" ? [p[0]] : [])), { location: "on_floor" });
  });
}

/** Cards that lay in the glass and cannot be there any more: sold, held, or not at the show. For one line before the doors open. Null: nothing was ever laid out. */
export function glassGaps(userId: number, showVendorId: number): number | null {
  const laid = (read(showVendorId) ?? photographed(showVendorId, userId))?.laid;
  if (!laid) return null;
  const listed = listedIn(showVendorId, userId), by = new Map(listed.map((l) => [l.id, l])), can = canOf(showVendorId, userId, listed);
  return laid.filter((p) => p && !canStay({ can: can.get(still(by, p)) ?? "sold" })).length;
}
/** How each case is laid, for the marks in its photo: the cards row by row, 0 for a place whose card is gone. Null without a plan. */
export function glassRows(userId: number, showVendorId: number): number[][][] | null {
  const plan = read(showVendorId);
  if (!plan) return null;
  const by = new Map(listedIn(showVendorId, userId).map((l) => [l.id, l]));
  let i = 0;
  return plan.cases.map((rows) => rows.map((n) => plan.at.slice(i, (i += n)).map((p) => { const c = by.get(still(by, p)); return c && isAtTable(c) ? c.id : 0; })));
}
