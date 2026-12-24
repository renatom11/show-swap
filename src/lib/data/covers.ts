// Which slabs of a case have their label covered (show_vendors.covers), as it is stored. The rules are in ./guess; this is apart so that ./leaving
// can take out a card that goes without a circle of imports.
import { getDb } from "@/lib/db";
import { KEY } from "@/lib/guess/kept";

export interface Cover {
  show_card_id: number;
  /** Both, because the number of a card that is gone is given to the next one. */
  card_id: number;
  /** Stands for the slab in every address, answer and phone: it says nothing about the card. The same again when it is covered a second time. */
  key: string;
  /** False: the vendor has ended it. It stays, so that a guess that was on its way still gets its answer, and nobody guesses twice. */
  on: boolean;
}
export function readCovers(json: string | undefined): Cover[] {
  if (!json) return [];
  try {
    return (JSON.parse(json) as [number, number, string, number][]).flatMap(([show_card_id, card_id, key, on]) => (KEY.test(key) ? [{ show_card_id, card_id, key, on: on === 1 }] : []));
  } catch { return []; }
}
export function writeCovers(showVendorId: number, covers: readonly Cover[]): void {
  getDb().prepare("UPDATE show_vendors SET covers = ? WHERE id = ?").run(covers.length ? JSON.stringify(covers.map((c) => [c.show_card_id, c.card_id, c.key, Number(c.on)])) : "", showVendorId);
}
/** These entries are about to be deleted. */
export function leavingCovers(showVendorId: number, covers: string, gone: ReadonlySet<number>): void {
  const all = readCovers(covers), left = all.filter((c) => !gone.has(c.show_card_id));
  if (left.length !== all.length) writeCovers(showVendorId, left);
}
