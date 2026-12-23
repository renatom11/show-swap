// How many vendors had a case at a show: what tells a small show from a bigger one in a card's passport (./passport). Once the show
// has ended that is history. It is written down before anything can leave a case of it, so a vendor who withdraws or tidies up
// afterwards does not make it a smaller show.
import { getDb } from "@/lib/db";
import { showPhase } from "@/lib/format";
import type { Show } from "@/lib/types";

/** Vendors with something in their case, by show. Cards added after a show was over do not count. */
export function vendorsAt(showIds: readonly (number | null)[]): Map<number, number> {
  const rows = getDb()
    .prepare(
      `SELECT s.id AS id, COALESCE((SELECT z.vendors FROM show_sizes z WHERE z.show_id = s.id), (SELECT COUNT(*) FROM show_vendors sv WHERE sv.show_id = s.id
         AND EXISTS (SELECT 1 FROM show_cards sc WHERE sc.show_vendor_id = sv.id AND (sc.added_at = '' OR substr(sc.added_at, 1, 10) <= date(s.ends_on, '+1 day'))))) AS n
       FROM shows s WHERE s.id IN (SELECT value FROM json_each(?))`,
    )
    .all(JSON.stringify([...new Set(showIds.filter((id) => id !== null))])) as { id: number; n: number }[];
  return new Map(rows.map((r) => [r.id, r.n]));
}

/** These entries are about to leave their cases: the shows among theirs that are over keep the size they had. */
export function freezeShowSizes(showCardIds: readonly number[]): void {
  const db = getDb();
  const shows = db
    .prepare(
      `SELECT s.id, s.starts_on, s.ends_on, s.timezone FROM shows s WHERE NOT EXISTS (SELECT 1 FROM show_sizes z WHERE z.show_id = s.id)
         AND s.id IN (SELECT sv.show_id FROM show_cards sc JOIN show_vendors sv ON sv.id = sc.show_vendor_id WHERE sc.id IN (SELECT value FROM json_each(?)))`,
    )
    .all(JSON.stringify(showCardIds)) as Pick<Show, "id" | "starts_on" | "ends_on" | "timezone">[];
  const over = shows.filter((s) => showPhase(s) === "past").map((s) => s.id);
  const put = db.prepare("INSERT OR IGNORE INTO show_sizes (show_id, vendors) VALUES (?, ?)");
  for (const [id, n] of vendorsAt(over)) put.run(id, n);
}
