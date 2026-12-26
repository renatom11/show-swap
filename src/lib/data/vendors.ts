import { getDb } from "@/lib/db";
import { nextNumber } from "@/lib/db/numbers";
import { isNoBooth } from "@/lib/floormap";
import { piecesOf } from "@/lib/several";
import { aboutGrading, noCards } from "@/lib/tables/none";
import { isSoldCopy } from "./handed";
import type { CaseEntry, Show, ShowVendor } from "@/lib/types";
import { getCase } from "./case";
import { leavingPhotos } from "./case-photo";
import { NotAllowedError, NotFoundError, ValidationError } from "./errors";
import { leavingCase, leavingTables } from "./leaving";
import { assertNoneLent } from "./lent-settle";
import { leavingLine } from "./line";
import { settleLoopsOf } from "./loop-settle";
import { backInCase } from "./kept-sales";
import { getShow } from "./shows";
import { getUser, updateProfile } from "./accounts";
import { assertNameFree, assertNameOwn, assertLine, assertOwnLine, assertOwnProfile } from "./own-line";
import { tableMoved } from "./moved";
import { notify } from "./notifications";
import { linesAt, nameAt } from "./old-names";
import { assertOpenHere } from "./stops";
import { LEFT_MARK, offByOrganizer, tx } from "./util";
import { assertActive } from "./standing";
import { cardsIn, compareNocase, isThere, listedCases, listedIn, type OpenCase } from "./sheets";
import { readFirst } from "./strangers";
import { settleTables } from "./which-table";
import { shownOf } from "./part";

/** A registration joined with the vendor's profile and case counts. */
export type VendorSummary = ShowVendor & {
  name: string;
  bio: string;
  /** The link on their case. Only on getVendor. */
  channel?: string;
  /** They take no messages from new people (./strangers). Only on getVendor. */
  quiet?: boolean;
  card_count: number;
  /** Of those, what is still there: not sold and not traded. */
  open_count: number;
  on_floor_count: number;
  behind_case_count: number;
  off_site_count: number;
};

/** One of my registrations joined with its show. */
export type MyShow = Show & { show_vendor_id: number; booth: string; blurb: string; /** 2: no cards here at all (src/lib/tables/none.ts). */ partial: number; card_count: number; case: CaseCount };
/** What is still there, and what was sold or traded: that stays listed, copies one by one. */
export interface CaseCount { there: number; gone: number; /** With several copies of a card among them: how many pieces that is. The vendor's business (./copies-shown.ts), so it is in nothing a visitor gets. */ pieces?: number }
export function countCase(showVendorId: number, userId: number): CaseCount {
  const all = listedIn(showVendorId, userId), open = all.filter(isThere), there = open.length;
  const cards = cardsIn(showVendorId), pieces = piecesOf(open.flatMap((c) => { const x = cards.get(c.card_id); return x ? [{ quantity: shownOf(x.quantity, c.part), lent: x.owner_id !== userId }] : []; }));
  return { there, gone: all.length - there, ...(pieces > there && { pieces }) };
}

const behind = (c: OpenCase) => (isNoBooth(c.booth) ? (c.cards.length ? 1 : 2) : 0);
/** `typed` and `off` stay here: these go to pages as they are. */
function summary({ cards, typed: _typed, off: _off, ...reg }: OpenCase): VendorSummary {
  void _typed; void _off;
  const at = { on_floor: 0, behind_case: 0, off_site: 0 };
  const open = cards.filter(isThere);
  for (const c of open) at[c.location]++;
  return { ...reg, card_count: cards.length, open_count: open.length, on_floor_count: at.on_floor, behind_case_count: at.behind_case, off_site_count: at.off_site };
}

