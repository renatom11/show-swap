// The invitation of one line of the organizer's list. Its link has a code, and booth and shop are read from the list (./paper-list), so nobody can
// put words or another number into it. It works for one account. The organizer gave that booth away, so it goes to whoever has the link: a table
// that only typed the number loses it, and is told, and so is the organizer. Without a working code everything here is the short way in as it always was.
import { tablesOf } from "@/lib/booths";
import { getDb } from "@/lib/db";
import { isNoBooth } from "@/lib/floormap";
import { sameBooth, shopOn, shortBooth } from "@/lib/paper-list";
import type { Show, ShowVendor } from "@/lib/types";
import { notify } from "./notifications";
import { assertNameFree } from "./own-line";
import { invitedLine, lineJoined } from "./paper-list";
import { BoothTakenError, boothHolders, openQuickTable } from "./quick";
import { getShow } from "./shows";
import { assertActive } from "./standing";
import { nowIso, tx } from "./util";
import { getRegistration } from "./vendors";
import { settleTables } from "./which-table";

/** The booth and the shop of that line. "used": another account has joined with it. Null: no such invitation. */
export function invitedAs(show: Show, code: string, userId = 0): { booth: string; name: string } | "used" | null {
  const of = userId === show.organizer_id ? null : invitedLine(show, code, userId);
  return of && (of.used ? "used" : { booth: shortBooth(of.line.booth), name: shopOn(of.line) });
}
/** The tables that have to give the number of this invitation back. None when somebody asks for another booth with it. */
function inTheWay(show: Show, booth: string, code: string, userId: number) {
  const of = userId === show.organizer_id || isNoBooth(booth) ? null : invitedLine(show, code, userId);
  if (!of || of.used || !sameBooth(of.line.booth, booth)) return [];
  const boss = getRegistration(show.organizer_id, show.id)?.id;
  return boothHolders(show.id, of.line.booth, userId).filter((h) => h.show_vendor_id !== boss && !of.stays(h.show_vendor_id));
}
/** Before there is an account: can this name and this number have a table here? */
export function assertTableFree(show: Show, name: string, booth: string, code = ""): void {
  const go = inTheWay(show, booth, code, 0).map((h) => h.show_vendor_id), holder = boothHolders(show.id, booth).find((h) => !go.includes(h.show_vendor_id));
  if (holder) throw new BoothTakenError(holder);
  assertNameFree(show, name, booth, 0, undefined, go);
}
/** openQuickTable, for somebody who came by such a link. */
export function openInvited(userId: number, showId: number, booth: string, code = ""): ShowVendor {
  assertActive(userId);
  const show = getShow(showId), as = show && !getRegistration(userId, showId) ? invitedAs(show, code, userId) : null;
  if (!show || !as || as === "used") return openQuickTable(userId, showId, booth);
  return tx(() => {
    const out = inTheWay(show, booth, code, userId), when = nowIso();
    for (const h of out) {
      // Of several tables they keep the others.
      getDb().prepare("UPDATE show_vendors SET booth = ? WHERE id = ?").run(tablesOf(h.booth).filter((t) => !sameBooth(t, booth)).join(", "), h.show_vendor_id);
      settleTables(h.show_vendor_id);
    }
    const reg = openQuickTable(userId, showId, booth), { name } = getDb().prepare("SELECT name FROM users WHERE id = ?").get(userId) as { name: string };
    lineJoined(show, code, userId, reg.id);
    for (const h of out) {
      const { user_id } = getDb().prepare("SELECT user_id FROM show_vendors WHERE id = ?").get(h.show_vendor_id) as { user_id: number };
      notify(user_id, { kind: "organizer", dedupeKey: `organizer:${h.show_vendor_id}:given:${when}`, href: `/my-shows/${show.slug}#organizer`, text: `Booth ${reg.booth} at ${show.name}: This number was given to another table. The organizer tells you yours. Your cards are still in your case.` });
      notify(show.organizer_id, { kind: "organizer", dedupeKey: `organizer:${h.show_vendor_id}:given:${when}`, href: `/shows/${show.slug}/edit/tables?table=${h.show_vendor_id}#table-${h.show_vendor_id}`, text: `${name} joined ${show.name} with your invitation and has booth ${reg.booth}. ${h.name} had typed that number before. Tell ${h.name} theirs, or put it right under Your tables.` });
    }
    return reg;
  });
}
