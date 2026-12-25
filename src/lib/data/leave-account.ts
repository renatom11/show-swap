// "Delete my account". What is only theirs is deleted. What is also somebody else's record stays, without them in it: a finished
// trade still says which cards changed hands, a card's passport says "a collector", a conversation keeps the other side's words.
// For that the row in users stays, emptied: no email, no name, no password, and accounts_off says that it is gone, so nothing can be
// sent to it. USER_COLUMNS says what happens to every column that names an account; leave-account.test.ts fails when one is missing.
import { randomBytes } from "node:crypto";
import { getDb } from "@/lib/db";
import { DEMO_EMAIL_DOMAIN } from "@/lib/demo/site";
import { nowIso } from "@/lib/format";
import { leavingPhotos } from "./case-photo";
import { endOpen } from "./ending";
import { NotAllowedError } from "./errors";
import { leavingLent } from "./lent-settle";
import { leavingCase, leavingCollection, leavingTables } from "./leaving";
import { PRIVATE_OWNER } from "./passport";
import { assertPassword } from "./own-password";
import { chunks, placeholders, tx } from "./util";

export const GONE_NAME = "Somebody who left";
export const GONE_MESSAGE = "This account was deleted, and its messages with it.";

export { MAX_WRONG_OWN as MAX_WRONG_DELETE } from "./own-password";

/** The accounts of the demo are everybody's: one visitor must not take one away from the next. */
export const isDemoAccount = (email: string) => email.toLowerCase().endsWith(DEMO_EMAIL_DOMAIN);

/** table.column -> "delete": those rows go. Anything else says why they stay, and the code below empties what is personal in them. */
export const USER_COLUMNS: Record<string, string> = {
  "sessions.user_id": "delete", "account_keys.user_id": "delete", "account_keys.by_id": "delete", "phone_codes.user_id": "delete", "lists.owner_id": "delete", "wants.user_id": "delete", "notifications.user_id": "delete", "bring_requests.user_id": "delete", "case_spot_asks.user_id": "delete", "line_places.user_id": "delete", "push_devices.user_id": "delete", "rings.user_id": "delete",
  "walks.user_id": "delete", "walk_cards.user_id": "delete", "walk_skips.user_id": "delete", "walk_seen.user_id": "delete", "walk_dues.user_id": "delete",
  "what_now_passed.user_id": "delete", "day_shares.user_id": "delete", "stamps.user_id": "delete", "loop_offers.user_id": "delete", "loop_optouts.user_id": "delete", "loop_passes.user_id": "delete",
  "set_chases.user_id": "delete", "handshakes.visitor_id": "delete", "passport_names.user_id": "delete", "card_looks.user_id": "delete", "eyes_photos.by_id": "delete",
  "eyes_lookers.user_id": "delete", "eyes_passes.user_id": "delete", "taste_answers.user_id": "delete", "lot_seekers.user_id": "delete", "lot_seeker_cards.user_id": "delete",
  "lot_swaps.from_id": "delete", "lot_swaps.to_id": "delete", "booth_break_people.user_id": "delete", "blocks.blocker_id": "delete", "blocks.blocked_id": "delete",
  "taken_down.about_id": "delete", "desk_owners.user_id": "delete",
  "missing_slabs.owner_id": "delete", "missing_told.user_id": "delete", "slabs_let_go.owner_id": "delete",
  "show_plans.user_id": "delete", "box_plans.user_id": "delete", "dig_boxes.user_id": "delete", "grade_eyes.user_id": "delete", "copy_looks.user_id": "delete", "buying_lines.user_id": "delete", "selling_lists.user_id": "delete", "sell_asks.user_id": "delete", "sighting_asks.user_id": "delete", "sighting_asks.vendor_id": "delete", "trade_night_people.user_id": "delete", "hunt_people.user_id": "delete", "hunt_looks.by_id": "delete", "trade_ups.user_id": "delete", "show_invites.vendor_id": "delete", "show_invites.organizer_id": "delete", "paper_lists.user_id": "delete", "invite_optouts.user_id": "delete", "binder_swaps.host_id": "delete", "binder_swaps.guest_id": "delete", "along_lists.from_id": "delete",
  "along_lists.to_id": "the other person's list, which knows nobody any more (partAlong)",
  "table_helpers.helper_id": "the vendor's list of who helped, stopped and without a name", "table_helped.by_id": "the vendor's list of what was done at their table, without a name",
  "cards.owner_id": "only cards that somebody else got or was promised in a finished deal, without notes and value",
  "show_vendors.user_id": "only cases with such a card, off every public page",
  "shows.organizer_id": "only shows that other vendors are part of",
  "reservations.requester_id": "finished ones are the vendor's record of a sale, without the note",
  "threads.starter_id": "the other person's messages", "threads.vendor_id": "the other person's messages", "messages.sender_id": "the place in the conversation, without the words",
  "trades.attendee_id": "the other person's record", "trades.vendor_id": "the other person's record", "trades.proposer_id": "the other person's record, without the note",
  "loop_legs.giver_id": "the other people's record", "loop_legs.receiver_id": "the other people's record",
  "lent_offers.owner_id": "delete", "lent_cards.owner_id": "the vendor's record of a card that was in their case, without a name", "lent_cards.vendor_id": "the owner's record of where their card was, without a name",
  "handovers.desk_id": "says at whose table it was sold, without a name",
  "handovers.from_id": "says that the card changed hands, without a name", "handovers.to_id": "says that the card changed hands, without a name",
  "passport_pages.from_id": "says that the card changed hands, without a name", "passport_pages.to_id": "says that the card changed hands, without a name",
  "passport_visitors.user_id": "only ever counted: how many people saw a card", "stamps.vendor_id": "somebody else's stamp, without the vendor's name",
  "eyes_requests.vendor_id": "somebody else's question", "eyes_requests.asker_id": "answered ones are the work of whoever looked, without the question", "eyes_requests.looker_id": "somebody else's question",
  "eyes_answers.by_id": "what the asker was told about the card, without note and photos",
  "lot_split_people.user_id": "the group's record", "lot_split_cards.user_id": "the group's record",
  "reports.reporter_id": "still waiting for the owner, without the name", "reports.about_id": "that a decision was made, without what it was about",
  "accounts_off.user_id": "says that this account is gone", "desk_log.owner_id": "what was decided, without the name", "desk_log.about_id": "what was decided, without the name",
};