/** Register as a vendor for a show. Registering again just updates the booth and blurb (the case is kept). */
export function registerForShow(userId: number, showId: number, booth = "", blurb = ""): ShowVendor {
  assertActive(userId);
  const db = getDb();
  const show = getShow(showId);
  if (!show) throw new NotFoundError("Show not found");
  const had = getRegistration(userId, showId);
  if (offByOrganizer(had?.removed_at)) throw new NotAllowedError(`The organizer of ${show.name} took your table off this show. Write to them on the show’s page: they can let you back`);
  if (!had && show.called_off) throw new ValidationError("The organizer has called this show off");
  // Somebody who has a table here keeps the name they came with.
  if (had) { if ((booth ?? "").trim() !== had.booth) assertOpenHere(show, userId, { booth }, had.id); assertNameOwn(userId, showId, booth ?? ""); }
  else assertNameFree(show, getUser(userId)!.name, booth ?? "", userId);
  assertOwnProfile(userId, showId, booth ?? "");
  assertOwnLine(userId, showId, booth ?? "", blurb ?? "");
  return tx(() => {
    db.prepare(
      `INSERT INTO show_vendors (id, show_id, user_id, booth, blurb) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (show_id, user_id) DO UPDATE SET booth = excluded.booth, blurb = excluded.blurb`,
    ).run(nextNumber("show_vendors"), showId, userId, (booth ?? "").trim(), (blurb ?? "").trim());
    if (had && had.booth !== (booth ?? "").trim()) { settleTables(had.id); moved(show, had, (booth ?? "").trim()); }
    const reg = getRegistration(userId, showId)!;
    if (!had || had.removed_at) backInCase(userId, reg.id, showId, reg.booth);
    return reg;
  });
}

const moved = (show: Show, reg: ShowVendor, booth: string) => tableMoved(show, { ...reg, name: getUser(reg.user_id)!.name }, reg.booth, booth, reg.user_id);
/** Join under another name, because a table there has theirs already: the account gets it, or neither happens. */
export function joinUnder<T>(userId: number, name: string, join: () => T): T {
  assertActive(userId);
  return tx(() => {
    if (name.trim() && name.trim() !== getUser(userId)?.name) updateProfile(userId, { name });
    return join();
  });
}

/** Vendor only (the registration must be yours). */
export function updateRegistration(userId: number, showVendorId: number, patch: { booth?: string; blurb?: string }): ShowVendor {
  assertActive(userId);
  const reg = getDb().prepare("SELECT * FROM show_vendors WHERE id = ?").get(showVendorId) as ShowVendor | undefined;
  if (!reg) throw new NotFoundError("Registration not found");
  if (reg.user_id !== userId) throw new NotAllowedError("That registration belongs to another vendor");
  const booth = patch.booth !== undefined ? patch.booth.trim() : reg.booth, blurb = patch.blurb !== undefined ? patch.blurb.trim() : reg.blurb;
  if (booth !== reg.booth) assertOpenHere(getShow(reg.show_id)!, userId, { booth }, reg.id);
  if (patch.booth !== undefined || patch.blurb !== undefined) assertNameOwn(userId, reg.show_id, booth);
  if (booth !== reg.booth || blurb !== reg.blurb) assertOwnLine(userId, reg.show_id, booth, blurb, patch.blurb === undefined);
  // Visitors do not read it as it is, so it is not saved again either.
  else if (patch.blurb !== undefined) assertLine(userId, reg.show_id, blurb);
  getDb().prepare("UPDATE show_vendors SET booth = ?, blurb = ? WHERE id = ?").run(booth, blurb, showVendorId);
  if (booth !== reg.booth) { settleTables(showVendorId); moved(getShow(reg.show_id)!, reg, booth); }
  if (blurb !== reg.blurb && noCards(reg)) tellGrading(showVendorId);
  return getDb().prepare("SELECT * FROM show_vendors WHERE id = ?").get(showVendorId) as ShowVendor;
}
/** Somebody who takes other people's cards along should be known to whoever runs the show. One alert for a table, however often its line changes. */
export function tellGrading(showVendorId: number): void {
  const reg = getDb().prepare("SELECT * FROM show_vendors WHERE id = ?").get(showVendorId) as ShowVendor | undefined, show = reg && getShow(reg.show_id);
  if (!reg || !show?.organizer_id || show.organizer_id === reg.user_id || reg.removed_at || !noCards(reg) || !aboutGrading(reg.blurb)) return;
  notify(show.organizer_id, {
    kind: "organizer", dedupeKey: `organizer:${reg.id}:grading`, href: `/shows/${show.slug}/edit/tables?table=${reg.id}#table-${reg.id}`,
    text: `${nameAt(show.id, reg.user_id, getUser(reg.user_id)!.name)} says it takes cards in for grading. Do you know them?`,
  });
}

