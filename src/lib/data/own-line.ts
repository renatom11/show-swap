// What a vendor writes where visitors read it is about their own table (src/lib/look-alike.ts says when a line is about another one). The line
// of a table may not name another vendor of the show. A profile and the name of an account go along to every show, so there only what is plainly
// said about somebody counts. Asked when it is written: a line that stood there before a vendor came stays.
import { getDb } from "@/lib/db";
import { isNoBooth } from "@/lib/floormap";
import { showPhase } from "@/lib/format";
import { blamesAll, blamesSome, claimsShow, pointsAt, saysShowSwap, saysThisOff, similarVendorName, speaksOf, swears, vendorKey, withTown, type About, type Hall } from "@/lib/look-alike";
import { NO_PRICES, namesPrice } from "@/lib/sell/kinds";
import { noCards } from "@/lib/tables/none";
import type { Show } from "@/lib/types";
import { NameTakenError, OtherTableError, ValidationError } from "./errors";
import { getShowMap } from "./maps";
import { notify } from "./notifications";
import { assertKindName, assertNotPosing, lineOff, sameShop, titleAsk, titleWords } from "./old-names";
import { onPaper } from "./paper-list";
import { listedCases, openCases } from "./sheets";
import { assertActive } from "./standing";
import { assertOpenHere } from "./stops";
import { onCards } from "./vouch";

type At = Pick<Show, "id" | "name" | "organizer_id" | "city" | "region">;
const showAt = (id: number) => getDb().prepare("SELECT id, name, organizer_id, city, region FROM shows WHERE id = ?").get(id) as At;
/** What only the organizer may write where visitors read it: that they run the show, that its fees are paid here, that it is off. */
function assertNoClaim(show: At, userId: number, ...lines: string[]): void {
  if (show.organizer_id !== userId && lines.some((l) => l && (claimsShow(l) || saysThisOff(l, show.name)))) throw new ValidationError("Only the organizer of this show can write that. Write about your own table");
}

type Other = { id: number; name: string; booth: string };
type Tables = Omit<Hall, "others"> & { others: Other[] };
const hallOf = (showId: number, userId: number, booth: string, name: string): Tables => ({
  name, booth, labels: getShowMap(showId)?.booths.map((b) => b.label) ?? [],
  // Not from the cases (./sheets): whoever joins has just changed those, and they hold every card.
  others: getDb().prepare("SELECT sv.id, u.name, sv.booth FROM show_vendors sv JOIN users u ON u.id = sv.user_id WHERE sv.show_id = ? AND sv.removed_at = '' AND sv.user_id <> ?").all(showId, userId) as Other[],
});
const why = (a: About, where: string) =>
  a.kind === "name" ? `Write about your own table. ${a.what} is another vendor at ${where}` : `Write about your own table. ${a.what} is another table at ${where}. If you mean a card, write “card ${a.what}”`;
const personOf = (userId: number) => getDb().prepare("SELECT name, bio FROM users WHERE id = ?").get(userId) as { name: string; bio: string };

/**
 * One name, two tables: the second one says what tells them apart. A table that stands on the organizer's own list with this name and number
 * keeps the plain name, whoever came first. Before a table is public, before there is an account (`userId` 0), and when an account gets another name.
 */
