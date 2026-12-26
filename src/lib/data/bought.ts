// "I bought it", from the one who bought: a visitor with a want list, at a table or on the way home. It ends that want on the list, on the
// walk and in the alerts, or takes one off when they need several. What they paid is on their phone only (src/lib/told/told.ts): nothing here
// has a place for an amount. And it is nobody else's business: the vendor's card is not marked sold by it, and no vendor, organizer or friend
// reads any of this. Their own hold on that copy ends with it, and its vendor reads only that they are not coming for it any more, as after "I can’t come". A want that was bought stays as it is with paused = 2, so that "Undo" brings it back: everything that looks for a want
// looks for paused = 0. Every other want of the same person that the card answers goes down with it (./want-also.ts). The number comes off the sets they build like one ticked by hand (./sets), so friends who hunt along are not sent for it
// either. One bought for a want with a note ("For Tom") is not for their own set.
// Nothing goes into My cards by itself. "Add Lightning Bolt to my cards" puts it there (addBought), without a cert number and without a passport: only
// whoever sold it can say whose slab it is. Once the vendor has marked it sold to this person, both come along (./handover.ts).
import { getDb, keptHere } from "@/lib/db";
import { cleanCopies } from "@/lib/several";
import { cardGradeLine, cardSetLine } from "@/components/format";
import { showPhase, type Clock } from "@/lib/format";
import { getQuotes } from "@/lib/pricing";
import { stopAt } from "@/lib/booths";
import { slotLabel } from "@/lib/sets/checklist";
import type { LeftAt, LeftIs } from "@/lib/told/told";
import type { CaseEntry, Want } from "@/lib/types";
import { deleteCard } from "./cards";
import { getCaseEntry } from "./case";
import { sameAnswers } from "./copies";
import { NotAllowedError, NotFoundError, ValidationError } from "./errors";
import { claimDeal, copyFor, isAsAdded, soldTo, type OnTheCard } from "./handover";
import { countedBySale } from "./hold-want";
import { isTapId } from "./once";
import { endBoughtHold, holdAsBefore } from "./reservations";
import { dropSoldOf } from "./selling";
import { withdrawSightingAsks } from "./sightings";
import { tickOwned, tickSlot } from "./sets";
import { assertActive } from "./standing";
import { getShow } from "./shows";
import { nowIso, tx } from "./util";
import { cardsIn, listedAt, openCases, type Listed } from "./sheets";
import { boughtOnWalk, unboughtOnWalk } from "./walk";
import { alsoWanted, lessOf, moreOf, readAlso } from "./want-also";
import { caseMatcher } from "./want-match";

/** `paused` of a want that was bought. */
const WANT_BOUGHT = 2;
/** Purchases one person can write down at one show. */
const MAX_BOUGHT = 300;
/** What a want looks like where somebody says that they have it now: the note is for whom. */
export type WantMet = Pick<Want, "id" | "query" | "note" | "copies">;
/** What it did to the want: took one off, ended it, ended one that was paused, or nothing (they still look for another). */
type Took = "" | "copy" | "want" | "paused";
/** `tap`: of the tap that said so, "Undo" names it. `want_id`: null when it was for nothing on the list. The rest is the card as it was, because it can leave the case. `whom`: the note of the want. `hold`: their hold on it that ended with this, and what it was: "12 pending". */
export interface BoughtRow {
  id: number; user_id: number; tap: string; show_id: number; show_card_id: number; want_id: number | null; took: Took;
  name: string; line: string; label: string; show_vendor_id: number; vendor: string; booth: string; whom: string; at: string; hold: string; /** The numbers it ticked off: "4 9" is #9 in the set 4. */ ticked: string; /** Where they were on their walk, before and after (./walk). */ walk: string;
  copies: number; /** Where it is in My cards. */ card_id: number | null; facts: string;
}

const lean = ({ id, query, note, copies }: Want): WantMet => ({ id, query, note, copies });
/** What this person still looks for at this show, newest first. */
export const wantsLeft = (userId: number, showId: number): WantMet[] =>
  keptHere<Want>("SELECT * FROM wants WHERE user_id = ? AND paused = 0 AND (show_id IS NULL OR show_id = ?) ORDER BY id DESC", userId, showId).map(lean);
