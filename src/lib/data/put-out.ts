// "Put it out": a card somebody with a table got at the show, one tap from the place where the deal finished (a scanned code, a trade,
// a loop, a hold, two binders). Only offered, never done by itself: they may want to keep it. The card goes in through addCardsToCase,
// which tells the people who want it. Only ever about the acting user's own table.
import { getDb } from "@/lib/db";
import { showPhase, type Clock } from "@/lib/format";
import type { CardLocation, Show } from "@/lib/types";
import { showTodaySql } from "./util";

export interface PutOutPlace {
  show_id: number; show_name: string; slug: string;
  /** Where it is in their case at that show already. Null: not in it. "gone": sold there since. */
  out: CardLocation | "gone" | null;
  /** They marked it as not for sale, and putting it out does not change that. */
  pc: boolean;
}
type Table = Pick<Show, "id" | "name" | "slug" | "starts_on" | "ends_on" | "timezone"> & { reg: number };

/** Where these cards of theirs could go. By card: `deal` cards are not in their collection yet, so the show they were got at comes along. */
export function putOutPlaces(userId: number, cardIds: readonly number[], notYet: readonly { deal: string; show_id: number | null }[] = [], at: Clock = new Date()): { cards: Map<number, PutOutPlace>; deals: Map<string, PutOutPlace> } {
  const cards = new Map<number, PutOutPlace>(), deals = new Map<string, PutOutPlace>(), none = { cards, deals };
  if (!cardIds.length && !notYet.length) return none;
  const db = getDb(), today = showTodaySql(at);
  const tables = new Map(
    (db.prepare(
      `SELECT s.id, s.name, s.slug, s.starts_on, s.ends_on, s.timezone, sv.id AS reg FROM show_vendors sv JOIN shows s ON s.id = sv.show_id
       WHERE sv.user_id = ? AND sv.removed_at = '' AND s.removed_at = '' AND s.ends_on >= ${today.sql}`,
    ).all(userId, ...today.params) as Table[]).filter((t) => showPhase(t, at) !== "past").map((t) => [t.id, t]),
  );
  if (!tables.size) return none;
  const place = (t: Table, out: PutOutPlace["out"], pc: boolean): PutOutPlace => ({ show_id: t.id, show_name: t.name, slug: t.slug, out, pc });
  for (const d of notYet) {
    const t = d.show_id !== null && tables.get(d.show_id);
    if (t) deals.set(d.deal, place(t, null, false));
  }
  if (!cardIds.length) return none;
  const ids = JSON.stringify(cardIds);
  // The last time it changed hands is the one that brought it here.
  const got = db.prepare(
    `SELECT h.new_card_id AS card, h.show_id AS show, c.intent FROM handovers h JOIN cards c ON c.id = h.new_card_id
     WHERE h.new_card_id IN (SELECT value FROM json_each(?)) AND h.to_id = ? AND h.status = 'done' AND c.owner_id = ? ORDER BY h.id`,
  ).all(ids, userId, userId) as { card: number; show: number | null; intent: string }[];
  const inCase = new Map(
    (db.prepare("SELECT card_id, show_vendor_id AS reg, location, status FROM show_cards WHERE card_id IN (SELECT value FROM json_each(?))").all(ids) as { card_id: number; reg: number; location: CardLocation; status: string }[])
      .map((r) => [`${r.reg} ${r.card_id}`, r.status === "sold" || r.status === "traded" ? "gone" as const : r.location]),
  );
  for (const g of got) {
    const t = g.show !== null && tables.get(g.show);
    if (t) cards.set(g.card, place(t, inCase.get(`${t.reg} ${g.card}`) ?? null, g.intent === "pc"));
    else cards.delete(g.card);
  }
  return none;
}