export function assertNameFree(show: At, name: string, booth: string, userId = 0, where?: string, /** Tables that are about to lose their number (./invited). */ without: readonly number[] = []): void {
  assertNotPosing(name, userId, show);
  assertOpenHere(show, userId, { name, booth });
  const hall = hallOf(show.id, userId, booth, name);
  for (const o of hall.others) if (without.includes(o.id)) o.booth = "";
  ownName(hall, where);
  nameFree(show, hall, where);
}
function ownName(hall: Tables, where?: string): void {
  const at = pointsAt(hall.name, hall, onCards);
  if (at) throw new OtherTableError(at.kind === "booth" ? `booth ${at.what}` : at.what, where);
  const all = blamesAll(hall.name);
  if (all) throw new OtherTableError(all, where);
  assertKindName(hall.name);
}
/** When a table is saved: a name from before this was asked. It stays as it is until its owner writes another. */
export function assertNameOwn(userId: number, showId: number, booth: string): void {
  const { name } = personOf(userId);
  assertNotPosing(name, userId, showAt(showId));
  ownName(hallOf(showId, userId, booth, name));
}
/** `own`: their table there, when it is an account that gets another name, and `was`, the name until now. Whoever had it first may write it in another way. */
function nameFree(show: Pick<Show, "id" | "organizer_id">, hall: Tables, where?: string, own?: { id: number; was: string }): void {
  const said = speaksOf(hall.name, { ...hall, name: "" }, false, onCards);
  const twins = hall.others.filter((o) => sameShop(o.name, hall.name, show.id) && !(own && o.id > own.id && sameShop(own.was, hall.name, show.id)) || said?.kind === "name" && o.name === said.what);
  const twin = twins.length && onPaper(show, hall) ? twins.find((t) => onPaper(show, t)) : twins[0];
  if (!twin) return;
  throw new NameTakenError({ show_vendor_id: twin.id, name: twin.name, booth: isNoBooth(twin.booth) ? "" : twin.booth }, withTown(hall.name), where);
}

export interface NameTwins { id: number; user_id: number; name: string; booth: string }
/** Other tables of this show with the same name or a similar one. It stands on the pages of both, in the same words, and says nothing about either. */
export function nameTwins(showId: number, of: { id: number; name: string }): NameTwins[] {
  return listedCases(showId).filter((c) => c.id !== of.id && similarVendorName(c.name, of.name)).slice(0, 3).map((c) => ({ id: c.id, user_id: c.user_id, name: c.name, booth: isNoBooth(c.booth) ? "" : c.booth }));
}
/** "That table uses my name": the organizer hears it, once for each table. Only from somebody who has a table there with such a name. */
export function askAboutName(userId: number, showVendorId: number): void {
  assertActive(userId);
  const row = getDb().prepare("SELECT show_id FROM show_vendors WHERE id = ? AND removed_at = ''").get(showVendorId) as { show_id: number } | undefined, show = row && getDb().prepare("SELECT * FROM shows WHERE id = ? AND removed_at = ''").get(row.show_id) as Show | undefined;
  const mine = show && openCases(show.id).find((c) => c.user_id === userId), theirs = mine && nameTwins(show.id, mine).find((t) => t.id === showVendorId);
  if (!show || !mine || !theirs) throw new ValidationError("That is only for a table with a name like yours, at a show where you have one too");
  if ([userId, theirs.user_id].includes(show.organizer_id)) throw new ValidationError("The organizer of this show is one of the two");
  const at = (booth: string) => (isNoBooth(booth) ? "no booth number" : `booth ${booth}`);
  notify(show.organizer_id, {
    kind: "organizer", dedupeKey: `organizer:name:${mine.id}:${theirs.id}`, href: `/shows/${show.slug}/edit/tables?table=${theirs.id}#table-${theirs.id}`,
    text: `${mine.name} (${at(mine.booth)}) says that another table at ${show.name} uses their name: ${theirs.name} (${at(theirs.booth)}). Ask at both tables. Under Your tables you can take one off your show.`,
  });
}

const LINE_SAYS = { price: NO_PRICES, show: "This line is about your own table. Only the organizer of this show can write that" };
/** What nobody writes at a table, whoever else is there. Also when it stays as it was: visitors do not read it (linesOff). */
export function assertLine(userId: number, showId: number, line: string, none = noCards(getDb().prepare("SELECT partial FROM show_vendors WHERE user_id = ? AND show_id = ?").get(userId, showId) as { partial: number } | undefined)): void {
  const off = lineOff(line, personOf(userId).name, showAt(showId), userId, true, none);
  if (off) throw new ValidationError(off === "blame" ? `This line is about your own table. This speaks badly of ${blamesAll(line) ? `others (${blamesAll(line)})` : "people"}` : LINE_SAYS[off]);
}
/** A line of their table at one show. `booth`: the number they have, or are about to have. `kept`: only the number is new, and whom the old line is about can change with it. */
export function assertOwnLine(userId: number, showId: number, booth: string, line: string, kept = false): void {
  if (!line.trim() && booth.trim().length < 4) return;
  if (!kept) assertLine(userId, showId, line);
  assertNoClaim(showAt(showId), userId, booth);
  const hall = hallOf(showId, userId, booth, personOf(userId).name);
  // The field for the number can hold words too. Two vendors at one table both write its number, so only what is said about somebody counts.
  const about = speaksOf(line, hall, true, onCards) ?? speaksOf(booth.replace(/\b(?:at|booths?|tables?|stands?)\b/gi, " "), { ...hall, booth: "" }, false, onCards);
  if (about) throw new ValidationError(why(about, "this show"));
}
const WARES = /\b(?:deals?|bargains?|sales?|sells?|selling|buy(?:s|ing)?|sold|cheap(?:er|est)?|singles|slabs|wax|boxes|packs|inventory|half off|discounts?|giveaways?|best|great|huge)\b/i;
/**
 * The organizer's word to everybody (./organizer): about the show, and for all of it. No price, no bad word about anybody, and no advertising for one table: the name
 * of a vendor is never in it, their own neither, and a booth only as a place ("The raffle is at booth 12").
 */
