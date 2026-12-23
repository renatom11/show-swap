// Photos that the site's owner took down stay down. On its own, so that ./cards can use it without ./reports and all it needs.
import { getDb } from "@/lib/db";

/** Blank the photos of this person that were taken down. Called after every write that can bring an address back, imports above all. */
export function dropPhotos(ownerId: number): void {
  const db = getDb();
  const urls = db.prepare("SELECT DISTINCT json_extract(original, '$.url') AS url FROM taken_down WHERE about_id = ? AND kind = 'photo'").all(ownerId) as { url: string }[];
  for (const { url } of urls) {
    db.prepare("UPDATE cards SET image_url = '' WHERE owner_id = ? AND image_url = ?").run(ownerId, url);
    db.prepare("UPDATE trade_cards SET image_url = '' WHERE image_url = ? AND trade_id IN (SELECT id FROM trades WHERE attendee_id = ? OR vendor_id = ?)").run(url, ownerId, ownerId);
  }
}
