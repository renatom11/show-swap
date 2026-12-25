// The organizer's own list of who has which table, pasted once and laid next to who has signed up. The people on it were never asked, so:
// - Only the organizer who wrote it can read it. No other page, picture, count, search or alert reads this table, and nobody is told.
// - Booth and name, nothing else: phone numbers and emails that come along with the paste are left out (src/lib/paper-list).
// - It can be deleted at any time, goes with the account, and goes by itself PAPER_KEPT_DAYS after the show.
import { getDb } from "@/lib/db";
import type { Clock } from "@/lib/format";
import { sameVendorName } from "@/lib/look-alike";
import { comparePaper, readPaper, sameBooth, writePaper, type Compared, type OnSite, type PaperLine } from "@/lib/paper-list";
import { plainText } from "@/lib/plain-text";
import type { Show } from "@/lib/types";
import { NotAllowedError, NotFoundError, ValidationError } from "./errors";
import { openCases } from "./sheets";
import { getShow } from "./shows";
import { stopsAt } from "./stops";
import { assertActive } from "./standing";
import { nowIso } from "./util";

export const PAPER_KEPT_DAYS = 60;
export const MAX_PAPER_LINES = 500;
const MAX_NAME = 120, MAX_TEXT = 40_000;

function ownShow(userId: number, showId: number): Show {
  const show = getShow(showId);
  if (!show) throw new NotFoundError("That show is no longer listed");
  if (show.organizer_id !== userId) throw new NotAllowedError("Only the organizer of this show can do that");
  return show;
}
const linesOf = (userId: number, showId: number): PaperLine[] => rowOf(userId, showId) ?? [];
/** Null: there is no row. An empty list: they did not want the one of last time. */
const rowOf = (userId: number, showId: number): PaperLine[] | null => {
  const row = getDb().prepare("SELECT lines FROM paper_lists WHERE show_id = ? AND user_id = ?").get(showId, userId) as { lines: string } | undefined;
  return row ? (JSON.parse(row.lines) as [string, string][]).map(([booth, name]) => ({ booth, name })) : null;
};

/** The whole list at once, in place of the one that was there. Returns how many lines it has. */
export function savePaper(userId: number, showId: number, text: string): number {
  assertActive(userId);
  ownShow(userId, showId);
  const typed = plainText(String(text ?? ""));
  if (typed.length > MAX_TEXT) throw new ValidationError("That is too much for one list. Paste only booth and name");
  const lines = readPaper(typed);
  if (!lines.length) throw new ValidationError("Type or paste at least one line, like 17 Dot’s Cards");
  if (lines.length > MAX_PAPER_LINES) throw new ValidationError(`${MAX_PAPER_LINES} lines is the most, and this has ${lines.length}`);
  const long = lines.find((l) => l.name.length > MAX_NAME);
  if (long) throw new ValidationError(`This line is too long for a name: “${long.name.slice(0, 40)}…”`);
  getDb().prepare("INSERT OR REPLACE INTO paper_lists (show_id, user_id, lines, at) VALUES (?, ?, ?, ?)").run(showId, userId, JSON.stringify(lines.map((l) => [l.booth, l.name])), nowIso());
  return lines.length;
}
/** "Use last time's list", in one tap, or "No thanks". The list of the show before stays as it is. */
export function takeLastPaper(userId: number, showId: number, yes: boolean): number {
  assertActive(userId);
  const show = ownShow(userId, showId);
  if (rowOf(userId, showId)?.length) throw new ValidationError("There is a list here already");
  if (!yes) { getDb().prepare("INSERT OR REPLACE INTO paper_lists (show_id, user_id, lines, at) VALUES (?, ?, '[]', ?)").run(showId, userId, nowIso()); return 0; }
  const before = show.from_show ? linesOf(userId, show.from_show) : [];
  if (!before.length) throw new ValidationError("The list of last time is not there any more");
  return savePaper(userId, showId, writePaper(before));
}
/** Also when the account is paused, and when the show is off the site. */
export function deletePaper(userId: number, showId: number): void {
  getDb().prepare("DELETE FROM paper_lists WHERE show_id = ? AND user_id = ?").run(showId, userId);
}
/** Whether there is one, for the way to it once the show is over. */
export const hasPaper = (userId: number, showId: number): boolean => linesOf(userId, showId).length > 0;

