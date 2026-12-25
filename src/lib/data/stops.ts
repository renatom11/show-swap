// After "Take off this show" the name and the booth number of that table are closed at that show, or it would be back in a minute with a new
// account. They stay closed until the organizer lets the table back or frees them (./organizer.ts). A row of its own and not the table's: the
// account can get another name, or be deleted. Then the name goes, and what is left of it is a hash.
import { createHash } from "node:crypto";
import { getDb } from "@/lib/db";
import type { Clock } from "@/lib/format";
import { isNoBooth } from "@/lib/floormap";
import { ownLetters, vendorKey } from "@/lib/look-alike";
import { sameBooth } from "@/lib/paper-list";
import { ClosedHereError } from "./errors";

/** As long as the organizer's paper list, and swept with it. */
export const STOP_KEPT_DAYS = 60;
export interface Stop { id: number; show_vendor_id: number; name: string; booth: string; at: string }
const hashKey = (showId: number, key: string) => createHash("sha256").update(`${showId}:${key}`).digest("hex").slice(0, 24);
const hashOf = (showId: number, name: string) => { const key = vendorKey(name); return key && hashKey(showId, key); };

const LETTERS = "abcdefghijklmnopqrstuvwxyz";
/**
 * This name, its words in another order, and what one letter more, less or other makes of it: "Rudy Rude" and "Rude Rudi" are Rude Rudy again. Only
 * hashes can be compared, because the name goes with the account. Not one letter in a short name, so that Dan is not Don, and never a figure.
 */
function likeIt(showId: number, name: string): string[] {
  const words = name.trim().split(/\s+/), key = vendorKey(name), out = new Set([key]);
  const turn = (done: string[], left: string[]): void => { if (!left.length) out.add(vendorKey(done.join(" "))); else left.forEach((w, i) => turn([...done, w], left.filter((_, k) => k !== i))); };
  if (words.length <= 4) turn([], words);
  // "RudyRude", in one word.
  for (let i = 1; i < key.length; i++) out.add(key.slice(i) + key.slice(0, i));
  if (ownLetters(name) >= 6) for (let i = 0; i <= key.length; i++) {
    const letter = /[a-z]/.test(key[i] ?? "");
    if (letter) out.add(key.slice(0, i) + key.slice(i + 1));
    for (const l of LETTERS) { out.add(key.slice(0, i) + l + key.slice(i)); if (letter) out.add(key.slice(0, i) + l + key.slice(i + 1)); }
  }
  return [...out].filter(Boolean).map((k) => hashKey(showId, k));
}

/** Called by takeOff, after its own check. */
export function closeName(reg: { id: number; show_id: number; name: string; booth: string }, when: string): void {
  openName(reg.id);
  getDb().prepare("INSERT INTO table_stops (show_id, show_vendor_id, name, name_hash, booth, at) VALUES (?, ?, ?, ?, ?, ?)").run(reg.show_id, reg.id, reg.name, hashOf(reg.show_id, reg.name), isNoBooth(reg.booth) ? "" : reg.booth.trim(), when);
}
/** Called by letBack, after its own check. */
export function openName(showVendorId: number): void {
  getDb().prepare("DELETE FROM table_stops WHERE show_vendor_id = ?").run(showVendorId);
}
export const stopsAt = (showId: number): Stop[] => getDb().prepare("SELECT id, show_vendor_id, name, booth, at FROM table_stops WHERE show_id = ? ORDER BY at DESC, id DESC").all(showId) as Stop[];

/** Called by ./invited in its transaction: the organizer gave this number to somebody else, so it is not closed any more. The name is. */
export function openBooth(showId: number, booth: string): void {
  for (const s of stopsAt(showId)) if (s.booth && sameBooth(s.booth, booth)) getDb().prepare("UPDATE table_stops SET booth = '' WHERE id = ?").run(s.id);
}

/** Before a table gets this name or number at this show. `own`: their own table there, if they have one. */
export function assertOpenHere(show: { id: number; name: string; organizer_id: number }, userId: number, want: { name?: string; booth?: string }, own = 0): void {
  if (userId === show.organizer_id) return;
  const rows = getDb().prepare("SELECT name_hash, booth FROM table_stops WHERE show_id = ? AND show_vendor_id <> ?").all(show.id, own) as { name_hash: string; booth: string }[];
  if (!rows.length) return;
  const names = want.name === undefined ? [] : likeIt(show.id, want.name), booth = want.booth ?? "";
  if (rows.some((r) => r.name_hash && names.includes(r.name_hash))) throw new ClosedHereError("name", `The organizer of ${show.name} has closed this name at the show. If it is yours, write to them: they can free it with one tap.`, show.id);
  if (rows.some((r) => sameBooth(r.booth, booth))) throw new ClosedHereError("booth", `The organizer of ${show.name} has closed booth ${booth.trim()} for now. Leave the number empty, or write to them: they can free it with one tap.`, show.id);
}

/** Of shows that are over for a while. */
export function sweepStops(at: Clock = new Date()): void {
  const day = new Date((at instanceof Date ? at : new Date(at)).getTime() - STOP_KEPT_DAYS * 86_400_000).toISOString().slice(0, 10);
  getDb().prepare("DELETE FROM table_stops WHERE show_id IN (SELECT id FROM shows WHERE ends_on < ?)").run(day);
}
