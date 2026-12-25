// An organizer asks a vendor to a show whose hall lacks what that vendor showed somewhere else (./hall-gaps).
//
// So that it stays worth reading:
// - Only vendors this page suggested, one tap for each, never by itself. One invitation for a show and vendor, whatever became of it.
// - At most MAX_INVITES for a show, MAX_MONTH a month from one organizer, MAX_RECEIVED a month to one vendor from all of them.
// - "No thanks" ends it, and that organizer cannot ask again for NO_AGAIN_DAYS, about another show either.
// - Not from an account that is paused or in its first days, and not between two people of whom one has blocked the other.
// - A vendor can switch all invitations off, here or on the account page.
// Somebody who cannot be asked is simply not in the list, and a tap that comes too late says the same whatever the reason was.
import { getDb } from "@/lib/db";
import { showPhase, type Clock } from "@/lib/format";
import { whyLines, type GapCount, type Why } from "@/lib/hall-gaps/words";
import type { Show } from "@/lib/types";
import { NotFoundError, ValidationError } from "./errors";
import { gapsAt, ownShow, type StoredGap } from "./hall-gaps";
import { endInvites, inviteKey } from "./invites-end";
import { notify } from "./notifications";
import { SETTLED_DAYS } from "./small-groups";
import { assertActive, closedTo } from "./standing";
import { nowIso, tx } from "./util";
import { getRegistration, registerForShow } from "./vendors";

export const MAX_INVITES = 10;
const MAX_MONTH = 20, MAX_RECEIVED = 5, MONTH_DAYS = 30;
export const NO_AGAIN_DAYS = 90;
/** Vendors shown for one gap. */
const MOST_SHOWN = 3;
const DAY_MS = 86_400_000;
const daysAgo = (at: Clock, n: number) => new Date((at instanceof Date ? at : new Date(at)).getTime() - n * DAY_MS).toISOString();

type Status = "open" | "no" | "joined" | "ended";
interface Row { show_id: number; vendor_id: number; organizer_id: number; why: string; status: Status; made_at: string }

/** A vendor who showed what is missing. All of it can be read on that show's page. */
export interface Invitee { show_vendor_id: number; vendor: string; cards: number; show_name: string; show_slug: string }
/** Somebody who was asked. "waiting" also stands for one that a block or a switch ended, "no" also for a vendor who signed up and left again. */
export interface Invited { vendor: string; kind: string; form: GapCount["form"]; state: "waiting" | "no" | "joined" }
interface Found extends Invitee { user_id: number }

/** Out of these vendors, the ones this organizer cannot ask about this show. */
function closedToInvites(show: Show, vendors: readonly number[], at: Clock): Set<number> {
  const db = getDb(), ids = JSON.stringify(vendors);
  const rows = (sql: string, ...params: (string | number)[]) => (db.prepare(sql).all(...params) as { id: number }[]).map((r) => r.id);
  return new Set([
    show.organizer_id, ...closedTo(show.organizer_id),
    ...rows("SELECT user_id AS id FROM invite_optouts WHERE user_id IN (SELECT value FROM json_each(?))", ids),
    ...rows("SELECT user_id AS id FROM show_vendors WHERE show_id = ? AND user_id IN (SELECT value FROM json_each(?))", show.id, ids),
    ...rows("SELECT vendor_id AS id FROM show_invites WHERE vendor_id IN (SELECT value FROM json_each(?)) AND (show_id = ? OR (organizer_id = ? AND status = 'no' AND answered_at > ?))", ids, show.id, show.organizer_id, daysAgo(at, NO_AGAIN_DAYS)),
    ...rows("SELECT vendor_id AS id FROM show_invites WHERE vendor_id IN (SELECT value FROM json_each(?)) AND made_at > ? GROUP BY vendor_id HAVING COUNT(*) >= ?", ids, daysAgo(at, MONTH_DAYS), MAX_RECEIVED),
  ]);
}

