// The invitation of one line of the organizer's list. Its link has a code, and booth and shop are read from the list (./paper-list), so nobody can
// put words or another number into it. It works for one account. The organizer gave that booth away, so it goes to whoever has the link. A table
// that has the number loses it, however it came there, and is told, and so is the organizer. Only the organizer's own table and one they said is that
// vendor stay. Under another name than the list has, the organizer is asked whether it is the same vendor. Without a working code everything here is the short way in as it always was.
import { tablesOf } from "@/lib/booths";
import { getDb } from "@/lib/db";
import { isNoBooth } from "@/lib/floormap";
import { asksWho, lineOf, sameBooth, shopOn, shortBooth, type PaperLine } from "@/lib/paper-list";
import type { Show, ShowVendor } from "@/lib/types";
import { ClosedHereError } from "./errors";
import { getUser } from "./accounts";
import { tableMoved } from "./moved";
import { notify } from "./notifications";
import { assertNameFree } from "./own-line";
import { invitedLine, lineJoined, lineUnjoined } from "./paper-list";
import { BoothTakenError, boothHolders, openQuickTable } from "./quick";
import { getShow } from "./shows";
import { assertActive } from "./standing";
import { openBooth } from "./stops";
import { nowIso, tx } from "./util";
import { getRegistration } from "./vendors";
import { settleTables } from "./which-table";

/** The booth and the shop of that line. "used": another account has joined with it. Null: no such invitation. */
export function invitedAs(show: Show, code: string, userId = 0): { booth: string; name: string } | "used" | null {
  const of = userId === show.organizer_id ? null : invitedLine(show, code, userId);
  return of && (of.used ? "used" : { booth: shortBooth(of.line.booth), name: shopOn(of.line) });
}
/** The tables at the booth of this invitation: `out` give the number back, `stay` do not. Null when somebody asks for another booth with it. */
function atBooth(show: Show, booth: string, code: string, userId: number) {
  const of = userId === show.organizer_id || isNoBooth(booth) ? null : invitedLine(show, code, userId);
  if (!of || of.used || !sameBooth(of.line.booth, booth)) return null;
  const boss = getRegistration(show.organizer_id, show.id)?.id, stays = (h: { show_vendor_id: number }) => h.show_vendor_id === boss || of.stays(h.show_vendor_id), all = boothHolders(show.id, of.line.booth, userId);
  return { out: all.filter((h) => !stays(h)), stay: all.filter(stays) };
}
/** Before there is an account: can this name and this number have a table here? */
export function assertTableFree(show: Show, name: string, booth: string, code = ""): void {
  const at = atBooth(show, booth, code, 0), holder = at ? undefined : boothHolders(show.id, booth)[0];
  if (holder) throw new BoothTakenError(holder);
  try {
    assertNameFree(show, name, booth, 0, undefined, at?.out.map((h) => h.show_vendor_id));
  } catch (e) {
    if (!at || !(e instanceof ClosedHereError) || e.what !== "booth") throw e;
  }
}
const personOf = (showVendorId: number) => (getDb().prepare("SELECT user_id FROM show_vendors WHERE id = ?").get(showVendorId) as { user_id: number }).user_id;
/** A table loses this number, keeps its others and its cards, and is told. */
function giveBack(show: Show, tableId: number, had: string, booth: string, when: string): void {
  const left = tablesOf(had).filter((t) => !sameBooth(t, booth)).join(", "), user_id = personOf(tableId);
  getDb().prepare("UPDATE show_vendors SET booth = ? WHERE id = ?").run(left, tableId);
  // What the organizer had corrected there is over, and says nothing about the next number.
  getDb().prepare("DELETE FROM booth_fixes WHERE show_vendor_id = ?").run(tableId);
  settleTables(tableId);
  tableMoved(show, { id: tableId, user_id, name: getUser(user_id)!.name }, had, left, 0);
  notify(personOf(tableId), { kind: "organizer", dedupeKey: `organizer:${tableId}:given:${when}`, href: `/my-shows/${show.slug}#booth`, text: `Booth ${booth} at ${show.name}: This number was given to another table. If you have booked a table, ask the organizer. Your cards are still in your case.` });
}
/** openQuickTable, for somebody who came by such a link. */
export function openInvited(userId: number, showId: number, booth: string, code = ""): ShowVendor {
  assertActive(userId);
  const show = getShow(showId), as = show && !getRegistration(userId, showId) ? invitedAs(show, code, userId) : null;
  if (!show || !as || as === "used") return openQuickTable(userId, showId, booth);
  return tx(() => {
    const at = atBooth(show, booth, code, userId), stay = at?.stay[0], when = nowIso(), line = invitedLine(show, code, userId)!.line;
    if (at) openBooth(show.id, line.booth);
    for (const h of at?.out ?? []) giveBack(show, h.show_vendor_id, h.booth, booth, when);
    // Two lines of the list at one booth, or a table the organizer is sure of: this one joins too, and gets its number from the organizer.
    const reg = openQuickTable(userId, showId, stay ? "" : booth), { name } = getDb().prepare("SELECT name FROM users WHERE id = ?").get(userId) as { name: string };
    lineJoined(show, code, userId, reg.id);
    const tell = (about: number, key: string, text: string, to = `?table=${about}#table-${about}`) => notify(show.organizer_id, { kind: "organizer", dedupeKey: `organizer:${about}:${key}:${when}`, href: `/shows/${show.slug}/edit/tables${to}`, text });
    for (const h of at?.out ?? []) tell(h.show_vendor_id, "given", `${name} joined ${show.name} with your invitation and has booth ${reg.booth}. ${h.name} had that number before. Tell ${h.name} theirs, or put it right under Your tables.`);
    if (stay) tell(reg.id, "shared", `${name} joined ${show.name} with your invitation for booth ${line.booth}, where ${stay.name} is already. ${name} has no number yet: give them one under Your tables.`);
    if (asksWho({ ...line, used: userId }, name)) tell(reg.id, "who", `${name} used the invitation for ${lineOf(line)}${line.booth && `, ${line.booth}`}, at ${show.name}. Same vendor? Say so under Your tables.`, "#paper-who");
    return reg;
  });
}
/** "No, not them": the booth goes back too, and the line has a new invitation. Says what was done. */
export function notThem(userId: number, showId: number, seen: PaperLine): string {
  assertActive(userId);
  return tx(() => {
    const id = lineUnjoined(userId, showId, seen), show = getShow(showId)!, reg = id ? (getDb().prepare("SELECT sv.booth, u.name FROM show_vendors sv JOIN users u ON u.id = sv.user_id WHERE sv.id = ?").get(id) as { booth: string; name: string } | undefined) : undefined;
    const has = reg !== undefined && !isNoBooth(reg.booth) && sameBooth(reg.booth, seen.booth);
    if (has) giveBack(show, id, reg.booth, shortBooth(seen.booth), nowIso());
    return has ? `${reg.name} does not have booth ${seen.booth} any more, and has been told.` : `${reg?.name ?? "That table"} does not count for this line any more.`;
  });
}
