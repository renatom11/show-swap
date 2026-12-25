// The end of an absence (./away): written down once, and whoever asked to hear of it is told. On its own because a sale or a stamp
// ends one too, and those are deep inside the rest of the data layer.
import { getDb } from "@/lib/db";
import { showToday } from "@/lib/format";
import { notify } from "./notifications";
import { anyRinger, ring } from "./ring";

export interface BreakRow {
  id: number; show_vendor_id: number; day: string; started_at: string; back_at: string; ended_at: string | null;
  ended_by: "" | "tap" | "table" | "time"; stand_in: string; last_tap: string; read_at: string | null; demo: number; by_organizer: number;
}

/** by_organizer of "Done for today": the vendor said it, and it is no break (./away). */
export const DONE = 3;

/** Finishing up a sale with one foot in the aisle is not being back. */
const LEAVING_MS = 60_000;

/** Tells everybody who asked, or with `before` those whose time has come, and does not tell them again. */
export function tellWaiting(row: Pick<BreakRow, "id" | "show_vendor_id">, sure: boolean, before = "9999"): void {
  const db = getDb();
  const at = db
    .prepare("SELECT u.name AS vendor, sv.booth AS booth, s.slug AS slug FROM show_vendors sv JOIN users u ON u.id = sv.user_id JOIN shows s ON s.id = sv.show_id WHERE sv.id = ?")
    .get(row.show_vendor_id) as { vendor: string; booth: string; slug: string };
  const waiting = db.prepare("SELECT user_id AS id, remind_at AS due FROM booth_break_people WHERE break_id = ? AND remind_at <= ?").all(row.id, before) as { id: number; due: string }[];
  db.prepare("UPDATE booth_break_people SET remind_at = NULL WHERE break_id = ? AND remind_at <= ?").run(row.id, before);
  const where = at.booth ? ` at booth ${at.booth}` : "";
  for (const p of waiting) {
    notify(p.id, {
      kind: "away", dedupeKey: `away:${row.id}:back:${p.due}`, href: `/shows/${at.slug}/vendors/${row.show_vendor_id}`,
      text: sure ? `${at.vendor} is back${where}.` : `${at.vendor} said they would be back${where} about now.`,
    });
  }
}

/** `hush`: the show has closed for the day, so nobody is sent anywhere. */
export function endRow(row: BreakRow, by: Exclude<BreakRow["ended_by"], "">, endedAt: string, hush = false): void {
  const db = getDb();
  const done = db.prepare("UPDATE booth_breaks SET ended_at = ?, ended_by = ? WHERE id = ? AND ended_at IS NULL").run(endedAt, by, row.id).changes;
  if (!done) return;
  if (hush) db.prepare("UPDATE booth_break_people SET remind_at = NULL WHERE break_id = ?").run(row.id);
  else tellWaiting(row, by !== "time");
  // Whoever became first with a number meanwhile was not rung: there was nobody to walk to (./ring-now).
  if (hush || !anyRinger()) return;
  const first = db.prepare("SELECT id, user_id FROM line_places WHERE show_vendor_id = ? AND state = 'waiting' ORDER BY pos LIMIT 1").get(row.show_vendor_id) as { id: number; user_id: number } | undefined;
  if (first) ring(first.user_id, `line:${first.id}`, "line", first.id);
}

/** Something happened at this card's table that takes the vendor to do: they are back, whether or not they said so. `at`: when it was tapped. */
export function backAtTable(showCardId: number, at: string | Date = new Date()): void {
  const row = getDb()
    .prepare("SELECT b.*, s.timezone AS timezone FROM booth_breaks b JOIN show_cards sc ON sc.show_vendor_id = b.show_vendor_id JOIN show_vendors sv ON sv.id = b.show_vendor_id JOIN shows s ON s.id = sv.show_id WHERE sc.id = ? AND (b.ended_at IS NULL OR b.demo = 1) ORDER BY b.ended_at IS NULL DESC, b.demo LIMIT 1")
    .get(showCardId) as (BreakRow & { timezone: string }) | undefined;
  // Whoever is done for today still writes down at home what was sold.
  if (!row || row.by_organizer === DONE) return;
  const ms = new Date(at).getTime();
  const when = new Date(ms).toISOString();
  if (row.demo) {
    // Its times are not written down; for this vendor the example is over for today.
    const day = showToday(row.timezone, when);
    if (row.ended_at && row.day === day) return;
    getDb().prepare("UPDATE booth_breaks SET day = ?, started_at = ?, back_at = ?, ended_at = NULL WHERE id = ?").run(day, new Date(ms - LEAVING_MS).toISOString(), when, row.id);
  } else if (ms < Date.parse(row.started_at) + LEAVING_MS || when >= row.back_at) return;
  endRow(row, "table", when);
}
