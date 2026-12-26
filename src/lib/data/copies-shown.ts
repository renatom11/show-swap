// How many copies of a card a vendor has is their business: the public pages say "More than one", and the number only at a table whose vendor
// switched "Show how many" on. What counts is the copies that can be had: of eight with one on hold, seven. That one is held, nobody is told.
// The vendor and whoever helps them read the number itself, on their own pages.
import { getDb } from "@/lib/db";
import type { CaseEntry } from "@/lib/types";
import { assertActive } from "./standing";
import { updateRegistration } from "./vendors";
import { shownSql } from "./part";

/** Several can be had. `n`: how many, where the vendor says it. */
export interface CopiesShown { n: number | null }

/** Of these entries, the ones with more than one copy to be had. */
export function copiesShown(entries: readonly Pick<CaseEntry, "show_card_id" | "quantity" | "lent">[]): Map<number, CopiesShown> {
  const several = entries.filter((e) => e.quantity > 1 && !e.lent).map((e) => e.show_card_id);
  if (!several.length) return new Map();
  const rows = getDb().prepare(
    `SELECT sc.id AS id, sv.show_copies AS says, ${shownSql()} - sc.held - (SELECT COALESCE(SUM(r.copies), 0) FROM reservations r WHERE r.show_card_id = sc.id AND r.status = 'confirmed') AS free
     FROM json_each(?) j CROSS JOIN show_cards sc ON sc.id = j.value JOIN cards c ON c.id = sc.card_id JOIN show_vendors sv ON sv.id = sc.show_vendor_id`,
  ).all(JSON.stringify(several)) as { id: number; says: number; free: number }[];
  return new Map(rows.filter((r) => r.free > 1).map((r) => [r.id, { n: r.says ? r.free : null }]));
}
/** What a visitor reads of it, on a card's page and in results. */
export const copiesSay = (s: CopiesShown | undefined): string | undefined => s && (s.n === null ? "More than one" : `${s.n} copies`);
/** The same for something that counts copies: 2 stands for "more than one", and no number of the vendor's is in it. */
export function counted(e: Pick<CaseEntry, "show_card_id">, shown: ReadonlyMap<number, CopiesShown>): { quantity: number; more?: true } {
  const s = shown.get(e.show_card_id);
  return !s ? { quantity: 1 } : s.n === null ? { quantity: 2, more: true } : { quantity: s.n };
}

/** Vendor only: "Show how many", for their case at this show. */
export function setShowCopies(userId: number, showVendorId: number, on: boolean): void {
  assertActive(userId);
  // Checks whose it is.
  updateRegistration(userId, showVendorId, {});
  getDb().prepare("UPDATE show_vendors SET show_copies = ? WHERE id = ? AND show_copies <> ?").run(Number(on), showVendorId, Number(on));
}