/** Shows of theirs that stay, because other vendors are part of them. For the page, before they decide. */
export function showsLeftBehind(userId: number): string[] {
  return (getDb()
    .prepare("SELECT name FROM shows s WHERE organizer_id = ? AND EXISTS (SELECT 1 FROM show_vendors sv WHERE sv.show_id = s.id AND sv.user_id <> s.organizer_id) ORDER BY starts_on, id")
    .all(userId) as { name: string }[]).map((r) => r.name);
}

/** For good. Asks for the password, because the phone may be in somebody else's hand. A paused person may leave too. */
export function deleteAccount(userId: number, password: string, now: number = Date.now()): void {
  const db = getDb();
  const user = db.prepare("SELECT email, name, password_hash FROM users WHERE id = ?").get(userId) as { email: string; name: string; password_hash: string } | undefined;
  if (!user?.password_hash) throw new NotAllowedError("That account is not here any more");
  if (isDemoAccount(user.email)) throw new NotAllowedError("This is one of the shared demo accounts, so it cannot be deleted");
  assertPassword(userId, password, now);
  // First what others are waiting for, in the ordinary words.
  endOpen(userId, { agreed: true });
  tx(() => remove(userId, user.name));
}

function remove(me: number, name: string): void {
  const db = getDb();
  const run = (sql: string, ...params: (string | number)[]) => db.prepare(sql).run(...params);
  const ids = (sql: string, ...params: (string | number)[]) => (db.prepare(sql).all(...params) as { id: number }[]).map((r) => r.id);
  const inChunks = (all: readonly number[], sql: (marks: string) => string) => {
    for (const part of chunks(all)) run(sql(placeholders(part.length)), ...part);
  };

  // ---- Passports and stamps, while it is still known at which shows they had a booth
  run(
    `UPDATE passport_pages SET from_name = ? WHERE kind = 'show' AND from_name = ? AND (show_id IN (SELECT show_id FROM show_vendors WHERE user_id = ?)
       OR (show_id IS NULL AND card_id IN (SELECT card_id FROM passport_pages WHERE from_id = ?)))`, PRIVATE_OWNER, name, me, me,
  );
  run("UPDATE passport_pages SET from_name = '' WHERE kind = 'move' AND from_id = ?", me);
  run("UPDATE passport_pages SET to_name = '' WHERE kind = 'move' AND to_id = ?", me);
  // The name is the one at the table: with a card that was in somebody else's case, not its owner's.
  run("UPDATE handovers SET from_name = '' WHERE COALESCE(desk_id, from_id) = ?", me);
  run("UPDATE handovers SET to_name = '' WHERE to_id = ?", me);
  run("UPDATE handovers SET status = 'off', code = '', old_code = '' WHERE COALESCE(desk_id, from_id) = ? AND status IN ('open','held')", me);
  run("UPDATE stamps SET vendor_name = ? WHERE vendor_id = ?", PRIVATE_OWNER, me);

  // ---- Shows nobody else is part of
  const alone = ids("SELECT id FROM shows s WHERE organizer_id = ? AND NOT EXISTS (SELECT 1 FROM show_vendors sv WHERE sv.show_id = s.id AND sv.user_id <> s.organizer_id)", me);
  for (const id of alone) {
    // A finished sale there is the buyer's record. Then the show stays too, off every page.
    const sold = db.prepare(`SELECT 1 FROM show_vendors sv JOIN show_cards sc ON sc.show_vendor_id = sv.id WHERE sv.show_id = ? AND ${SOMEBODYS} LIMIT 1`).get(id);
    if (sold) run("UPDATE shows SET removed_at = ? WHERE id = ?", nowIso(), id);
    else {
      leavingCase(ids("SELECT sc.id FROM show_cards sc JOIN show_vendors sv ON sv.id = sc.show_vendor_id WHERE sv.show_id = ?", id), true);
      run("UPDATE reports SET for_show = NULL WHERE for_show = ?", id);
      run("DELETE FROM shows WHERE id = ?", id);
    }
  }

  // ---- Cases and cards
  leavingLent(me);
  const keepEntries = new Set(ids(`SELECT sc.id FROM show_cards sc JOIN show_vendors sv ON sv.id = sc.show_vendor_id WHERE sv.user_id = ? AND ${SOMEBODYS}`, me));
  const entries = ids("SELECT sc.id FROM show_cards sc JOIN show_vendors sv ON sv.id = sc.show_vendor_id WHERE sv.user_id = ?", me).filter((id) => !keepEntries.has(id));
  leavingCase(entries, true);
  inChunks(entries, (m) => `DELETE FROM show_cards WHERE id IN (${m})`);
  for (const id of ids("SELECT id FROM show_vendors WHERE user_id = ?", me)) leavingPhotos(id);
  leavingTables(ids("SELECT id FROM show_vendors WHERE user_id = ?", me));
  run("DELETE FROM show_vendors WHERE user_id = ? AND NOT EXISTS (SELECT 1 FROM show_cards sc WHERE sc.show_vendor_id = show_vendors.id)", me);
  run("UPDATE show_vendors SET removed_at = ?, booth = '', blurb = '', covers = '' WHERE user_id = ?", nowIso(), me);
  run("DELETE FROM booth_breaks WHERE show_vendor_id IN (SELECT id FROM show_vendors WHERE user_id = ?)", me);
  for (const t of ["table_helpers", "table_helped", "guess_tables"]) run(`DELETE FROM ${t} WHERE show_vendor_id IN (SELECT id FROM show_vendors WHERE user_id = ?)`, me);
  run("UPDATE lots SET name = 'A lot', note = '' WHERE show_vendor_id IN (SELECT id FROM show_vendors WHERE user_id = ?)", me);
  const keepCards = new Set(ids(
    `SELECT c.id FROM cards c WHERE c.owner_id = ? AND (EXISTS (SELECT 1 FROM show_cards sc WHERE sc.card_id = c.id)
       OR EXISTS (SELECT 1 FROM trade_cards tc JOIN trades t ON t.id = tc.trade_id WHERE tc.card_id = c.id AND t.status = 'completed')
       OR EXISTS (SELECT 1 FROM loop_legs g JOIN loops l ON l.id = g.loop_id WHERE g.card_id = c.id AND g.giver_id = ? AND l.status = 'done')
       OR EXISTS (SELECT 1 FROM handovers h WHERE h.card_id = c.id AND h.from_id = ? AND h.status = 'done'))`, me, me, me,
  ));
  const cards = ids("SELECT id FROM cards WHERE owner_id = ?", me).filter((id) => !keepCards.has(id));
  leavingCollection(cards);
  inChunks(cards, (m) => `DELETE FROM cards WHERE id IN (${m})`);
  run("UPDATE cards SET notes = '', market_cents = NULL, market_from = '', external_id = '' WHERE owner_id = ?", me);
  run("DELETE FROM file_notes WHERE card_id IN (SELECT id FROM cards WHERE owner_id = ?)", me);
  run("DELETE FROM card_stories WHERE card_id IN (SELECT id FROM cards WHERE owner_id = ?)", me);

  // ---- Between two people
  run("DELETE FROM reservations WHERE requester_id = ? AND status <> 'completed'", me);
  run("UPDATE reservations SET note = '', eta = '' WHERE requester_id = ?", me);
  // A conversation in which only they ever said anything is nobody else's record.
  run(
    `DELETE FROM threads WHERE (starter_id = @me OR vendor_id = @me) AND NOT EXISTS (SELECT 1 FROM messages m WHERE m.thread_id = threads.id AND m.sender_id <> @me)
       AND NOT EXISTS (SELECT 1 FROM trades t WHERE t.thread_id = threads.id)`.replaceAll("@me", String(me)),
  );
  run("UPDATE messages SET body = ? WHERE sender_id = ?", GONE_MESSAGE, me);
  run("UPDATE trades SET note = '' WHERE proposer_id = ?", me);
  run("UPDATE trade_cards SET image_url = '' WHERE trade_id IN (SELECT id FROM trades WHERE attendee_id = ? AND status <> 'completed') AND side = 'attendee'", me);

  // ---- Second looks
  run("DELETE FROM eyes_requests WHERE asker_id = ? AND NOT EXISTS (SELECT 1 FROM eyes_answers a WHERE a.request_id = eyes_requests.id AND a.by_id <> ?)", me, me);
  run("UPDATE eyes_requests SET question = '' WHERE asker_id = ?", me);
  run("UPDATE eyes_answers SET note = '', photos = 0 WHERE by_id = ?", me);

  // ---- The desk
  run("DELETE FROM reports WHERE reporter_id = ? AND status <> 'open'", me);
  // Nothing is left to decide about. That something was decided stays, with nothing of what it said.
  run("DELETE FROM reports WHERE about_id = ? AND status = 'open'", me);
  run("UPDATE reports SET words = '', shown = '{\"title\":\"\",\"where\":\"\",\"text\":\"\"}' WHERE about_id = ?", me);

  // ---- What was only theirs
  for (const [column, what] of Object.entries(USER_COLUMNS)) {
    const [table, col] = column.split(".");
    if (what === "delete") run(`DELETE FROM ${table} WHERE ${col} = ?`, me);
  }
  run("INSERT OR REPLACE INTO accounts_off (user_id, why, note, at) VALUES (?, 'gone', '', ?)", me, nowIso());
  run("UPDATE users SET email = ?, name = ?, bio = '', password_hash = '' WHERE id = ?", `gone-${me}-${randomBytes(8).toString("hex")}@deleted.invalid`, GONE_NAME, me);
}

/** SQL, alias sc: an entry that says what somebody else bought or got: a finished hold, trade or loop, or a handover. Or that somebody else's card was sold there. */
const SOMEBODYS = `(EXISTS (SELECT 1 FROM reservations r WHERE r.show_card_id = sc.id AND r.status = 'completed')
  OR EXISTS (SELECT 1 FROM trade_cards tc JOIN trades t ON t.id = tc.trade_id WHERE tc.show_card_id = sc.id AND t.status = 'completed')
  OR EXISTS (SELECT 1 FROM loop_legs g JOIN loops l ON l.id = g.loop_id WHERE g.show_card_id = sc.id AND l.status = 'done')
  OR EXISTS (SELECT 1 FROM handovers h WHERE h.show_card_id = sc.id AND h.status = 'done')
  OR (sc.lent > 0 AND sc.status IN ('sold','traded')))`;
