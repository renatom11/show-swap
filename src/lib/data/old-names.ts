// Names and titles that somebody could mistake for the organizer's, or for ShowSwap's own, or that accuse others (src/lib/look-alike.ts has the
// rules). Refused when they are written. For those that were there before: visitors read "Booth Z99" instead of the name of such a table, and a
// show without a table is in no list. NOTHING IS WRITTEN OVER: it is worked out when it is read, so another name, or another rule, undoes it at once.
// A line of a table is empty for visitors in the same way (linesOff). Whose it is reads why (nameAsk, titleAsk), and once in Alerts, like the organizer (sweepOldNames).
import { getDb, kept } from "@/lib/db";
import { isNoBooth } from "@/lib/floormap";
import type { Clock } from "@/lib/format";
import { accuses, blamesAll, blamesIn, blamesOne, blamesReader, blamesSome, claimsShow, forStaff, isHallPlace, isSuspect, mayBlame, pointsAt, posesAsShow, sameShopName, sameShowName, saysOff, saysOver, saysOverShort, saysShowSwap, saysThisOff, sellsShow, shopKey, similarVendorName, swears, vendorKey } from "@/lib/look-alike";
import { kidsLine } from "@/lib/kids/types";
import { namesPrice } from "@/lib/sell/kinds";
import { noCards } from "@/lib/tables/none";
import type { Show, ShowVendor } from "@/lib/types";
import { PosingError } from "./errors";
import { notify } from "./notifications";
import { onPaper } from "./paper-list";
import { openCases, type OpenCase } from "./sheets";
import { todayIso } from "./util";
import { onCards } from "./vouch";

type Listed = Pick<Show, "id" | "name" | "starts_on" | "ends_on" | "city" | "region" | "organizer_id">;
/** Shows that are not over, however they are called. Few, and kept until one changes. */
export const showsAhead = (): readonly Listed[] => kept<Listed>("SELECT id, name, starts_on, ends_on, city, region, organizer_id FROM shows WHERE removed_at = '' AND ends_on >= ? ORDER BY id", todayIso());

type Of = Pick<Show, "id" | "name" | "organizer_id"> & Partial<Pick<Show, "city" | "region">>;
/** Whom a name poses as. `also`: this account runs a show by that name, and somebody else runs one too. */
interface Posing { as: string; also?: boolean; /** No show: it is what a place in the hall is called, or it accuses whoever reads it, or somebody else. */ is?: "place" | "blame" | "rude" }
/**
 * Does this name make people think of the organizer of a show, or of ShowSwap? Not for whoever listed the FIRST current show of that name: a copy, listed in a
 * minute, opens no door, and closes none for the first one. `at`: for a table at this show, where only its own organizer has such a name, whatever else they run. Whoever runs one of
 * several keeps the name they had (`had`).
 */