/** The vendors that were counted for these gaps and can still be asked. Names and shows as they are now; a case that was taken down is not there. */
function candidates(show: Show, gaps: readonly StoredGap[], at: Clock): Map<StoredGap, Found[]> {
  const ids = [...new Set(gaps.flatMap((g) => g.vendors.map(([id]) => id)))];
  if (!ids.length) return new Map();
  const rows = getDb().prepare(
    `SELECT sv.id AS id, sv.user_id AS user_id, u.name AS vendor, s.name AS show_name, s.slug AS show_slug FROM show_vendors sv JOIN users u ON u.id = sv.user_id JOIN shows s ON s.id = sv.show_id
     WHERE sv.id IN (SELECT value FROM json_each(?)) AND sv.removed_at = '' AND s.removed_at = ''`,
  ).all(JSON.stringify(ids)) as { id: number; user_id: number; vendor: string; show_name: string; show_slug: string }[];
  const closed = closedToInvites(show, rows.map((r) => r.user_id), at), by = new Map(rows.filter((r) => !closed.has(r.user_id)).map((r) => [r.id, r]));
  return new Map(gaps.map((g) => [g, g.vendors.flatMap(([id, cards]) => {
    const r = by.get(id);
    return r ? [{ show_vendor_id: id, user_id: r.user_id, vendor: r.vendor, cards, show_name: r.show_name, show_slug: r.show_slug }] : [];
  })]));
}

const sent = (showId: number) => (getDb().prepare("SELECT COUNT(*) AS n FROM show_invites WHERE show_id = ?").get(showId) as { n: number }).n;

/** Next to each gap: who could be asked, and who was. Only before the show; afterwards who was asked no longer matters. */
export function whoToInvite(userId: number, showId: number, at: Clock = new Date()): { left: number; gaps: Map<string, Invitee[]>; invited: Invited[] } {
  const show = ownShow(userId, showId);
  if (showPhase(show, at) !== "upcoming" || show.called_off) return { left: 0, gaps: new Map(), invited: [] };
  const found = candidates(show, gapsAt(show, at).counted.gaps, at), taken = new Set<number>();
  // A vendor with two of the kinds stands with the first.
  const gaps = new Map([...found].map(([g, all]): [string, Invitee[]] => {
    const free = all.filter((v) => !taken.has(v.user_id)).slice(0, MOST_SHOWN);
    for (const v of free) taken.add(v.user_id);
    return [g.kind, free.map(({ show_vendor_id, vendor, cards, show_name, show_slug }) => ({ show_vendor_id, vendor, cards, show_name, show_slug }))];
  }));
  const rows = getDb().prepare(
    `SELECT i.why AS why, i.status AS status, u.name AS vendor, EXISTS (SELECT 1 FROM show_vendors sv WHERE sv.show_id = i.show_id AND sv.user_id = i.vendor_id AND sv.removed_at = '') AS here
     FROM show_invites i JOIN users u ON u.id = i.vendor_id WHERE i.show_id = ? AND i.organizer_id = ? ORDER BY i.made_at DESC, i.vendor_id`,
  ).all(showId, userId) as { why: string; status: Status; vendor: string; here: number }[];
  return {
    left: Math.max(0, MAX_INVITES - sent(showId)), gaps,
    invited: rows.map((r) => { const w = JSON.parse(r.why) as Why; return { vendor: r.vendor, kind: w.kind, form: w.form, state: r.here ? "joined" : r.status === "no" || r.status === "joined" ? "no" : "waiting" }; }),
  };
}

/** The organizer's tap. `kind`: of the gap it is about; `showVendorId`: the case that was shown next to it. */
export function inviteVendor(userId: number, showId: number, kind: string, showVendorId: number, at: Clock = new Date()): void {
  assertActive(userId);
  const show = ownShow(userId, showId), db = getDb();
  if (show.called_off) throw new ValidationError("You have called this show off, so nobody can join it");
  if (showPhase(show, at) !== "upcoming") throw new ValidationError("Invitations go out before a show, not once it has begun");
  const { created_at } = db.prepare("SELECT created_at FROM users WHERE id = ?").get(userId) as { created_at: string };
  if (created_at > daysAgo(at, SETTLED_DAYS)) throw new ValidationError(`You can send invitations once your account is ${SETTLED_DAYS} days old`);
  const { counted } = gapsAt(show, at), gap = counted.gaps.find((g) => g.kind === kind);
  const to = gap && candidates(show, [gap], at).get(gap)?.find((v) => v.show_vendor_id === showVendorId);
  if (!gap || !to) throw new ValidationError("This vendor can’t be invited just now");
  if (sent(showId) >= MAX_INVITES) throw new ValidationError(`You have sent ${MAX_INVITES} invitations for this show, and that is all there are`);
  const { n } = db.prepare("SELECT COUNT(*) AS n FROM show_invites WHERE organizer_id = ? AND made_at > ?").get(userId, daysAgo(at, MONTH_DAYS)) as { n: number };
  if (n >= MAX_MONTH) throw new ValidationError(`You can send ${MAX_MONTH} invitations in ${MONTH_DAYS} days. Try again later`);
  const from = gap.coming && gap.coming >= gap.asked ? "coming" : gap.asked ? "asked" : "before";
  const before = from === "before" ? (db.prepare("SELECT name FROM shows WHERE id = ?").get(counted.before) as { name: string } | undefined)?.name ?? "" : "";
  const why: Why = { kind: gap.kind, form: gap.form, people: gap[from], from, before, cards: to.cards, seen: to.show_name };
  const { name } = db.prepare("SELECT name FROM users WHERE id = ?").get(userId) as { name: string };
  tx(() => {
    db.prepare("INSERT INTO show_invites (show_id, vendor_id, organizer_id, why, made_at) VALUES (?, ?, ?, ?, ?)").run(showId, to.user_id, userId, JSON.stringify(why), daysAgo(at, 0));
    const [people, you] = whyLines(why, show.name);
    notify(to.user_id, { kind: "invite", text: `${name} invites you to bring a table to ${show.name}. ${people} ${you}`, href: `/my-shows/${show.slug}`, dedupeKey: inviteKey(show) });
  });
}

