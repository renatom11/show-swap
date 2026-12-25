// "Find it in the box": what a vendor said about their boxes, and where their cards therefore are. The working out is src/lib/boxes and
// runs on the vendor's phone too. Kept here is only what they said, in one row for each vendor: no card has a place written down, so a
// sale or a new card moves the others without anything being written. Nobody but the vendor reads any of it, except buyerPlace().
import { layOut, type Layout } from "@/lib/boxes/layout";
import { applyOp, buyerLine, cleanBoxes, type BoxOp } from "@/lib/boxes/plan";
import type { Box, BoxCard, Place } from "@/lib/boxes/types";
import { getDb, kept } from "@/lib/db";
import { cardTitle } from "@/lib/format";
import type { CaseEntry } from "@/lib/types";
import { getCase } from "./case";
import { lotTags } from "./lot-guard";
import { caseValues } from "./market";
import { assertActive } from "./standing";
import { nowIso, tx } from "./util";

export interface BoxPlan { boxes: Box[]; /** When it was last written, "" = never. */ at: string }

/** The vendor's own boxes, for whichever show. */
export function myBoxes(userId: number): BoxPlan {
  const row = getDb().prepare("SELECT boxes, updated_at FROM box_plans WHERE user_id = ?").get(userId) as { boxes: string; updated_at: string } | undefined;
  if (!row) return { boxes: [], at: "" };
  try {
    return { boxes: cleanBoxes(JSON.parse(row.boxes)), at: row.updated_at };
  } catch {
    return { boxes: [], at: row.updated_at };
  }
}

/** What they did on their phone, in that order. The same thing twice is the same as once. */
export function changeBoxes(userId: number, ops: readonly BoxOp[]): BoxPlan {
  assertActive(userId);
  return tx(() => {
    const old = myBoxes(userId);
    const boxes = cleanBoxes(ops.reduce(applyOp, old.boxes));
    if (JSON.stringify(boxes) === JSON.stringify(old.boxes)) return old;
    const at = nowIso();
    getDb().prepare("INSERT INTO box_plans (user_id, boxes, updated_at) VALUES (?, ?, ?) ON CONFLICT (user_id) DO UPDATE SET boxes = excluded.boxes, updated_at = excluded.updated_at").run(userId, JSON.stringify(boxes), at);
    return { boxes, at };
  });
}

/** Every card of a case, as far as it matters for where it lies. Not somebody else's (./lent): those are in no box of the vendor's. */
export function boxCards(showVendorId: number): BoxCard[] {
  const rows = getCase(showVendorId).filter((e) => !e.lent).sort((a, b) => a.show_card_id - b.show_card_id).map(({ show_card_id, id, name, category, set_name, card_number, year, grader, grade, quantity, location, status }) =>
    ({ show_card_id, card_id: id, name, category, set_name, card_number, year, grader, grade, quantity, location, status }));
  const lots = lotTags(rows.map((r) => r.show_card_id)), values = caseValues(showVendorId, rows);
  return rows.map((r) => ({ ...r, cents: values[r.card_id]?.cents ?? null, lot: lots.has(r.show_card_id) }));
}

/** Vendor only: where their cards are at one show. Null when they have not said anything about boxes, or have no case there. */
export function boxesAt(userId: number, showId: number): Layout | null {
  const { boxes } = myBoxes(userId);
  if (!boxes.length) return null;
  const reg = getDb().prepare("SELECT id FROM show_vendors WHERE user_id = ? AND show_id = ?").get(userId, showId) as { id: number } | undefined;
  return reg ? layOut(boxes, boxCards(reg.id)) : null;
}

/** One card to fetch: what it is, and where. */
export interface PullItem { card_id: number; title: string; place: Place }
export interface BoxPull { items: PullItem[]; /** In none of the boxes, and why. */ rest: { title: string; why: string }[] }
/** Vendor only: several cards in the order in which they lie, for one pass through the boxes. Null when there is nothing to fetch from a box. */
export function pullAt(userId: number, showId: number, showCardIds: readonly number[], read = boxesAt(userId, showId)): BoxPull | null {
  const pull = showCardIds.length ? read?.pull(showCardIds) : undefined;
  // What is kept aside already is not fetched again.
  const found = pull?.found.filter((f) => !f.place.aside);
  if (!pull || !found?.length) return null;
  const rest = [...pull.found.filter((f) => f.place.aside).map(({ card }) => ({ card, why: "Kept aside already" })), ...pull.rest];
  return { items: found.map(({ card, place }) => ({ card_id: card.card_id, title: cardTitle(card), place })), rest: rest.map(({ card, why }) => ({ title: cardTitle(card), why })) };
}

/** Public: "Ask for the white box, row 2", or "". Only from a box the vendor has switched it on for; the rest of the rules is buyerLine(). */
export const buyerPlace = (e: InBox): string => buyerPlaces([e]).get(e.show_card_id) ?? "";
type InBox = Pick<CaseEntry, "id" | "vendor_id" | "show_card_id" | "show_vendor_id" | "location" | "status" | "grader" | "grade" | "intent">;
/** The same for cards of several tables, with each case looked at once. Without those that have no such line. */
export function buyerPlaces(entries: readonly InBox[]): Map<number, string> {
  const out = new Map<number, string>(), may = entries.filter((e) => e.location === "on_floor" && e.status === "available" && !e.grader && !e.grade && e.intent !== "pc");
  if (!may.length) return out;
  // Reading a whole case for a card page is for the few who asked for it.
  const tells = new Set(kept<{ user_id: number }>("SELECT user_id FROM box_plans WHERE instr(boxes, '\"tell\":true') > 0").map((r) => r.user_id));
  for (const [reg, some] of Map.groupBy(may.filter((e) => tells.has(e.vendor_id)), (e) => e.show_vendor_id)) {
    const { boxes } = myBoxes(some[0].vendor_id), cards = boxCards(reg), layout = layOut(boxes, cards);
    for (const e of some) {
      const card = cards.find((c) => c.show_card_id === e.show_card_id), place = card && layout.where(card.show_card_id), box = place && boxes.find((b) => b.key === place.box);
      const line = card && box ? buyerLine(box, card, place) : "";
      if (line) out.set(e.show_card_id, line);
    }
  }
  return out;
}