export function posesAs(name: string, userId = 0, at?: Of, had = ""): Posing | null {
  if (!isSuspect(name)) return null;
  if (saysShowSwap(name)) return { as: "ShowSwap" };
  if (blamesReader(name)) return { as: "", is: "blame" };
  if (swears(name)) return { as: "", is: "rude" };
  const place = (): Posing | null => (userId && (at ? at.organizer_id === userId : showsAhead().some((s) => s.organizer_id === userId)) ? null : { as: "", is: "place" });
  if (isHallPlace(name)) return place();
  if (at?.organizer_id === userId && userId && posesAsShow(name, at.name)) return null;
  const shows = showsAhead().filter((s) => posesAsShow(name, s.name)), own = shows.filter((s) => s.organizer_id === userId).length;
  // For an account the names and towns of all shows ahead count, at a table only this one's: another show, listed later, takes nobody's name away.
  if (!shows.length) return (at ? [at] : showsAhead()).some((s) => isHallPlace(name, s)) ? place() : null;
  if (!at && own && (shows[0].organizer_id === userId || vendorKey(name) === vendorKey(had))) return null;
  // Behind their own table at a show of theirs by another name.
  if (at?.organizer_id === userId && userId && own === shows.length) return null;
  return { as: (shows.find((s) => s.id === at?.id) ?? shows[0]).name, ...(own > 0 && { also: true }) };
}
/** "Kit is an idiot". Asked after whether it names somebody at the show, which says more. */
export function assertKindName(name: string): void {
  if (blamesSome(name)) throw new PosingError(RUDE);
}
const RUDE = "This name speaks badly of people. Use your own name or your shop’s";
/** For an account (`had`: its name until now), and with `at` for a table. `userId` 0: before there is an account. */
export function assertNotPosing(name: string, userId = 0, at?: Of, had = ""): void {
  const p = posesAs(name, userId, at, had);
  if (p) throw new PosingError(p.is === "place" ? "That is what people call a place in the hall. Add your own name to it" : p.is === "rude" ? RUDE : p.is ? "This name speaks badly of whoever reads it. Use your own name or your shop’s" : p.as === "ShowSwap" ? "“ShowSwap” in a name makes people think that you work for this site. Use your own name or your shop’s"
    : at && p.also ? `At ${at.name} only its own organizer can have a name like this. Use your own name or your shop’s`
    : p.also ? `Somebody else listed a show called ${p.as} before you, so people would think of theirs. Use your own name or your shop’s`
    : `People would think that you run ${p.as}. Use your own name or your shop’s. If you do run it, use the account that listed it`);
}

// ---------------------------------------------------------------- tables

/** Why visitors do not read the name of this table. */
const whyOff = (name: string, userId: number, booth: string, showId: number, others: () => { name: string; booth: string }[]): string => {
  const p = isSuspect(name) ? posesAs(name, userId, showOf(showId)) : null;
  if (p) return p.is === "place" ? "that is what people call a place in the hall" : p.is === "rude" ? "it speaks badly of people" : p.is ? "it speaks badly of whoever reads it" : p.as === "ShowSwap" ? "it has “ShowSwap” in it, and you do not work for this site" : p.also ? "only the organizer of this show can have a name like that here" : `people would think that you run ${p.as}`;
  const whom = mayBlame(name) && accuses(name, { name, booth, labels: [], others: others() }, onCards);
  return whom ? `it speaks badly of others at the show (${whom})` : blamesSome(name) ? "it speaks badly of people" : "";
};
type Row = Pick<OpenCase, "id" | "show_id" | "user_id" | "name" | "booth">;
type Its = Of & Pick<Show, "city" | "region">;
/** Also of a show that is over. Kept, and asked only for a name with such a word, or a table that could be a copy. */
const showOf = (showId: number): Its | undefined => kept<Its>("SELECT id, name, organizer_id, city, region FROM shows WHERE id = ?", showId)[0];
const suspects = new WeakMap<readonly Row[], Row[]>();
/** Of the tables of a show, those whose name visitors do not read, and why. Looks only at names with a word that could be one of these: nearly always none. */
export function namesOff(rows: readonly Row[]): ReadonlyMap<number, string> {
  let some = suspects.get(rows);
  if (!some) suspects.set(rows, (some = rows.filter((r) => isSuspect(r.name))));
  return new Map(some.flatMap((r) => { const why = whyOff(r.name, r.user_id, r.booth, r.show_id, () => rows.filter((o) => o !== r)); return why ? [[r.user_id, why] as const] : []; }));
}

type Lines = Pick<ShowVendor, "blurb" | "kids"> & { bio: string; partial?: number };
/** Why a text may not stand at a table of this show, whoever else is there, or "". `line`: it is about the table, and no profile. `none`: of a table without cards. The organizer's own may speak of the show. */
export const lineOff = (text: string, name: string, show: Of | undefined, userId: number, line = true, none = false): "" | "price" | "show" | "blame" =>
  !text ? "" : namesPrice(/[$€£¥%]/.test(name) ? text.replaceAll(name, " ") : text) ? "price"
  : show && show.organizer_id !== userId && (claimsShow(text) || saysThisOff(text, show.name) || line && forStaff(text) || none && sellsShow(text)) ? "show" : line && blamesAll(text) || swears(text) || blamesSome(text) ? "blame" : "";