/** Withdraw from a show: deletes your registration, your case for that show and its reservations. No-op if not registered. Not while somebody else's card is on record there. */
export function leaveShow(userId: number, showId: number): void {
  tx(() => {
    const reg = getRegistration(userId, showId);
    if (reg) assertNoneLent(reg.id);
    if (reg) leavingCase((getDb().prepare("SELECT id FROM show_cards WHERE show_vendor_id = ?").all(reg.id) as { id: number }[]).map((r) => r.id), true);
    if (reg) leavingPhotos(reg.id);
    if (reg) leavingLine(reg.id);
    // A case that was taken down keeps its row, empty: leaving and registering again must not put it back up.
    if (reg?.removed_at) {
      getDb().prepare("DELETE FROM show_cards WHERE show_vendor_id = ?").run(reg.id);
      if (offByOrganizer(reg.removed_at)) getDb().prepare("UPDATE show_vendors SET removed_at = ?, blurb = '' WHERE id = ?").run(`${LEFT_MARK}${reg.removed_at.split(":").slice(1).join(":")}`, reg.id);
    } else if (reg) {
      leavingTables([reg.id]);
      getDb().prepare("DELETE FROM show_vendors WHERE show_id = ? AND user_id = ?").run(showId, userId);
    }
  });
  settleLoopsOf(userId);
}

/** My registration for a show, or null. */
export function getRegistration(userId: number, showId: number): ShowVendor | null {
  return (
    (getDb().prepare("SELECT * FROM show_vendors WHERE show_id = ? AND user_id = ?").get(showId, userId) as ShowVendor | undefined) ?? null
  );
}

/** Every show I am registered for, soonest first. */
export function listMyShows(userId: number): MyShow[] {
  return (getDb()
    .prepare(
      `SELECT s.*, sv.id AS show_vendor_id, sv.booth AS booth, sv.blurb AS blurb, sv.partial AS partial
       FROM show_vendors sv JOIN shows s ON s.id = sv.show_id
       WHERE sv.user_id = ? AND s.removed_at = '' AND sv.removed_at NOT LIKE '${LEFT_MARK}%' ORDER BY s.starts_on, s.id`,
    )
    .all(userId) as Omit<MyShow, "card_count" | "case">[]).map((s) => ({ ...s, card_count: listedIn(s.show_vendor_id, userId).filter((c) => !c.copy).length, case: countCase(s.show_vendor_id, userId) }));
}

/** The number that stands by a vendor's name, the same on every page: what is still there, and after the show what was. */
export const casesSay = (v: Pick<VendorSummary, "card_count" | "open_count">, past: boolean): number => (past ? v.card_count : v.open_count);

/** Vendors at a show, by booth then name (public). Those without a number come after the others, and last whoever shows no cards either. */
export function listVendors(showId: number): VendorSummary[] {
  return listedCases(showId).sort((a, b) => behind(a) - behind(b) || compareNocase(a.booth, b.booth) || compareNocase(a.name, b.name)).map(summary);
}

export function getVendor(showVendorId: number): VendorSummary | null {
  const reg = getDb().prepare("SELECT sv.*, u.name AS name, u.bio AS bio, u.channel AS channel, u.first_from FROM show_vendors sv JOIN users u ON u.id = sv.user_id WHERE sv.id = ? AND sv.removed_at = ''").get(showVendorId) as (Omit<OpenCase, "cards"> & { first_from: string }) | undefined;
  if (!reg) return null;
  const { first_from, ...rest } = linesAt(reg);
  return { ...summary({ ...rest, name: nameAt(reg.show_id, reg.user_id, reg.name), cards: listedIn(reg.id, reg.user_id).filter((c) => !c.copy) }), ...(readFirst(first_from) && { quiet: true }) };
}

/** A vendor's public virtual display case for one show. Null when the registration does not exist. */
export function getVendorCase(showVendorId: number): { vendor: VendorSummary; show: Show; entries: CaseEntry[] } | null {
  const vendor = getVendor(showVendorId);
  if (!vendor) return null;
  const show = getDb().prepare("SELECT * FROM shows WHERE id = ?").get(vendor.show_id) as Show;
  return { vendor, show, entries: getCase(showVendorId).filter((e) => !isSoldCopy(e) && !e.gone_qty) };
}
