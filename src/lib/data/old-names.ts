// Names and titles that somebody could mistake for the organizer's, or for ShowSwap's own, or that accuse others (src/lib/look-alike.ts has the
// rules). Refused when they are written. For those that were there before: visitors read "Booth Z99" instead of the name of such a table, and a
// show without a table is in no list. NOTHING IS WRITTEN OVER: it is worked out when it is read, so another name, or another rule, undoes it at once.
// Whose it is reads why (nameAsk, titleAsk), and once in Alerts, like the organizer (sweepOldNames).
import { getDb, kept } from "@/lib/db";
import { isNoBooth } from "@/lib/floormap";
import type { Clock } from "@/lib/format";
import { accuses, blamesAll, blamesOne, isSuspect, mayBlame, pointsAt, posesAsShow, sameShowName, saysOver, saysOverShort, saysShowSwap, vendorKey } from "@/lib/look-alike";
import type { Show } from "@/lib/types";
import { PosingError } from "./errors";
import { notify } from "./notifications";
import { onPaper } from "./paper-list";
import { openCases, type OpenCase } from "./sheets";
import { todayIso } from "./util";
import { onCards } from "./vouch";

type Listed = Pick<Show, "id" | "name" | "starts_on" | "ends_on" | "city" | "region" | "organizer_id">;
/** Shows that are not over, however they are called. Few, and kept until one changes. */
export const showsAhead = (): readonly Listed[] => kept<Listed>("SELECT id, name, starts_on, ends_on, city, region, organizer_id FROM shows WHERE removed_at = '' AND ends_on >= ? ORDER BY id", todayIso());

/** Whom this name poses as: "ShowSwap", or the show whose organizer it could be. "" for everybody else, and for the organizer of a show by that name. */
export function posesAs(name: string, userId = 0): string {
  if (!isSuspect(name)) return "";
  if (saysShowSwap(name)) return "ShowSwap";
  const shows = showsAhead().filter((s) => posesAsShow(name, s.name));
  return shows.some((s) => s.organizer_id === userId) ? "" : shows[0]?.name ?? "";
}
/** For an account, and for a table. `userId` 0: before there is an account. */
export function assertNotPosing(name: string, userId = 0): void {
  const as = posesAs(name, userId);
  if (as) throw new PosingError(as === "ShowSwap" ? "“ShowSwap” in a name makes people think that you work for this site. Use your own name or your shop’s"
    : `People would think that you run ${as}. Use your own name or your shop’s. If you do run it, use the account that listed it`);
}

// ---------------------------------------------------------------- tables

/** Why visitors do not read the name of this table. */
const whyOff = (name: string, userId: number, booth: string, others: () => { name: string; booth: string }[]): string => {
  const as = posesAs(name, userId);
  if (as) return as === "ShowSwap" ? "it has “ShowSwap” in it, and you do not work for this site" : `people would think that you run ${as}`;
  const whom = mayBlame(name) && accuses(name, { name, booth, labels: [], others: others() }, onCards);
  return whom ? `it speaks badly of others at the show (${whom})` : "";
};
type Row = Pick<OpenCase, "user_id" | "name" | "booth">;
const suspects = new WeakMap<readonly Row[], Row[]>();
/** Of the tables of a show, those whose name visitors do not read, and why. Looks only at names with a word that could be one of these: nearly always none. */
export function namesOff(rows: readonly Row[]): ReadonlyMap<number, string> {
  let some = suspects.get(rows);
  if (!some) suspects.set(rows, (some = rows.filter((r) => isSuspect(r.name))));
  return new Map(some.flatMap((r) => { const why = whyOff(r.name, r.user_id, r.booth, () => rows.filter((o) => o !== r)); return why ? [[r.user_id, why] as const] : []; }));
}
/** What stands in its place. */
export const boothName = (booth: string): string => (isNoBooth(booth) ? "A table without a number" : `Booth ${booth.trim()}`);
/** The name of a vendor as visitors of this show read it, for what does not come from openCases(). Costs nothing for an ordinary name. */
export function nameAt(showId: number | null, userId: number, name: string): string {
  return showId === null || !isSuspect(name) ? name : openCases(showId).find((c) => c.user_id === userId)?.name ?? name;
}

