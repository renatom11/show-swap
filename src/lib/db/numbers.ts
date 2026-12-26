// SQLite gives the number of a deleted highest row to the next new one. What names a row without a foreign key (JSON lists, links in messages
// and alerts, notes and saved copies on phones) would then mean the new one: a card nobody ticked stood on a sell list. So a row of these
// tables gets a number that none had before. The triggers in ./schema.ts write down the highest that is gone, by whatever way it goes.
import { getDb } from "@/lib/db";
import type { NUMBERED } from "./schema";

export const highestGone = (what: string): string => `COALESCE((SELECT top FROM numbers_used WHERE what = '${what}'), 0)`;
/** For the next new row. Whoever writes many in one transaction asks once and counts on from there. Say it in the INSERT: a test reads them all. */
export const nextNumber = (table: Exclude<(typeof NUMBERED)[number], "show_cards">): number =>
  (getDb().prepare(`SELECT MAX(COALESCE((SELECT MAX(id) FROM ${table}), 0), ${highestGone(table)}) + 1 AS id`).get() as { id: number }).id;
