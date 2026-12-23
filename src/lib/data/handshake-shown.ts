// Who is showing whom what right now (./handshake). Apart from it so ./trades can ask without a cycle.
import { getDb } from "@/lib/db";
import { showPhase, type Clock } from "@/lib/format";
import type { Show } from "@/lib/types";

export interface TableRow {
  id: number; show_vendor_id: number; visitor_id: number; started_at: string; expires_at: string;
  vendor_id: number; show_id: number;
}

export function msAt(at: Clock): number {
  const t = at instanceof Date ? at.getTime() : Date.parse(at);
  return Number.isNaN(t) ? Date.now() : t;
}

/** Lists that are being shown at this moment: not run out, at a show that is not over. `where` is about h or sv. */
export function openTables(where: string, params: readonly (number | string)[], at: Clock = new Date()): TableRow[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT h.*, sv.user_id AS vendor_id, sv.show_id AS show_id FROM handshakes h JOIN show_vendors sv ON sv.id = h.show_vendor_id
       WHERE h.expires_at > ? AND ${where} ORDER BY h.id`,
    )
    .all(new Date(msAt(at)).toISOString(), ...params) as TableRow[];
  return rows.filter((r) => showPhase(db.prepare("SELECT * FROM shows WHERE id = ?").get(r.show_id) as Show, at) !== "past");
}

/** The list if this user is one of its two people and it is still being shown. */
export function openTable(userId: number, tableId: number, at?: Clock): TableRow | null {
  return openTables("h.id = ? AND (h.visitor_id = ? OR sv.user_id = ?)", [tableId, userId, userId], at)[0] ?? null;
}

/** The visitor's own cards this vendor may see at this moment. A card they have since given away or made personal is not one. */
export function cardsShownTo(vendorId: number, visitorId: number, showId: number, at?: Clock): number[] {
  const [t] = openTables("h.visitor_id = ? AND sv.user_id = ? AND sv.show_id = ?", [visitorId, vendorId, showId], at);
  if (!t) return [];
  return (
    getDb()
      .prepare(
        `SELECT k.card_id AS id FROM handshake_cards k JOIN cards c ON c.id = k.card_id
         WHERE k.handshake_id = ? AND k.show_card_id IS NULL AND c.owner_id = ? AND c.intent <> 'pc' ORDER BY k.rowid`,
      )
      .all(t.id, visitorId) as { id: number }[]
  ).map((r) => r.id);
}
