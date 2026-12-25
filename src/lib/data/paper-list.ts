// The organizer's own list of who has which table, pasted once and laid next to who has signed up. The people on it were never asked, so:
// - Only the organizer who wrote it can read it. No other page, picture, count, search or alert reads this table, and nobody is told.
// - An invitation says the booth and the shop of its own line, and nothing else that stands on it (shopOn). Whoever holds its code reads the same two
//   from here (invitedLine, for ./invited), and it works for one account.
// - Booth and name, nothing else: phone numbers and emails that come along with the paste are left out (src/lib/paper-list).
// - It can be deleted at any time, goes with the account, and goes by itself PAPER_KEPT_DAYS after the show.
import { randomBytes } from "node:crypto";
import { getDb } from "@/lib/db";
import { showPhase, type Clock } from "@/lib/format";
import { sameVendorName } from "@/lib/look-alike";
import { comparePaper, lineOf, readPaper, sameBooth, writePaper, type Compared, type Extra, shopOn, type OnSite, type PaperLine } from "@/lib/paper-list";
import { plainText } from "@/lib/plain-text";
import type { Show } from "@/lib/types";
import { NotAllowedError, NotFoundError, ValidationError } from "./errors";
import { openCases } from "./sheets";
import { getShow } from "./shows";
import { stopsAt } from "./stops";
import { assertActive } from "./standing";
import { nowIso, tx } from "./util";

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
  return row ? (JSON.parse(row.lines) as [string, string, number?, string?, number?, number?, number?][]).map(([booth, name, is, code, used, ok, not]) => ({ booth, name, ...(is && { is }), ...(code && { code }), ...(used && { used }), ...(ok && { ok }), ...(not && { not }) })) : null;
};
/** Every line that is kept has a code for its invitation. */
const newCode = () => randomBytes(8).toString("hex");
const keep = (userId: number, showId: number, lines: readonly PaperLine[]) =>
  getDb().prepare("INSERT OR REPLACE INTO paper_lists (show_id, user_id, lines, at) VALUES (?, ?, ?, ?)").run(showId, userId, JSON.stringify(lines.map((l) => [l.booth, l.name, l.is ?? 0, l.code ?? newCode(), ...(l.not ? [l.used ?? 0, l.ok ?? 0, l.not] : l.ok ? [l.used ?? 0, l.ok] : l.used ? [l.used] : [])])), nowIso());
const same = (a: PaperLine, b: PaperLine) => a.booth === b.booth && a.name === b.name;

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
  // Who they said a line is stays with a line that is still the same, and so does its invitation, also when only a note or the booth of that shop changed.
  const had = linesOf(userId, showId), now = lines.map((l): PaperLine => { const k = had.findIndex((x) => same(x, l)); return k < 0 ? l : had.splice(k, 1)[0]; });
  const only = (list: readonly PaperLine[], shop: string) => { const of = list.filter((l) => shopOn(l) === shop); return of.length === 1 ? of[0] : undefined; }, fresh = now.filter((l) => !l.code);
  keep(userId, showId, now.map((l) => { const shop = l.code ? "" : shopOn(l), was = shop && only(fresh, shop) ? only(had, shop) : undefined; return was ? { ...l, code: was.code, ...(was.used && { is: was.is, used: was.used }), ...(was.ok && { ok: was.ok }), ...(was.not && { not: was.not }) } : l; }));
  return lines.length;
}
const GONE = "That line is not on your list any more. Load the page again";
/** Another line is at that booth. `swap`: that line, when the two can change places, and what they have then. */
export class LineTakenError extends ValidationError {
  constructor(message: string, readonly booth: string, readonly swap?: { with: string; note: string }) { super(message); }
}
const keyOf = (l: PaperLine) => `${l.booth}\t${l.name}`;
/**
 * One line as it stood on their screen, changed or taken out (`to` null). Every other line stays as it is. Whoever comes to a booth of another line
 * is told whose it is (LineTakenError). `and`: "both A8" stand there, or the key of the line that gets the old booth of this one. Returns which line it was.
 */