export function assertForAll(show: Show, words: string): void {
  if (namesPrice(words)) throw new ValidationError("Leave out prices and percentages");
  const bad = titleAsk(show.organizer_id, { name: "", venue: "", city: "", description: words });
  if (bad) throw new ValidationError(titleWords(bad));
  if (swears(words) || blamesSome(words)) throw new ValidationError("This speaks badly of people");
  if (saysShowSwap(words)) throw new ValidationError("This comes from you, the organizer. Leave out ShowSwap");
  const about = speaksOf(words, { ...hallOf(show.id, 0, "", ""), booth: "", name: show.name }, true, onCards);
  if (about?.kind === "name" || WARES.test(words) && (about || /\b(?:booth|table|stand)\s*#?\s*\w{0,2}\d|\b(?:my|our) (?:booth|table|stand)\b/i.test(words))) throw new ValidationError(`Everybody reads this, so it is about the show and not about one table${about?.kind === "name" ? ` (${about.what})` : ""}`);
}
/** Before a table is public: the name and the profile that come with it. */
export function assertOwnProfile(userId: number, showId: number, booth: string): void {
  const { name, bio } = personOf(userId);
  assertNoClaim(showAt(showId), userId, bio);
  const about = said(hallOf(showId, userId, booth, name), name, bio);
  if (about) throw new ValidationError(`${why(about, "this show")}. It is in your name or your profile. Change it under Account, then join`);
}
/** Another table's number in the name, or anything about somebody in the profile. Another table's name in the name is a question of its own (nameFree). */
const said = (hall: Hall, name: string, bio: string) => { const own = speaksOf(name, { ...hall, name: "" }, false, onCards); return own?.kind === "booth" ? own : speaksOf(bio, hall, false, onCards); };
/** Words that show at every table of theirs: at the shows that are not over. `name`: also when it stays what it was, for one from before this was asked. */
export function assertOwnWords(userId: number, { name, words, same = "" }: { name?: string; words: string; /** Not changed, and refused all the same when visitors do not read it. */ same?: string }): void {
  if (name === undefined && !words.trim()) return;
  const tables = getDb().prepare("SELECT s.id, s.name, s.starts_on, s.ends_on, s.timezone, s.organizer_id, s.city, s.region, sv.booth, sv.id AS own FROM show_vendors sv JOIN shows s ON s.id = sv.show_id WHERE sv.user_id = ? AND s.removed_at = ''").all(userId) as (Pick<Show, "id" | "name" | "starts_on" | "ends_on" | "timezone" | "organizer_id" | "city" | "region"> & { booth: string; own: number })[];
  for (const t of tables) {
    if (showPhase(t) === "past") continue;
    const was = personOf(userId).name, hall = hallOf(t.id, userId, t.booth, name ?? was);
    if (name !== undefined) ownName(hall, t.name);
    // Written in another way, it is still the name they have.
    if (name !== undefined && vendorKey(name) !== vendorKey(was)) { assertNotPosing(name, userId, t); assertOpenHere(t, userId, { name }, t.own); nameFree(t, hall, t.name, { id: t.own, was }); }
    assertNoClaim(t, userId, words, same);
    const about = said(hall, name ?? "", words);
    if (about) throw new ValidationError(why(about, t.name));
  }
}