// ---------------------------------------------------------------- the vendor

const openRow = (userId: number, showId: number) => getDb().prepare("SELECT * FROM show_invites WHERE show_id = ? AND vendor_id = ? AND status = 'open'").get(showId, userId) as Row | undefined;

/** An invitation that waits for this vendor's answer. Not from an organizer who is paused. */
export function inviteFor(userId: number, show: Show, at: Clock = new Date()): { from: { id: number; name: string }; lines: string[] } | null {
  const row = openRow(userId, show.id);
  if (!row || row.organizer_id !== show.organizer_id || showPhase(show, at) === "past" || closedTo(userId).has(row.organizer_id)) return null;
  const from = getDb().prepare("SELECT id, name FROM users WHERE id = ?").get(row.organizer_id) as { id: number; name: string };
  return { from, lines: whyLines(JSON.parse(row.why) as Why, show.name) };
}

const answer = (userId: number, showId: number, status: Status) =>
  getDb().prepare("UPDATE show_invites SET status = ?, answered_at = ? WHERE show_id = ? AND vendor_id = ? AND status = 'open'").run(status, nowIso(), showId, userId).changes > 0;

/** One tap: signed up, without a booth number yet. The organizer hears it. */
export function acceptInvite(userId: number, show: Show, at: Clock = new Date()): void {
  assertActive(userId);
  if (showPhase(show, at) === "past") throw new ValidationError("This show is over");
  // Tapped twice, or the answer to the first tap was lost on the way.
  const joined = getDb().prepare("SELECT 1 FROM show_invites WHERE show_id = ? AND vendor_id = ? AND status = 'joined'").get(show.id, userId);
  if (joined && getRegistration(userId, show.id)) return;
  if (!inviteFor(userId, show, at)) throw new NotFoundError("That invitation is not open any more. You can still join below");
  const { name } = getDb().prepare("SELECT name FROM users WHERE id = ?").get(userId) as { name: string };
  tx(() => {
    // Somebody who joined in the meantime keeps their booth.
    if (!getRegistration(userId, show.id)) registerForShow(userId, show.id);
    answer(userId, show.id, "joined");
    notify(show.organizer_id, { kind: "invite", text: `${name} accepted your invitation and has a table at ${show.name}.`, href: `/shows/${show.slug}/edit/missing`, dedupeKey: `${inviteKey(show)}:joined:${userId}` });
  });
}

/** "No thanks". A paused person can say it too. */
export function declineInvite(userId: number, showId: number): void {
  answer(userId, showId, "no");
}

export const invitesOff = (userId: number): boolean => getDb().prepare("SELECT 1 FROM invite_optouts WHERE user_id = ?").get(userId) !== undefined;
/** Whether organizers may invite this vendor. Off also takes back what is waiting. */
export function setInvites(userId: number, on: boolean): void {
  if (on) { getDb().prepare("DELETE FROM invite_optouts WHERE user_id = ?").run(userId); return; }
  getDb().prepare("INSERT OR IGNORE INTO invite_optouts (user_id, at) VALUES (?, ?)").run(userId, nowIso());
  endInvites(userId, undefined, "vendor");
}

/** Of shows that are over, once a "No thanks" has done its work. */
export function sweepInvites(at: Clock = new Date()): void {
  getDb().prepare("DELETE FROM show_invites WHERE made_at < ? AND answered_at < ? AND show_id IN (SELECT id FROM shows WHERE ends_on < ?)").run(daysAgo(at, NO_AGAIN_DAYS), daysAgo(at, NO_AGAIN_DAYS), daysAgo(at, 2).slice(0, 10));
}
