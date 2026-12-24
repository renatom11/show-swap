// "Two behind the table": Sam helps at Vintage Vault's table while the vendor walks the hall. The card Sam moved is where Sam's line says, so
// nothing in the case changes for it. Written rows: 4 for the helper and 3 for the line.
import type { Show } from "@/lib/types";
import { getDb } from "@/lib/db";
import { getRegistration } from "@/lib/data";
import { nowIso } from "@/lib/format";
import { day, LIVE_SHOW, type Demo } from "./kit";

export function helped(d: Demo): void {
  d.step(() => {
    const reg = getRegistration(d.user("vintage"), d.live.id), sam = d.user("sam"), now = nowIso();
    if (!reg || d.db.prepare("SELECT 1 FROM table_helpers WHERE show_vendor_id = ?").get(reg.id)) return;
    d.db.prepare("INSERT INTO table_helpers (show_vendor_id, helper_id, last_day, since) VALUES (?, ?, ?, ?)").run(reg.id, sam, d.live.ends_on, now);
    const card = d.db.prepare("SELECT sc.id AS id, c.name AS name FROM show_cards sc JOIN cards c ON c.id = sc.card_id WHERE sc.show_vendor_id = ? AND sc.location = 'on_floor' AND sc.status = 'available' ORDER BY sc.id LIMIT 1").get(reg.id) as { id: number; name: string } | undefined;
    if (card) d.db.prepare("INSERT INTO table_helped (show_vendor_id, by_id, show_card_id, title, did, at, saved_at) VALUES (?, ?, ?, ?, 'floor', ?, ?)").run(reg.id, sam, card.id, card.name, now, now);
  });
}
/** The show moves on, and whoever still helps there with it. */
export function rollHelped(live: Show): void {
  getDb().prepare("UPDATE table_helpers SET last_day = ? WHERE last_day <> '' AND show_vendor_id IN (SELECT id FROM show_vendors WHERE show_id = ?)").run(day(LIVE_SHOW.end), live.id);
}