export interface Paper {
  /** What the field starts with. Without a list here: the one of the show this one was made from, not saved. */
  text: string; from: string;
  /** How many lines that one has, while it is offered: until they have a list here, or said no. */
  offer: number;
  /** Tables on the list that nobody has yet: a number without a name. */
  nameless: string[];
  total: number;
  /** The organizer took that table off the show. */
  off: Compared[];
  missing: Compared[]; bare: Compared[]; ready: Compared[];
  /** Signed up, and on no line. */
  extra: OnSite[];
}
/** Off by the organizer, with the name they had then: the account may have another one since. */
const offTables = (showId: number): OnSite[] => {
  const rows = getDb().prepare("SELECT sv.id, u.name, sv.booth FROM show_vendors sv JOIN users u ON u.id = sv.user_id WHERE sv.show_id = ? AND sv.removed_at LIKE 'organizer%'").all(showId) as { id: number; name: string; booth: string }[];
  const kept = stopsAt(showId).filter((s) => s.name).map((s) => ({ id: s.show_vendor_id, name: s.name, booth: s.booth }));
  return [...kept, ...rows.filter((r) => !kept.some((k) => k.id === r.id))].map((t) => ({ ...t, cards: 0 }));
};
export function paperOf(userId: number, showId: number): Paper {
  const show = ownShow(userId, showId), kept = rowOf(userId, showId), own = kept ?? [];
  const before = !kept && show.from_show ? linesOf(userId, show.from_show) : [];
  const order = new Intl.Collator("en", { numeric: true }).compare;
  const cases = own.length ? openCases(showId) : [], mine = cases.find((c) => c.user_id === userId)?.id;
  const { lines, extra } = comparePaper(own, cases.map((c) => ({ id: c.id, name: c.name, booth: c.booth, cards: c.cards.length })));
  lines.sort((a, b) => Number(!a.booth) - Number(!b.booth) || order(a.booth, b.booth));
  // A table that was taken off is not one that has not joined. Only by its name: whoever stands on the list at the number it had may still come.
  const gone = own.length ? offTables(showId) : [], waits = lines.filter((l) => !l.on);
  const off = gone.length ? comparePaper(waits, gone).lines.flatMap((l, i) => (l.by === "name" || l.by === "booth" && !l.name ? [waits[i]] : [])) : [], still = (l: Compared) => !l.on && !off.includes(l);
  return {
    text: writePaper(own.length ? own : before), from: before.length ? getShow(show.from_show!)?.name ?? "" : "", offer: before.length, total: own.length,
    off, missing: lines.filter((l) => still(l) && l.name), nameless: lines.filter((l) => still(l) && !l.name).map((l) => l.booth), bare: lines.filter((l) => l.on?.cards === 0), ready: lines.filter((l) => l.on && l.on.cards > 0), extra: extra.filter((v) => v.id !== mine),
  };
}

/** Is a table with this name and this number on the organizer's own list? Only for two tables with one name (./own-line), and nobody is told. */
export function onPaper(show: { id: number; organizer_id: number }, table: { name: string; booth: string }): boolean {
  return linesOf(show.organizer_id, show.id).some((l) => sameBooth(l.booth, table.booth) && l.name !== "" && [l.name, ...l.name.split(/[,/()]/)].some((n) => sameVendorName(n, table.name)));
}

/** Of shows that are over for a while. */
export function sweepPaper(at: Clock = new Date()): void {
  const day = new Date((at instanceof Date ? at : new Date(at)).getTime() - PAPER_KEPT_DAYS * 86_400_000).toISOString().slice(0, 10);
  getDb().prepare("DELETE FROM paper_lists WHERE show_id IN (SELECT id FROM shows WHERE ends_on < ?)").run(day);
}