/**
 * The same with what the site knows of each: which tables list one, and whether they have been there. That is so where a card of the table is ticked
 * on their walk, or bought. Once the show is over nobody is still on the way. A sold card is known too, so nothing here says that one was not at the show.
 */
export function wantsLeftAt(userId: number, showId: number, at: Clock = new Date()): (WantMet & { is: LeftIs; at: LeftAt[] })[] {
  const wants = keptHere<Want>("SELECT * FROM wants WHERE user_id = ? AND paused = 0 AND (show_id IS NULL OR show_id = ?) ORDER BY id DESC", userId, showId), show = getShow(showId);
  if (!wants.length || !show) return [];
  const cards = listedAt(showId), find = caseMatcher(cards), over = showPhase(show, at) === "past", tables = new Map(openCases(showId).map((c) => [c.id, c]));
  const seen = new Set((getDb().prepare(`SELECT w.show_card_id AS id FROM walk_cards w JOIN show_cards sc ON sc.id = w.show_card_id JOIN show_vendors sv ON sv.id = sc.show_vendor_id WHERE w.user_id = ? AND w.done_at IS NOT NULL AND sv.show_id = ?
    UNION SELECT show_card_id FROM bought WHERE user_id = ? AND show_id = ?`).all(userId, showId, userId, showId) as { id: number }[]).map((r) => r.id));
  // The one they bought themselves is not there to be had again, whatever its vendor has marked.
  const have = new Set(boughtCards(userId, showId));
  const tableOf = (c: Listed) => stopAt(c.show_vendor_id, c.table), been = new Set(cards.filter((c) => seen.has(c.id)).map(tableOf));
  return wants.map((w) => {
    const all = find(w), open = all.filter((c) => (c.status === "available" || c.status === "reserved") && !(have.has(c.id) && (cardsIn(c.show_vendor_id).get(c.card_id)?.quantity ?? 1) < 2)), there = open.filter((c) => c.location !== "off_site"), sale = there.filter((c) => c.intent !== "pc");
    const at = new Map(sale.map((c): [number, LeftAt] => { const t = tableOf(c), of = tables.get(c.show_vendor_id)!; return [t, { v: c.show_vendor_id, booth: c.table || of.booth || of.name, ...((over || been.has(t)) && { been: true }) }]; }));
    return { ...lean(w), is: sale.length ? "here" : there.length ? "look" : open.length ? "home" : all.length ? "sold" : "none", at: [...at.values()].sort((a, b) => a.booth.localeCompare(b.booth, "en", { numeric: true })) };
  });
}
/** Which of their wants this card is one of. */
export function wantsMet(userId: number, entry: Pick<CaseEntry, "id" | "owner_id" | "grader" | "grade" | "show_id">): WantMet[] {
  const wants = keptHere<Want>("SELECT * FROM wants WHERE user_id = ? AND paused = 0 AND (show_id IS NULL OR show_id = ?) ORDER BY id DESC", userId, entry.show_id);
  if (!wants.length) return [];
  const find = caseMatcher([{ card_id: entry.id, owner_id: entry.owner_id, grader: entry.grader, grade: entry.grade }]);
  return wants.filter((w) => find(w).length > 0).map(lean);
}
/** The cards here that they have by now, so that one is not written down twice. */
export const boughtCards = (userId: number, showId: number): number[] => keptHere<{ id: number }>("SELECT DISTINCT show_card_id AS id FROM bought WHERE user_id = ? AND show_id = ?", userId, showId).map((r) => r.id);
/** The taps under which they have this very card, the last first. */
export const boughtTaps = (userId: number, showId: number, showCardId: number): string[] => keptHere<{ tap: string }>("SELECT tap FROM bought WHERE user_id = ? AND show_id = ? AND show_card_id = ? ORDER BY id DESC", userId, showId, showCardId).map((r) => r.tap);
const ticksOf = (ticked: string) => ticked.split(",").filter(Boolean).map((t): [number, string] => [Number(t.slice(0, t.indexOf(" "))), t.slice(t.indexOf(" ") + 1)]);
/** What a purchase took off their missing lists, by its tap: "#9 is off your missing list for 151". */
export function tickedBy(userId: number, showId: number): Record<string, string> {
  const rows = keptHere<{ tap: string; ticked: string }>("SELECT tap, ticked FROM bought WHERE user_id = ? AND show_id = ? AND ticked <> ''", userId, showId), out: Record<string, string> = {};
  const name = rows.length ? getDb().prepare("SELECT name FROM set_chases WHERE id = ? AND user_id = ?") : null;
  for (const r of rows) {
    const all = ticksOf(r.ticked), names = all.flatMap(([id]) => (name!.get(id, userId) as { name: string } | undefined)?.name ?? []);
    if (names.length) out[r.tap] = `#${slotLabel(all[0][1])} is off your missing list for ${names.join(" and ")}`;
  }
  return out;
}
export interface BoughtWhere { /** Under which the phone has what they paid. */ tap: string; slug: string; show: string; /** "booth D21", or the vendor. */ at: string; n: number }
/** Of their own cards: where they bought each. For its owner's pages alone. */
export function gotAt(userId: number, cardIds: readonly number[]): Map<number, BoughtWhere> {
  if (!cardIds.length) return new Map();
  const rows = getDb().prepare("SELECT b.card_id AS card, b.tap, b.booth, b.vendor, b.copies AS n, s.slug, s.name AS show FROM bought b JOIN shows s ON s.id = b.show_id WHERE b.user_id = ? AND b.card_id IN (SELECT value FROM json_each(?))")
    .all(userId, JSON.stringify(cardIds)) as { card: number; tap: string; booth: string; vendor: string; n: number; slug: string; show: string }[];
  return new Map(rows.map(({ card, booth, vendor, ...r }) => [card, { ...r, at: booth ? `booth ${booth}` : vendor }]));
}
/** By the tap of each: where it is in My cards, or null. */
export const addedBy = (userId: number, showId: number): Record<string, number | null> =>
  Object.fromEntries(keptHere<{ tap: string; card: number | null }>("SELECT tap, card_id AS card FROM bought WHERE user_id = ? AND show_id = ?", userId, showId).map((r) => [r.tap, r.card]));