export interface NameAsk { /** Visitors do not read it now. */ off: boolean; text: string }
/** What the owner of a table is asked about a name from before the rules. Of two with one name it is the one who came second, unless the organizer's list has them. */
export function nameAsk(show: Pick<Show, "id" | "organizer_id">, userId: number): NameAsk | null {
  const cases = openCases(show.id), me = cases.find((c) => c.user_id === userId);
  return me ? askOf(show, me, cases) : null;
}
function askOf(show: Pick<Show, "id" | "organizer_id">, me: OpenCase, cases: readonly OpenCase[]): NameAsk | null {
  if (me.typed) return { off: true, text: `Visitors read “${me.name}” and not your name, because ${namesOff(cases.map((c) => ({ ...c, name: c.typed ?? c.name }))).get(me.user_id)}` };
  const others = cases.filter((c) => c.id !== me.id), at = /\d/.test(me.name) ? pointsAt(me.name, { name: me.name, booth: me.booth, labels: [], others }, onCards) : null;
  if (at?.kind === "booth") return { off: false, text: `Your name has the number of another table in it (booth ${at.what}). Visitors go by it` };
  const key = vendorKey(me.name), twin = key && others.find((o) => o.id < me.id && !o.typed && vendorKey(o.name) === key);
  return twin && !onPaper(show, me) ? { off: false, text: `Another table here had this name first${isNoBooth(twin.booth) ? "" : ` (booth ${twin.booth})`}. Add what tells you apart, such as your town` } : null;
}

// ---------------------------------------------------------------- shows

export type ShowWords = Pick<Show, "name" | "venue" | "city" | "description">;
/** What is wrong with the words of a show, or null. `over`: another organizer's show with tables, said to be cancelled or the like. `whom`: tables that are accused. */
export interface TitleAsk { over?: string; whom?: string }
export function titleAsk(organizerId: number, next: ShowWords, was?: ShowWords, own = 0): TitleAsk | null {
  const said = [next.name, next.venue, next.city, next.description], now = said.filter((s, i) => s && s !== [was?.name, was?.venue, was?.city, was?.description][i]);
  if (!now.some(mayBlame)) return null;
  const shows = showsAhead(), withTables = shows.filter((s) => s.organizer_id !== organizerId && openCases(s.id).some((c) => c.user_id !== s.organizer_id));
  // Their own show by that name, with tables and there before the other one, may be called off.
  const mine = shows.filter((s) => s.organizer_id === organizerId && s.id !== own && openCases(s.id).length > 0);
  for (const s of withTables) {
    if (mine.some((o) => o.id < s.id && sameShowName(o.name, s.name))) continue;
    if (now.some((t) => t !== next.description && (saysOver(t, s.name) || saysOverShort(t, s)))) return { over: s.name };
  }
  const all = now.map(blamesAll).find(Boolean);
  if (all) return { whom: all };
  const tables = kept<{ name: string }>("SELECT DISTINCT u.name FROM show_vendors sv JOIN users u ON u.id = sv.user_id JOIN shows s ON s.id = sv.show_id WHERE sv.removed_at = '' AND s.removed_at = '' AND s.ends_on >= ? AND sv.user_id <> ?", todayIso(), organizerId);
  const names = [...tables.map((t) => t.name).filter((n) => !isSuspect(n)), ...withTables.map((s) => s.name)], whom = now.map((t) => blamesOne(t, names, onCards)).find(Boolean);
  return whom ? { whom } : null;
}
export const titleWords = (a: TitleAsk): string => (a.over ? `People would think you mean ${a.over}, which is another organizer’s show` : `This speaks badly of others (${a.whom})`);
/** Not in the lists: a show without a single table whose words would be refused today. Its own page stays. */
export const leftOut = (show: Show): boolean => [show.name, show.venue, show.city, show.description].some(mayBlame) && !openCases(show.id).length && titleAsk(show.organizer_id, show, undefined, show.id) !== null;

// ---------------------------------------------------------------- told once

/** Now and then, for the shows ahead (./after-show.ts): whose it is, and the organizer. One alert each for as long as the show is ahead, whatever they do about it. */
export function sweepOldNames(at: Clock = new Date()): void {
  void at;
  for (const s of showsAhead()) {
    const show = getDb().prepare("SELECT * FROM shows WHERE id = ?").get(s.id) as Show, title = titleAsk(show.organizer_id, show, undefined, show.id), cases = openCases(show.id);
    if (title) notify(show.organizer_id, {
      kind: "desk", dedupeKey: `words:show:${show.id}`, href: `/shows/${show.slug}/edit`,
      text: `Please give your show other words. ${titleWords(title)}.${cases.length ? "" : " Until then it is not in the list of shows. Its own page still opens."}`,
    });
    for (const c of cases) {
      const ask = c.user_id === show.organizer_id ? null : askOf(show, c, cases);
      if (!ask) continue;
      notify(c.user_id, { kind: "desk", dedupeKey: `name:${c.id}:show:${show.id}`, href: `/my-shows/${show.slug}`, text: `Please change your name at ${show.name}. ${ask.text}.` });
      notify(show.organizer_id, {
        kind: "desk", dedupeKey: `names:${c.id}:show:${show.id}`, href: `/shows/${show.slug}/edit/tables?table=${c.id}#table-${c.id}`,
        text: `${boothName(c.booth)} at ${show.name} has ${ask.off ? `a name that visitors do not read: it accuses others, or looks like yours or ShowSwap’s. They read “${c.name}”` : "the name or the number of another table in its name. It stands there as it is"}. The vendor is asked for another. You need not do anything.`,
      });
    }
  }
}