const LINE_WHY = { price: "a price or a percentage is in it, and you agree that at the table", show: "only the organizer of this show can write that", blame: "it speaks badly of people" };
const lineRead = new WeakMap<readonly (Row & Lines)[], { of: string; off: ReadonlyMap<number, Partial<Lines> & { off: string }> }>();
/** Lines from before a rule: empty for visitors, like the names. By table: what is read in their place, and what its owner is told. Its texts are read once, until one of them changes. */
export function linesOff(rows: readonly (Row & Lines)[]): ReadonlyMap<number, Partial<Lines> & { off: string }> {
  if (!rows.length) return new Map();
  const show = showOf(rows[0].show_id), of = `${show?.organizer_id} ${show?.name}`;
  let had = lineRead.get(rows);
  if (had?.of !== of) lineRead.set(rows, (had = { of, off: new Map(rows.flatMap((r) => { const l = readLines(r, show); return l ? [[r.id, l] as const] : []; })) }));
  return had.off;
}
function readLines(r: Row & Lines, show: Of | undefined): (Partial<Lines> & { off: string }) | null {
  const why = ([["blurb", "your line “What you are bringing”", r.blurb], ["bio", "“About you” on your account", r.bio], ["kids", "your line for kids", kidsLine(r.kids)]] as const)
    // A row that was kept before there was such a line has none.
    .flatMap(([key, what, text]) => { const w = lineOff(text ?? "", r.name ?? "", show, r.user_id, key !== "bio", key !== "bio" && noCards(r)); return w ? [{ key, text: `Visitors do not read ${what}, because ${LINE_WHY[w]}` }] : []; });
  return why.length ? { ...Object.fromEntries(why.map((w) => [w.key, ""])), off: why.map((w) => w.text).join(". ") } : null;
}
/** The same for one table that does not come from openCases(). */
export const linesAt = <T extends Row & Lines>(r: T): T => { const l = readLines(r, showOf(r.show_id)); return l ? { ...r, ...l, off: undefined } : r; };

const firsts = new WeakMap<readonly Row[], Map<string, Row[]>>();
/**
 * The table that had this name first, or undefined: the same name, also with "Cards" or "Shop" behind it, or that table's own number in a name like its. What everybody
 * at a show may be called by, its own name and its town, is nobody's: "Motor City Cards" and "Motor City Slabs" are two shops.
 */