export function changeLine(userId: number, showId: number, seen: PaperLine, to: PaperLine | null, and = ""): number {
  assertActive(userId);
  return tx(() => {
    ownShow(userId, showId);
    const lines = linesOf(userId, showId), i = lines.findIndex((l) => same(l, seen));
    if (i < 0) throw new ValidationError(GONE);
    if (!to) { keep(userId, showId, lines.filter((_, k) => k !== i)); return i; }
    // The two fields as two columns: a shop can be called "3 Brothers".
    const flat = (s: string) => plainText(String(s ?? "")).replace(/[\s"]+/g, " ").trim(), booth = flat(to.booth), typed = flat(to.name), read = booth ? readPaper(`${booth}\t`)[0]?.booth ?? "" : "", name = readPaper(`\t${typed}`)[0]?.name ?? "";
    if (booth && !read) throw new ValidationError("Type the booth like A4, or A4, A5 for several tables");
    if (!read && !name) throw new ValidationError("Type a booth or a name. To take the line out, use “Remove this line”");
    if (name.length > MAX_NAME) throw new ValidationError(`Keep the name and your notes under ${MAX_NAME} characters`);
    const was = lines[i].booth, at = (booth: string, not: number) => lines.flatMap((l, k) => (k !== i && k !== not && sameBooth(l.booth, booth) ? [k] : []));
    // Whoever stood on one booth with them before does so still, and nothing new is said about that.
    const there = and === `both ${read}` ? [] : at(read, -1).filter((k) => !sameBooth(lines[k].booth, was)), k = there.length === 1 ? there[0] : -1, other = lines[k];
    if (there.length && !(other && and === keyOf(other))) {
      const swap = other && !at(was, k).length && (was || other.name) ? { with: keyOf(other), note: `${name ? lineOf({ booth: read, name }) : "This line"} goes to ${other.booth}, and ${lineOf(other)} ${was ? `to ${was}` : "has no number then"}. This changes your list and nobody’s table on ShowSwap.` } : undefined;
      throw new LineTakenError(other ? `${lineOf(other)} has ${other.booth} on your list.${swap ? " Swap the two?" : ""}` : `${read} is taken on your list, by ${there.map((x) => `${lineOf(lines[x])} (${lines[x].booth})`).join(" and ")}`, read, swap);
    }
    keep(userId, showId, lines.map((l, x) => (x === i ? { ...l, booth: other?.booth ?? read, name } : x === k ? { ...l, booth: was } : l)));
    return i;
  });
}
/** "Add to my list": somebody who signed up and is on no line gets one, at the end, with the name and the number they have. Returns what to say. */
export function addLine(userId: number, showId: number, showVendorId: number): string {
  assertActive(userId);
  return tx(() => {
    ownShow(userId, showId);
    const lines = linesOf(userId, showId), site = onSite(showId), v = site.find((x) => x.id === showVendorId);
    if (!v) throw new NotFoundError("That table is not at this show any more");
    const booth = readPaper(`${v.booth}\t`)[0]?.booth ?? "", name = v.name.replace(/\s+/g, " ").slice(0, MAX_NAME), says = `${name}${booth && `, ${booth},`} is on your list now.`;
    // The same tap a second time.
    if (comparePaper(lines, site).lines.some((l) => l.on?.id === v.id)) return says;
    if (lines.length >= MAX_PAPER_LINES) throw new ValidationError(`${MAX_PAPER_LINES} lines is the most`);
    const there = booth ? lines.filter((l) => sameBooth(l.booth, booth)) : [], line: PaperLine = { booth, name };
    keep(userId, showId, [...lines, comparePaper([...lines, line], site).lines.at(-1)!.on?.id === v.id ? line : { ...line, is: v.id }]);
    return there.length ? `${says} ${there.map(lineOf).join(" and ")} ${there.length > 1 ? "have" : "has"} ${booth} there too.` : says;
  });
}
/** A line that was taken out by mistake, where it stood and with everything it said. */
export function putLineBack(userId: number, showId: number, line: PaperLine, at: number): void {
  assertActive(userId);
  tx(() => {
    ownShow(userId, showId);
    const lines = linesOf(userId, showId), booth = readPaper(`${plainText(line.booth)}\t`)[0]?.booth ?? "", name = readPaper(`\t${plainText(line.name).replace(/[\s"]+/g, " ")}`)[0]?.name.slice(0, MAX_NAME) ?? "";
    if (!booth && !name) throw new ValidationError(GONE);
    if (lines.length >= MAX_PAPER_LINES) throw new ValidationError(`${MAX_PAPER_LINES} lines is the most`);
    const is = line.is && !lines.some((l) => l.is === line.is) && openCases(showId).some((c) => c.id === line.is) ? { is: line.is } : {};
    // Its invitation still works, unless another line has the code by now.
    const code = /^[0-9a-f]{16}$/.test(line.code ?? "") && !lines.some((l) => l.code === line.code) ? { code: line.code, ...(is.is && line.used && { used: line.used }) } : {};
    keep(userId, showId, lines.toSpliced(at, 0, { booth, name, ...is, ...code }));
  });
}
/** "Same vendor?" "Yes": whoever joined with the invitation of this line under another name. */
export function sameVendor(userId: number, showId: number, seen: PaperLine): void {
  assertActive(userId);
  tx(() => {
    ownShow(userId, showId);
    const lines = linesOf(userId, showId), i = lines.findIndex((l) => same(l, seen));
    if (i < 0 || !lines[i].used) throw new ValidationError(GONE);
    keep(userId, showId, lines.map((l, k) => (k === i ? { ...l, ok: 1 } : l)));
  });
}
/** "No, not them": the line has a new invitation, and is not matched with that table by itself again. Returns the table, for ./invited to take the booth back. 0: nobody joined with it. */
export function lineUnjoined(userId: number, showId: number, seen: PaperLine): number {
  assertActive(userId);
  ownShow(userId, showId);
  const lines = linesOf(userId, showId), i = lines.findIndex((l) => same(l, seen)), was = lines[i];
  if (!was) throw new ValidationError(GONE);
  if (!was.used || !was.is) return 0;
  keep(userId, showId, lines.map((l, k) => (k === i ? { booth: l.booth, name: l.name, not: was.is } : l)));
  return was.is;
}
/** "It is the same vendor": this line is that table from now on, whatever name or number it has. 0 takes it back. */
export function sayWhoLineIs(userId: number, showId: number, seen: PaperLine, showVendorId: number): void {
  assertActive(userId);
  tx(() => {
    ownShow(userId, showId);
    const lines = linesOf(userId, showId), i = lines.findIndex((l) => same(l, seen));
    if (i < 0) throw new ValidationError(GONE);
    if (showVendorId && !openCases(showId).some((c) => c.id === showVendorId)) throw new NotFoundError("That table is not at this show any more");
    keep(userId, showId, lines.map(({ is, ...l }, k) => ({ ...(k === i && l.used ? { booth: l.booth, name: l.name } : l), ...(k === i ? showVendorId && { is: showVendorId } : is && is !== showVendorId && { is }) })));
  });
}
/** Called by ./organizer before it gives tables another number, after its own check: the list follows. `moves`: table -> its new number. Two that swap also swap what the list has for them. A line stays as it was when
 * somebody else on the list has the new number: that is for the organizer to settle. A line with a number and no name is nobody: it gets the number that is free now. Returns the sentences that say so, or "". */
export function paperFollows(show: Show, moves: ReadonlyMap<number, string>): string {
  const lines = linesOf(show.organizer_id, show.id);
  if (!lines.length) return "";
  const at = new Map(comparePaper(lines, onSite(show.id)).lines.flatMap((l, i) => (l.on && moves.has(l.on.id) ? [[l.on.id, { i, right: l.sameBooth }] as const] : [])));
  const [a, b] = [...at.values()], swap = moves.size === 2 && a?.right && b?.right, now = [...lines];
  for (const [id, { i }] of at) {
    const to = swap ? lines[i === a.i ? b.i : a.i].booth : readPaper(`${moves.get(id)!}\t`)[0]?.booth ?? moves.get(id)!;
    if (swap || !sameBooth(lines[i].booth, to)) now[i] = { ...lines[i], booth: to };
  }
  // A number that nobody on the list has stood there as a line of its own. When another line has the old number as well, that one is not needed.
  const nobody = (l: PaperLine) => !l.name && !l.is && !l.used, dropped = new Set<number>();
  if (!swap) for (const { i } of at.values()) if (now[i] !== lines[i]) {
    const there = lines.flatMap((l, x) => (x !== i && sameBooth(l.booth, now[i].booth) && !sameBooth(l.booth, lines[i].booth) ? [x] : []));
    if (!there.length || !there.every((x) => nobody(lines[x]))) continue;
    const free = lines[i].booth && !lines.some((l, x) => x !== i && sameBooth(l.booth, lines[i].booth));
    there.forEach((x, n) => { if (free && !n) now[x] = { ...lines[x], booth: lines[i].booth }; else dropped.add(x); });
  }
  const says: string[] = [];
  for (let again = !swap; again;) {
    again = false;
    for (const { i } of at.values()) {
      const k = now[i] === lines[i] ? -1 : now.findIndex((l, x) => x !== i && !dropped.has(x) && sameBooth(l.booth, now[i].booth) && !sameBooth(lines[x].booth, lines[i].booth));
      if (k < 0) continue;
      says.push(`${lineOf(now[k])} has ${now[k].booth} on your list, so ${lineOf(lines[i])} stayed at ${lines[i].booth || "no number"} there.`);
      now[i] = lines[i];
      again = true;
    }
  }
  if (now.some((l, i) => l !== lines[i])) keep(show.organizer_id, show.id, now.filter((_, x) => !dropped.has(x)));
  return says.join(" ");
}
const onSite = (showId: number): OnSite[] => {
  const by = new Map((getDb().prepare("SELECT f.show_vendor_id AS id, f.now FROM show_vendors sv JOIN booth_fixes f ON f.show_vendor_id = sv.id WHERE sv.show_id = ? AND f.said <> 'back'").all(showId) as { id: number; now: string }[]).map((f) => [f.id, f.now]));
  return openCases(showId).map((c) => ({ id: c.id, name: c.typed ?? c.name, booth: c.booth, cards: c.cards.length, user: c.user_id, moved: by.get(c.id) === c.booth }));
};
/** An invitation in the list is one that works: lines from before there were codes get one, and so does a line whose link was used by a table that is not here now. */
function mended(show: Show, lines: PaperLine[]): PaperLine[] {
  if (showPhase(show) === "past") return lines;
  const here = lines.some((l) => l.used) ? new Set(openCases(show.id).map((c) => c.id)) : null, works = (l: PaperLine) => l.code && (!l.used || here!.has(l.is ?? 0));
  if (lines.every(works)) return lines;
  keep(show.organizer_id, show.id, lines.map((l) => (works(l) ? l : { booth: l.booth, name: l.name, ...(l.is && { is: l.is }) })));
  return linesOf(show.organizer_id, show.id);
}
/** The line an invitation is for. `used`: it has a table already. `stays`: tables that keep its booth, because the organizer said which vendor they are, or has them on a line of their own with that number. */
export function invitedLine(show: Show, code: string, userId: number): { line: PaperLine; used: boolean; stays: (showVendorId: number) => boolean } | null {
  if (!/^[0-9a-f]{16}$/.test(code)) return null;
  const lines = linesOf(show.organizer_id, show.id), i = lines.findIndex((l) => l.code === code), line = lines[i];
  if (!line) return null;
  const site = onSite(show.id), used = line.used ? line.used !== userId : site.some((v) => v.id === line.is);
  return { line, used, stays: (id) => lines.some((l) => l.is === id && (!l.used || l.ok)) || comparePaper(lines, site).lines.some((l, k) => k !== i && l.on?.id === id && sameBooth(l.booth, line.booth)) };
}
/** Called by ./invited in its transaction: this line is that table now, and its code is used. */
export function lineJoined(show: Show, code: string, userId: number, showVendorId: number): void {
  keep(show.organizer_id, show.id, linesOf(show.organizer_id, show.id).map(({ is, ok, not, ...l }) => (l.code === code ? { ...l, is: showVendorId, used: userId } : { ...l, ...(is && is !== showVendorId && { is }), ...(ok && { ok }), ...(not && { not }) })));
}
/** This account joined with this invitation. */
export const joinedBy = (show: Show, code: string, userId: number): boolean => linesOf(show.organizer_id, show.id).some((l) => l.code === code && l.used === userId);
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
  /** Signed up, and on no line. Not counted as joined. */
  extra: Extra[];
}
/** Off by the organizer, with the name they had then: the account may have another one since. */
const offTables = (showId: number): OnSite[] => {
  const rows = getDb().prepare("SELECT sv.id, u.name, sv.booth FROM show_vendors sv JOIN users u ON u.id = sv.user_id WHERE sv.show_id = ? AND sv.removed_at LIKE 'organizer%'").all(showId) as { id: number; name: string; booth: string }[];
  const kept = stopsAt(showId).filter((s) => s.name).map((s) => ({ id: s.show_vendor_id, name: s.name, booth: s.booth }));
  return [...kept, ...rows.filter((r) => !kept.some((k) => k.id === r.id))].map((t) => ({ ...t, cards: 0 }));
};
export function paperOf(userId: number, showId: number): Paper {
  const show = ownShow(userId, showId), kept = rowOf(userId, showId), own = mended(show, kept ?? []);
  const before = !kept && show.from_show ? linesOf(userId, show.from_show) : [];
  const order = new Intl.Collator("en", { numeric: true }).compare;
  const mine = own.length ? openCases(showId).find((c) => c.user_id === userId)?.id : undefined;
  const { lines, extra } = comparePaper(own, own.length ? onSite(showId) : []);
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