/** The tap of each card they bought at a show: one that they bought three of is there three times. */
export const boughtEach = (userId: number, showId: number): string[] =>
  keptHere<{ tap: string; n: number }>("SELECT tap, copies AS n FROM bought WHERE user_id = ? AND show_id = ? ORDER BY id DESC", userId, showId).flatMap((r) => Array<string>(r.n).fill(r.tap));
/** What they bought at a show, the last first. */
export const boughtAt = (userId: number, showId: number): BoughtRow[] => getDb().prepare("SELECT * FROM bought WHERE user_id = ? AND show_id = ? ORDER BY at DESC, id DESC").all(userId, showId) as BoughtRow[];

const byTap = (userId: number, tap: string) => getDb().prepare("SELECT * FROM bought WHERE user_id = ? AND tap = ?").get(userId, tap) as BoughtRow | undefined;

/**
 * They have it. `wantId`: which of their wants it was for; one that is gone, or somebody else's, ends nothing. The same tap twice counts once.
 * `at`: when they tapped, which can be a while ago in a hall without signal, or the day before.
 */
export function buyIt(userId: number, showCardId: number, o: { tap: string; wantId?: number | null; another?: boolean; /** How many. */ n?: number }, at: Clock = new Date()): void {
  if (!isTapId(o.tap)) throw new ValidationError("That tap was not understood");
  if (byTap(userId, o.tap)) return;
  const db = getDb(), e = getCaseEntry(showCardId);
  if (!e) throw new NotFoundError("That card is not listed any more. It is still written down on this phone");
  if (e.vendor_id === userId) throw new NotAllowedError("This is your own card");
  const { rows } = db.prepare("SELECT COUNT(*) AS rows FROM bought WHERE user_id = ? AND show_id = ?").get(userId, e.show_id) as { rows: number };
  if (rows >= MAX_BOUGHT) throw new ValidationError(`ShowSwap keeps ${MAX_BOUGHT} purchases for one show`);
  const want = o.wantId ? (db.prepare("SELECT * FROM wants WHERE id = ? AND user_id = ? AND paused <> ?").get(o.wantId, userId, WANT_BOUGHT) as Want | undefined) : undefined;
  // What the vendor marked sold to them is off the want already (./hold-want.ts): the same copies count once.
  const n = e.cert_number ? 1 : cleanCopies(o.n ?? 1), sale = want && !o.another ? Math.min(n, countedBySale(userId, want.id, showCardId)) : 0, off = n - sale;
  const took: Took = !want || o.another || !off ? "" : want.copies > off ? "copy" : want.paused ? "paused" : "want";
  const facts: Facts = { name: e.name, category: e.category, set_name: e.set_name, card_number: e.card_number, year: e.year, variant: e.variant, condition: e.condition, grader: e.grader, grade: e.grade, ...(off !== 1 && took && { off }), ...(sale && { sale }) };
  // The number out of the vendor's file goes along as it stood (keptFigures in ./own-values.ts). What a price site says is asked anew, see addBought.
  const file = getQuotes([e.id])[e.id].find((q) => q.source === "import");
  if (file) facts.figure = { cents: file.cents, basis: file.basis, at: file.fetched_at, ...(file.from && { from: file.from }) };
  const when = new Date(at).toISOString();
  const walk = boughtOnWalk(userId, e, () => tx(() => {
    const others = want && !o.another ? alsoWanted(userId, want, showCardId).map((w) => { const sold = Math.min(n, countedBySale(userId, w.id, showCardId)); return lessOf(w, n - sold, sold); }).filter((x) => x !== null) : [];
    if (others.length) facts.also = JSON.stringify(others);
    const hold = endBoughtHold(userId, showCardId, when, n);
    db.prepare(`INSERT INTO bought (user_id, tap, show_id, show_card_id, want_id, took, name, line, label, show_vendor_id, vendor, booth, whom, at, hold, ticked, copies, card_id, facts) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(userId, o.tap, e.show_id, showCardId, want?.id ?? null, took, e.name, cardSetLine(e), cardGradeLine(e), e.show_vendor_id, e.vendor_name, e.booth, want?.note ?? "", when, hold, want?.note ? "" : tickOwned(userId, e.id).map((t) => t.join(" ")).join(","),
        n, soldTo(userId, showCardId, when)?.card_id ?? null, JSON.stringify(facts));
    if (took === "copy") db.prepare("UPDATE wants SET copies = copies - ?, updated_at = ? WHERE id = ?").run(off, nowIso(), want!.id);
    else if (took) {
      // Nobody has to bring one any more.
      withdrawSightingAsks(userId, { wantId: want!.id });
      db.prepare("UPDATE wants SET paused = ?, updated_at = ? WHERE id = ?").run(WANT_BOUGHT, nowIso(), want!.id);
    }
  }), at);
  if (walk) db.prepare("UPDATE bought SET walk = ? WHERE user_id = ? AND tap = ?").run(walk, userId, o.tap);
}

/** What is printed on it, and what it took off the want: `off` when that is not one, `sale` what the vendor's "Sold" had counted already. */
type Facts = Omit<OnTheCard, "cert_number" | "image_url"> & { off?: number; sale?: number; /** What it took off the other wants it answers (./want-also.ts). */ also?: string; /** What the vendor's own file said it is worth. Never what was paid. */ figure?: KeptFigure };
export interface KeptFigure { cents: number; basis: string; from?: string; /** When the vendor's card was last written. */ at: string }
const factsOf = (row: Pick<BoughtRow, "facts">): Partial<Facts> => { try { return JSON.parse(row.facts || "{}") as Partial<Facts>; } catch { return {}; } };

/** "Add Lightning Bolt to my cards": the card in My cards that it is now. A second tap, here or under Holds, gives the same one. */
export function addBought(userId: number, tap: string, at: Clock = new Date()): number {
  assertActive(userId);
  return tx(() => {
    const row = byTap(userId, tap), db = getDb();
    if (!row) throw new NotFoundError("That purchase is not written down any more");
    if (row.card_id !== null) return row.card_id;
    const sold = soldTo(userId, row.show_card_id, row.at);
    let id = sold?.card_id ?? (sold?.deal ? claimDeal(userId, sold.deal, at).card_id : null);
    if (id === null) {
      const f = factsOf(row), e = f.name ? null : getCaseEntry(row.show_card_id), c = f.name ? (f as Facts) : e;
      if (!c) throw new NotFoundError(`${row.name} is not listed any more, so its details are gone. Add it by hand under My cards`);
      id = copyFor(userId, { ...c, cert_number: "", image_url: "" }, undefined, row.copies);
      // The same card in the same condition: what the price sites said of the one in the case holds for it, for as long as they said it.
      const from = (db.prepare("SELECT sc.card_id AS id FROM show_cards sc JOIN cards c ON c.id = sc.card_id WHERE sc.id = ? AND c.name = ?").get(row.show_card_id, row.name) as { id: number } | undefined)?.id;
      if (from !== undefined) sameAnswers(from, id);
    }
    // Bought twice: the card is this purchase's, and the other one can be added too.
    db.prepare("UPDATE bought SET card_id = NULL WHERE user_id = ? AND card_id = ?").run(userId, id);
    db.prepare("UPDATE bought SET card_id = ? WHERE id = ?").run(id, row.id);
    // They still look for more of it: having this one is no reason to stop (./have-now.ts).
    if (row.want_id !== null) db.prepare("UPDATE wants SET updated_at = ? WHERE id = ? AND user_id = ? AND paused = 0").run(nowIso(), row.want_id, userId);
    return id;
  });
}

function lookOn(row: BoughtRow): void {
  moreOf(row.user_id, readAlso(factsOf(row).also ?? ""));
  if (!row.took || row.want_id === null) return;
  const set = { copy: `copies = copies + ${factsOf(row).off ?? 1}`, want: "paused = 0", paused: "paused = 1" }[row.took];
  // Taken up again by hand in the meantime: then it is as they left it.
  getDb().prepare(`UPDATE wants SET ${set}, updated_at = ? WHERE id = ? AND user_id = ?${row.took === "copy" ? "" : ` AND paused = ${WANT_BOUGHT}`}`).run(nowIso(), row.want_id, row.user_id);
}
/** "Undo": as if it had never been bought. */
export function unbuyIt(userId: number, tap: string, at: Clock = new Date()): void {
  const row = byTap(userId, tap), db = getDb();
  if (!row) return;
  unboughtOnWalk(userId, row.show_id, row.walk, () => tx(() => {
    lookOn(row);
    if (row.hold) holdAsBefore(userId, row.hold);
    db.prepare("DELETE FROM bought WHERE id = ?").run(row.id);
    dropSoldOf(userId, tap, row.card_id);
    // What they put into My cards for it goes too, unless they have done something with it, or its vendor handed it to them.
    if (row.card_id !== null && isAsAdded(userId, row.card_id, row.copies) && !db.prepare("SELECT 1 FROM handovers WHERE new_card_id = ? AND status = 'done'").get(row.card_id)) deleteCard(userId, row.card_id);
    // Another copy of it may have been bought as well: then they still have the number.
    const other = db.prepare("SELECT id, whom FROM bought WHERE user_id = ? AND show_card_id = ? ORDER BY whom <> '' LIMIT 1").get(userId, row.show_card_id) as { id: number; whom: string } | undefined;
    if (other && !other.whom && row.ticked) db.prepare("UPDATE bought SET ticked = ? WHERE id = ?").run(row.ticked, other.id);
    else for (const [set, slot] of ticksOf(row.ticked)) if (db.prepare("SELECT 1 FROM set_chases WHERE id = ? AND user_id = ?").get(set, userId)) tickSlot(userId, set, slot, false);
    if (other) return;
    db.prepare("DELETE FROM walk_cards WHERE user_id = ? AND show_card_id = ? AND saved_at IS NULL").run(userId, row.show_card_id);
    db.prepare("UPDATE walk_cards SET done_at = NULL WHERE user_id = ? AND show_card_id = ?").run(userId, row.show_card_id);
  }), at);
}
/** "Still looking for another?" Yes: the card is bought, and the want goes on as it was. */
export function wantAnother(userId: number, tap: string): void {
  const row = byTap(userId, tap);
  if (!row?.took) return;
  tx(() => { lookOn(row); getDb().prepare("UPDATE bought SET took = '', facts = CASE facts WHEN '' THEN '' ELSE json_remove(facts, '$.also') END WHERE id = ?").run(row.id); });
}