export function firstWith(rows: readonly Row[], me: Row): Row | undefined {
  let by = firsts.get(rows);
  if (!by) {
    firsts.set(rows, (by = new Map()));
    for (const r of rows) for (const k of new Set([vendorKey(r.name), shopKey(r.name).key])) if (k) { const l = by.get(k); if (l) l.push(r); else by.set(k, [r]); }
  }
  const older = [...new Set([vendorKey(me.name), shopKey(me.name).key].flatMap((k) => by.get(k) ?? []))].filter((o) => o.id < me.id).sort((a, b) => a.id - b.id);
  const same = older.find((o) => sameShop(o.name, me.name, me.show_id));
  if (same || !/\d/.test(me.name)) return same;
  const at = pointsAt(me.name, { name: me.name, booth: me.booth, labels: [], others: rows.filter((r) => r !== me) }, onCards);
  return at?.kind === "booth" ? rows.find((r) => r.id < me.id && r.booth.trim().toUpperCase() === at.what && similarVendorName(r.name, me.name)) : undefined;
}
const copies = new WeakMap<readonly Row[], ReadonlySet<number>>();
/** Tables without a number whose name somebody else had first. */
export function copiesIn(rows: readonly Row[]): ReadonlySet<number> {
  let had = copies.get(rows);
  if (!had) copies.set(rows, (had = new Set(rows.filter((r) => isNoBooth(r.booth) && firstWith(rows, r)).map((r) => r.id))));
  return had;
}
/** Two names of vendors that are one, at this show. */
export function sameShop(a: string, b: string, showId: number): boolean {
  if (vendorKey(a) && vendorKey(a) === vendorKey(b)) return true;
  if (!sameShopName(a, b)) return false;
  const { rest } = [shopKey(a), shopKey(b)].sort((x, y) => y.words - x.words)[0], show = showOf(showId), known = new Set(`${show?.name ?? ""} ${show?.city ?? ""} ${show?.region ?? ""}`.split(/\s+/).map(vendorKey));
  return !onCards(rest) && !rest.split(" ").every((w) => known.has(vendorKey(w)));
}
/** What stands in its place. */
export const boothName = (booth: string): string => (isNoBooth(booth) ? "A table without a number" : `Booth ${booth.trim()}`);
/** The name of a vendor as visitors of this show read it, for what does not come from openCases(). Costs nothing for an ordinary name. */
export function nameAt(showId: number | null, userId: number, name: string): string {
  return showId === null || !isSuspect(name) ? name : openCases(showId).find((c) => c.user_id === userId)?.name ?? name;
}

export interface NameAsk { /** Visitors do not read it now. */ off: boolean; /** The table is not in the list: a copy without a number and without cards. */ hidden?: boolean; text: string }
/** What the owner of a table is asked about a name from before the rules. Of two with one name it is the one who came second, unless the organizer's list has them. */
export function nameAsk(show: Pick<Show, "id" | "organizer_id">, userId: number): NameAsk | null {
  const cases = openCases(show.id), me = cases.find((c) => c.user_id === userId);
  return me ? askOf(show, me, cases) : null;
}
/** What the owner of a table is told about their lines that visitors do not read, or "". */
export const lineAsk = (showId: number, userId: number): string => openCases(showId).find((c) => c.user_id === userId)?.off ?? "";
function askOf(show: Pick<Show, "id" | "organizer_id">, me: OpenCase, cases: readonly OpenCase[]): NameAsk | null {
  if (me.typed) return { off: true, text: `Visitors read “${me.name}” and not your name, because ${namesOff(cases.map((c) => ({ ...c, name: c.typed ?? c.name }))).get(me.user_id)}` };
  const hidden = me.unlisted && { hidden: true }, others = cases.filter((c) => c.id !== me.id), at = /\d/.test(me.name) ? pointsAt(me.name, { name: me.name, booth: me.booth, labels: [], others }, onCards) : null;
  if (at?.kind === "booth") return { off: false, ...hidden, text: `Your name has the number of another table in it (booth ${at.what}). Visitors go by it` };
  const twin = others.filter((o) => o.id < me.id && !o.typed).find((o) => sameShop(o.name, me.name, show.id));
  return twin && !onPaper(show, me) ? { off: false, ...hidden, text: `Another table here had this name first${isNoBooth(twin.booth) ? "" : ` (booth ${twin.booth})`}. Add what tells you apart, such as your town` } : null;
}

// ---------------------------------------------------------------- shows

export type ShowWords = Pick<Show, "name" | "venue" | "city" | "description">;
/** Where it stands, as the form calls it. */
const FIELDS = { name: "name", venue: "venue line", city: "city line", description: "text under “About the show”" } as const;
/**
 * What is wrong with the words of a show, or null. `over`: another organizer's show with tables, said to be cancelled or the like. `whom`: tables that are accused.
 * `off`: a title that says that the show is off, `says`: one that accuses somebody (saysOff, blamesIn).
 */
