// "Same show, next date": the organizer's new show from one they ran before, for the price of one date. The hall comes along: its words, its
// place, its map, its door times. Nothing of the people does: no table is signed up, no card, hold, number or complaint is there.
import { getDb } from "@/lib/db";
import { type Clock, showToday } from "@/lib/format";
import type { Show } from "@/lib/types";
import { NotAllowedError, NotFoundError, ValidationError } from "./errors";
import { getShowHours, setShowHours } from "./hours";
import { createShow, getShow, movedEnd } from "./shows";
import { assertActive, closedTo } from "./standing";
import { nowIso, tx } from "./util";

/** The organizer's own shows, the latest first, to make the next one from. */
export function myShowsToRepeat(userId: number, most = 3): Show[] {
  return getDb().prepare("SELECT * FROM shows WHERE organizer_id = ? AND removed_at = '' ORDER BY starts_on DESC, id DESC LIMIT ?").all(userId, most) as Show[];
}

export function repeatShow(userId: number, showId: number, starts_on: string, name = "", at: Clock = new Date(), mine = false): Show {
  assertActive(userId);
  const show = getShow(showId);
  if (!show) throw new NotFoundError("That show is no longer listed");
  if (show.organizer_id !== userId) throw new NotAllowedError("Only the organizer can list this show again");
  const first = starts_on.trim(), called = name.trim() || show.name;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(first) || Number.isNaN(Date.parse(first))) throw new ValidationError("Pick the first day");
  if (first < showToday(show.timezone, at)) throw new ValidationError("That day is over. Pick the next one");
  return tx(() => {
    if (getDb().prepare("SELECT 1 FROM shows WHERE organizer_id = ? AND name = ? AND starts_on = ? AND removed_at = ''").get(userId, called, first)) throw new ValidationError(`You have listed ${called} for that day already`);
    const next = createShow(userId, {
      name: called, starts_on: first, ends_on: movedEnd(show, first), venue: show.venue, city: show.city, region: show.region, description: show.description, timezone: show.timezone,
      table_count: show.table_count, address: show.address, entry: show.entry, entry_child: show.entry_child, help_desk: show.help_desk, parking: show.parking,
    }, mine);
    setShowHours(userId, next.id, getShowHours(show));
    getDb().prepare("INSERT INTO show_maps (show_id, layout, updated_at) SELECT ?, layout, ? FROM show_maps WHERE show_id = ?").run(next.id, nowIso(), show.id);
    getDb().prepare("UPDATE shows SET from_show = ? WHERE id = ?").run(show.id, next.id);
    return getShow(next.id)!;
  });
}

/** Who had a table at the show this one was made from and has none here yet, with the booth they had. For the organizer to write to: nobody is asked by itself. */
export function lastVendors(userId: number, show: Show): { from: Show; vendors: { user_id: number; name: string; booth: string }[] } | null {
  const from = show.organizer_id === userId && show.from_show ? getShow(show.from_show) : null;
  if (!from || from.organizer_id !== userId) return null;
  const closed = closedTo(userId);
  const rows = getDb().prepare(
    `SELECT sv.user_id, u.name, sv.booth FROM show_vendors sv JOIN users u ON u.id = sv.user_id WHERE sv.show_id = ? AND sv.removed_at = '' AND sv.user_id <> ?
       AND NOT EXISTS (SELECT 1 FROM show_vendors n WHERE n.show_id = ? AND n.user_id = sv.user_id) AND NOT EXISTS (SELECT 1 FROM invite_optouts o WHERE o.user_id = sv.user_id)`,
  ).all(from.id, userId, show.id) as { user_id: number; name: string; booth: string }[];
  const order = new Intl.Collator("en", { numeric: true }).compare;
  return { from, vendors: rows.filter((v) => !closed.has(v.user_id)).sort((a, b) => order(a.booth, b.booth) || a.user_id - b.user_id) };
}