export interface TitleAsk { at: keyof typeof FIELDS; over?: string; whom?: string; off?: true; says?: string }
export function titleAsk(organizerId: number, next: ShowWords, was?: ShowWords, own = 0): TitleAsk | null {
  const now = (Object.keys(FIELDS) as TitleAsk["at"][]).filter((f) => next[f] && next[f] !== was?.[f]).map((at) => ({ at, text: next[at] }));
  if (!now.some((t) => mayBlame(t.text))) return null;
  const shows = showsAhead(), withTables = shows.filter((s) => s.organizer_id !== organizerId && openCases(s.id).some((c) => c.user_id !== s.organizer_id));
  // Their own show by that name, with tables and there before the other one, may be called off.
  const mine = shows.filter((s) => s.organizer_id === organizerId && s.id !== own && openCases(s.id).length > 0);
  for (const s of withTables) {
    if (mine.some((o) => o.id < s.id && sameShowName(o.name, s.name))) continue;
    const t = now.find((t) => t.at !== "description" && (saysOver(t.text, s.name) || saysOverShort(t.text, s) || t.at !== "name" && saysOff(t.text) && sameShowName(t.text, s.name)));
    if (t) return { at: t.at, over: s.name };
  }
  const title = now.find((t) => t.at === "name")?.text ?? "";
  if (saysOff(title)) return { at: "name", off: true };
  for (const t of now) { const whom = blamesAll(t.text); if (whom) return { at: t.at, whom }; }
  const tables = kept<{ name: string }>("SELECT DISTINCT u.name FROM show_vendors sv JOIN users u ON u.id = sv.user_id JOIN shows s ON s.id = sv.show_id WHERE sv.removed_at = '' AND s.removed_at = '' AND s.ends_on >= ? AND sv.user_id <> ?", todayIso(), organizerId);
  const names = [...tables.map((t) => t.name).filter((n) => !isSuspect(n)), ...withTables.map((s) => s.name)];
  for (const t of now) { const whom = blamesOne(t.text, names, onCards); if (whom) return { at: t.at, whom }; }
  const says = blamesIn(title);
  return says ? { at: "name", says } : null;
}
/** Whole sentences but for the last stop. `where`: also say which field it is, when nobody has just typed into one. */
export const titleWords = (a: TitleAsk, where = false): string => (a.off ? "Is your show off? Use the button for it. A title is only a name"
  : `${a.over ? `People would think you mean ${a.over}, which is another organizer’s show` : `This speaks badly of others (${a.whom ?? `“${a.says}”`})`}${where && a.at !== "name" ? `. It is the ${FIELDS[a.at]}` : ""}`);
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
      text: `Please give your show other words. ${titleWords(title, true)}.${cases.length ? "" : " Until then it is not in the list of shows. Its own page still opens."}`,
    });
    for (const c of cases) {
      if (c.off) notify(c.user_id, { kind: "desk", dedupeKey: `line:${c.id}:show:${show.id}`, href: `/my-shows/${show.slug}`, text: `Please change what you wrote at ${show.name}. ${c.off}.` });
      const ask = c.user_id === show.organizer_id ? null : askOf(show, c, cases);
      if (!ask) continue;
      notify(c.user_id, { kind: "desk", dedupeKey: `name:${c.id}:show:${show.id}`, href: `/my-shows/${show.slug}`, text: `Please change your name at ${show.name}. ${ask.text}.` });
      notify(show.organizer_id, {
        kind: "desk", dedupeKey: `names:${c.id}:show:${show.id}`, href: `/shows/${show.slug}/edit/tables?table=${c.id}#table-${c.id}`,
        text: `${boothName(c.booth)} at ${show.name} has ${ask.off ? `a name that visitors do not read: it accuses others, or looks like yours, ShowSwap’s or a place in the hall. They read “${c.name}”` : "the name or the number of another table in its name. It stands there as it is"}. The vendor is asked for another. You need not do anything.`,
      });
    }
  }
}
