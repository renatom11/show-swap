// "Report this": one function and one table for everything here that strangers can put in front of each other, and what happens
// to it when the site's owner decides (./desk). A report keeps a copy of exactly the one thing it is about, so that the desk never
// has to open a conversation or a collection. Wants, sets and lists cannot be reported: nobody else can see them.
import { getDb } from "@/lib/db";
import { cardTitle, nowIso } from "@/lib/format";
import type { Card, Show } from "@/lib/types";
import { TAKEN_DOWN } from "@/lib/word";
import { dayWords } from "@/lib/day/words";
import { cleanDigBoxes } from "@/lib/dig/boxes";
import { casePhotoOf, endSpotsOf, hideCasePhoto } from "./case-photo";
import { publicDay } from "./day-share";
import { deskOwners } from "./desk";
import { NotAllowedError, NotFoundError, ValidationError } from "./errors";
import { getEyes, reportEyes } from "./eyes";
import { endEyes, type EyesRow } from "./eyes-settle";
import { leavingLine, leavingLines } from "./line";
import { endMissing, missingById, missingTarget, resumeMissing } from "./missing-settle";
import { notify } from "./notifications";
import { getShow } from "./shows";
import { assertActive } from "./standing";
import { dropPhotos } from "./taken-photos";
import { nightCompanion } from "./trade-night";
import { takeOut, type PersonRow } from "./trade-night-seat";
import { chunks, offByOrganizer, placeholders, tx } from "./util";
import { getVendor } from "./vendors";

/** What can be reported. The id is the row's own: an answer, a request, a message, a hold (what the person who asked wrote with it), a show_vendor, a card (twice), a show, a missing notice, somebody at a trade night, a day_shares, a case_photos, an organizer_notes to everybody. */
export const REPORT_KINDS = ["eyes_answer", "eyes_question", "message", "hold_note", "vendor", "photo", "story", "show", "missing", "night_person", "day", "case_photo", "show_word"] as const;
export type ReportKind = (typeof REPORT_KINDS)[number];

export const MAX_REPORT_WORDS = 300;
/** Reports by one person in 24 hours. */
export const MAX_REPORTS_DAY = 5;
/** More people than this saying the same thing adds nothing. They are thanked like everybody else. */
export const MAX_REPORTS_OPEN = 10;

/** The thing as it was when somebody reported it. */
export interface Shown {
  title: string;
  /** Where it was, in a few words. */
  where: string;
  text: string;
  /** A card photo's address. */
  photo?: string;
  /** A public page to look at it on. Never one of a private conversation. */
  href?: string;
  /** For putting it back: how the question had ended before. */
  ended?: string;
}
interface Target { about: number; shown: Shown; /** The show at whose tables it is. */ show?: Show }

const gone = () => new NotFoundError("That is not here any more");
const row = <T>(sql: string, ...params: (string | number)[]) => getDb().prepare(sql).get(...params) as T | undefined;

/** What they say is in their boxes goes with them from show to show, like the profile. As it is stored, and as it reads. */
const boxesOf = (userId: number) => row<{ boxes: string }>("SELECT boxes FROM dig_boxes WHERE user_id = ?", userId)?.boxes;
function boxLines(userId: number): string[] {
  try { return cleanDigBoxes(JSON.parse(boxesOf(userId) ?? "[]")).map((b) => [b.name || "A box", b.says.join(", ")].join(": ")); } catch { return []; }
}

/** A card in a case that anybody can open. */
function publicCard(cardId: number): (Card & { show_card_id: number; slug: string; show_name: string }) | undefined {
  return row(
    `SELECT c.*, sc.id AS show_card_id, s.slug AS slug, s.name AS show_name FROM cards c JOIN show_cards sc ON sc.card_id = c.id
     JOIN show_vendors sv ON sv.id = sc.show_vendor_id JOIN shows s ON s.id = sv.show_id
     WHERE c.id = ? AND sv.removed_at = '' AND s.removed_at = '' ORDER BY s.ends_on DESC, sc.id DESC LIMIT 1`, cardId,
  );
}

/** The thing itself, if this person can see it. */
function find(userId: number, kind: ReportKind, id: number): Target {
  if (kind === "eyes_answer" || kind === "eyes_question") {
    const requestId = kind === "eyes_question" ? id : row<{ id: number }>("SELECT request_id AS id FROM eyes_answers WHERE id = ?", id)?.id;
    const view = requestId === undefined ? null : getEyes(userId, requestId);
    if (!view) throw gone();
    const r = row<EyesRow>("SELECT * FROM eyes_requests WHERE id = ?", view.id)!;
    if (kind === "eyes_question") {
      if (r.status === "hidden" || r.ended === "reported") throw gone();
      return { about: r.asker_id, shown: { title: r.title, where: "A question about a card", text: r.question, ended: r.ended } };
    }
    const a = view.answers.find((x) => x.id === id);
    if (!a || a.hidden) throw gone();
    const { by } = row<{ by: number }>("SELECT by_id AS by FROM eyes_answers WHERE id = ?", id)!;
    const text = [...Object.entries(a.verdicts).map(([k, v]) => `${k}: ${v}`), a.note].filter(Boolean).join("\n");
    return { about: by, shown: { title: r.title, where: a.photos.length ? "An answer with photos" : "An answer about a card", text } };
  }
  if (kind === "message") {
    // Only somebody in the conversation, and only that one message.
    const m = row<{ sender_id: number; body: string; note: string | null; card: string | null; show_name: string | null }>(
      `SELECT m.sender_id, m.body, tr.note AS note, c.name AS card, s.name AS show_name FROM messages m JOIN threads t ON t.id = m.thread_id
       LEFT JOIN trade_messages tm ON tm.message_id = m.id AND tm.event = 'proposed' LEFT JOIN trades tr ON tr.id = tm.trade_id
       LEFT JOIN shows s ON s.id = t.show_id LEFT JOIN show_cards sc ON sc.id = t.show_card_id LEFT JOIN cards c ON c.id = sc.card_id
       WHERE m.id = ? AND ? IN (t.starter_id, t.vendor_id)`, id, userId);
    if (!m) throw gone();
    const about = [m.card, m.show_name].filter(Boolean).join(", ");
    return { about: m.sender_id, shown: { title: "A message", where: about ? `In a conversation about ${about}` : "In a conversation", text: m.note || m.body } };
  }
  if (kind === "hold_note") {
    // Only the vendor who was asked, and only what was written with that one request.
    const r = row<{ about: number; who: string; note: string; eta: string; card: string; show_name: string }>(
      `SELECT r.requester_id AS about, u.name AS who, r.note, r.eta, c.name AS card, s.name AS show_name FROM reservations r JOIN show_cards sc ON sc.id = r.show_card_id JOIN cards c ON c.id = sc.card_id
       JOIN show_vendors sv ON sv.id = sc.show_vendor_id JOIN shows s ON s.id = sv.show_id JOIN users u ON u.id = r.requester_id WHERE r.id = ? AND sv.user_id = ?`, id, userId);
    const text = [r?.eta, r?.note].filter(Boolean).join("\n");
    if (!r) throw gone();
    // Without a word in it there is still the name that it came under.
    return { about: r.about, shown: { title: text ? "Words with a hold" : "A hold without a note", where: `Sent with a request to hold ${r.card}, ${r.show_name}`, text: text || `Nothing but their name: ${r.who}` } };
  }
  if (kind === "vendor") {
    const v = getVendor(id);
    const show = v && getShow(v.show_id);
    if (!v || !show) throw gone();
    return {
      about: v.user_id, show,
      shown: { title: v.name, where: `Case and profile at ${show.name}`, text: [v.blurb, v.bio, v.channel, ...boxLines(v.user_id)].filter(Boolean).join("\n"), href: `/shows/${show.slug}/vendors/${v.id}` },
    };
  }
  if (kind === "show") {
    const s = getShow(id);
    if (!s) throw gone();
    return {
      about: s.organizer_id,
      shown: { title: s.name, where: [s.venue, s.city, s.region].filter(Boolean).join(", "), text: s.description, href: `/shows/${s.slug}` },
    };
  }
  if (kind === "day") {
    const d = row<{ token: string; user_id: number }>("SELECT token, user_id FROM day_shares WHERE id = ?", id);
    const page = d && publicDay(d.token);
    if (!d || !page) throw gone();
    const { headline, lines } = dayWords(page.facts);
    return { about: d.user_id, shown: { title: `A day at ${page.show.name}`, where: "A page anybody with its link can open", text: [headline, ...lines, page.facts.person, page.picture && `The picture in link previews: /day/${d.token}/preview`].filter(Boolean).join("\n"), href: `/day/${d.token}` } };
  }
  if (kind === "case_photo") {
    const p = casePhotoOf(id);
    if (!p) throw gone();
    return { about: p.user_id, show: p.show, shown: { title: p.name, where: `A photo of their case at ${p.show.name}`, text: "", href: `/shows/${p.show.slug}/vendors/${p.reg}` } };
  }
  if (kind === "show_word") {
    const w = row<{ show_id: number; text: string }>("SELECT show_id, text FROM organizer_notes WHERE id = ? AND until <> '' AND off = ''", id), s = w && getShow(w.show_id);
    if (!w || !s) throw gone();
    return { about: s.organizer_id, shown: { title: "A word to everybody", where: `From the organizer of ${s.name}`, text: w.text, href: `/shows/${s.slug}/help` } };
  }
  if (kind === "missing") {
    const t = missingTarget(userId, id);
    if (!t) throw gone();
    return t;
  }
  if (kind === "night_person") {
    // Somebody they sat with. The words say what happened; the name of the evening is all there is to show.
    const p = nightCompanion(userId, id);
    if (!p) throw gone();
    return { about: p.user_id, shown: { title: p.name, where: `Somebody at the trade night of ${p.show_name}`, text: "" } };
  }
  const c = publicCard(id);
  const story = kind === "story" ? row<{ story: string }>("SELECT story FROM card_stories WHERE card_id = ? AND story <> ''", id)?.story : undefined;
  if (!c || (kind === "photo" ? !c.image_url : !story || c.intent !== "pc")) throw gone();
  const shown: Shown = { title: cardTitle(c), where: `In a case at ${c.show_name}`, text: story ?? "", href: `/shows/${c.slug}/cards/${c.show_card_id}` };
  return { about: c.owner_id, shown: kind === "photo" ? { ...shown, photo: c.image_url } : shown };
}

/**
 * Tell the site's owner that something is wrong with this. Whoever it belongs to is never told that, or by whom. An answer or a
 * question in "Be my eyes" also disappears for everybody at once, unless an owner has looked at it before and left it.
 * `organizer`: the show's organizer may read it too, because this person said so. They read the words and the table, never who wrote it, and
 * never one that is about themselves.
 */
export function report(userId: number, kind: ReportKind, targetId: number, words = "", organizer = false): void {
  assertActive(userId);
  if (!REPORT_KINDS.includes(kind)) throw new ValidationError("That cannot be reported");
  const why = String(words ?? "").replace(/\s+/g, " ").trim();
  if (why.length > MAX_REPORT_WORDS) throw new ValidationError(`Keep it under ${MAX_REPORT_WORDS} characters`);
  const { about, shown, show } = find(userId, kind, targetId);
  if (about === userId) throw new NotAllowedError("That is your own");
  const passOn = organizer && show && show.organizer_id !== about && show.organizer_id !== userId ? show : null;
  const db = getDb();
  const text = JSON.stringify(shown);
  const mine = row<{ shown: string; status: string }>("SELECT shown, status FROM reports WHERE reporter_id = ? AND kind = ? AND target_id = ?", userId, kind, targetId);
  // Somebody has looked at it, and it has not changed since.
  if (mine && mine.status !== "open" && mine.shown === text) return;
  // Still open: what they say now stands in place of what they said before. It is one report, so no limit counts and nobody is told of it twice.
  if (mine?.status === "open") {
    db.prepare("UPDATE reports SET words = ?, shown = ?, for_show = ? WHERE reporter_id = ? AND kind = ? AND target_id = ?").run(why, text, passOn?.id ?? null, userId, kind, targetId);
    if (passOn) tellOrganizer(passOn);
    return;
  }
  const now = nowIso();
  const { n } = row<{ n: number }>("SELECT COUNT(*) AS n FROM reports WHERE reporter_id = ? AND created_at > ?", userId, new Date(Date.parse(now) - 86_400_000).toISOString())!;
  if (n >= MAX_REPORTS_DAY) throw new ValidationError(`You sent ${MAX_REPORTS_DAY} reports in a day, which is the most. Somebody will look at them. You can also block a person`);
  tx(() => {
    const before = row<{ open: number; kept: number }>("SELECT COALESCE(SUM(status = 'open'), 0) AS open, COALESCE(SUM(status = 'left'), 0) AS kept FROM reports WHERE kind = ? AND target_id = ?", kind, targetId)!;
    if (kind === "eyes_answer" && !before.kept) reportEyes(userId, row<{ id: number }>("SELECT request_id AS id FROM eyes_answers WHERE id = ?", targetId)!.id, targetId);
    if (kind === "eyes_question" && !before.kept) reportEyes(userId, targetId, null);
    if (before.open >= MAX_REPORTS_OPEN) return;
    db.prepare(
      `INSERT INTO reports (kind, target_id, reporter_id, about_id, words, shown, created_at, for_show) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (reporter_id, kind, target_id) DO UPDATE SET about_id = excluded.about_id, words = excluded.words, shown = excluded.shown, created_at = excluded.created_at, for_show = excluded.for_show, status = 'open', decided_at = ''`,
    ).run(kind, targetId, userId, about, why, text, now, passOn?.id ?? null);
    if (passOn) tellOrganizer(passOn);
  });
  // Once a day, however many come in.
  for (const id of deskOwners()) notify(id, { kind: "desk", dedupeKey: `desk:waiting:${now.slice(0, 10)}`, href: "/desk", text: "Somebody reported something on ShowSwap. It is waiting on your desk." });
}

const tellOrganizer = (show: Show) =>
  notify(show.organizer_id, { kind: "organizer", dedupeKey: `organizer:reports:${show.id}:${nowIso().slice(0, 10)}`, href: `/shows/${show.slug}/edit/tables#complaints`, text: `Somebody wants you to know about something at a table of ${show.name}. The people who run ShowSwap have it too.` });
/** "Tell the organizer too", after it was sent: the words they wrote then, as they are. */
export function tellOrganizerToo(userId: number, kind: ReportKind, targetId: number): void {
  assertActive(userId);
  const mine = row<{ words: string; for_show: number | null }>("SELECT words, for_show FROM reports WHERE reporter_id = ? AND kind = ? AND target_id = ? AND status = 'open'", userId, kind, targetId);
  if (!mine) throw new NotFoundError("That report is not open any more");
  if (mine.for_show === null) report(userId, kind, targetId, mine.words, true);
}
/** Of the reports of this person on things of this kind that nobody has decided about: what they wrote, and whether the organizer reads it too. */
export function mySaid(userId: number, kind: ReportKind, targetId: number): { words: string; both: boolean } | null {
  const r = row<{ words: string; for_show: number | null }>("SELECT words, for_show FROM reports WHERE reporter_id = ? AND kind = ? AND target_id = ? AND status = 'open'", userId, kind, targetId);
  return r ? { words: r.words, both: r.for_show !== null } : null;
}

/** Which of these this person reported and nobody has decided about yet: they do not have to look at them meanwhile. */
export function myOpenReports(userId: number, kind: ReportKind): Set<number> {
  return new Set((getDb().prepare("SELECT target_id AS id FROM reports WHERE reporter_id = ? AND kind = ? AND status = 'open'").all(userId, kind) as { id: number }[]).map((r) => r.id));
}

// ---------------------------------------------------------------- taking down and putting back (called by ./desk only)

export const REMOVED_MESSAGE = "This message was taken down by the people who run ShowSwap.";
const WHAT: Record<ReportKind, (s: Shown) => string> = {
  eyes_answer: (s) => `Your answer about ${s.title}`,
  eyes_question: (s) => `Your question about ${s.title}`,
  message: () => "A message you sent",
  hold_note: () => "What you wrote with a hold",
  vendor: (s) => `${s.where.replace(/^Case and profile/, "Your case")}, with what your profile says about you,`,
  photo: (s) => `The photo of ${s.title}`,
  story: (s) => `The story of ${s.title}`,
  show: (s) => `The show ${s.title}`,
  day: (s) => `Your link to ${s.title.replace(/^A /, "a ")}`,
  case_photo: (s) => `${s.where.replace(/^A photo of their/, "The photo of your")}`,
  show_word: () => "Your word to everybody at your show",
  missing: (s) => `Your notice about ${s.title}`,
  night_person: () => "Your place at the trade night, with the name you used there,",
};

/** Hide it from everybody. Returns false when it was gone already. What was there is kept in taken_down for putBack. */
export function takeDown(kind: ReportKind, id: number, about: number, shown: Shown): boolean {
  const db = getDb();
  const now = nowIso();
  const keep = (original: object) =>
    db.prepare("INSERT OR REPLACE INTO taken_down (kind, target_id, about_id, original, at) VALUES (?, ?, ?, ?, ?)").run(kind, id, about, JSON.stringify(original), now);
  if (row("SELECT 1 FROM taken_down WHERE kind = ? AND target_id = ?", kind, id)) return true;
  if (kind === "eyes_answer") {
    if (!db.prepare("UPDATE eyes_answers SET hidden_by = COALESCE(hidden_by, by_id) WHERE id = ?").run(id).changes) return false;
    keep({});
  } else if (kind === "eyes_question") {
    const r = row<EyesRow>("SELECT * FROM eyes_requests WHERE id = ?", id);
    if (!r) return false;
    hideQuestion(r);
    keep({ ended: shown.ended ?? "" });
  } else if (kind === "message") {
    const m = row<{ body: string }>("SELECT body FROM messages WHERE id = ?", id);
    if (!m) return false;
    const trade = row<{ id: number; note: string }>("SELECT t.id, t.note FROM trade_messages tm JOIN trades t ON t.id = tm.trade_id WHERE tm.message_id = ? AND tm.event = 'proposed'", id);
    keep({ body: m.body, trade: trade?.id, note: trade?.note });
    db.prepare("UPDATE messages SET body = ? WHERE id = ?").run(REMOVED_MESSAGE, id);
    if (trade?.note) db.prepare("UPDATE trades SET note = '' WHERE id = ?").run(trade.id);
  } else if (kind === "hold_note") {
    const r = row<{ note: string; eta: string }>("SELECT note, eta FROM reservations WHERE id = ?", id);
    // Only a name: there is nothing to take off it, and nobody is told that something was.
    if (!r?.note && !r?.eta) return false;
    keep({ note: r.note, eta: r.eta });
    db.prepare("UPDATE reservations SET note = '', eta = '' WHERE id = ?").run(id);
  } else if (kind === "photo") {
    // This address, on every card of theirs and in their trades: the same picture must not stand one card further on.
    const url = shown.photo ?? "";
    const cards = (db.prepare("SELECT id FROM cards WHERE owner_id = ? AND image_url = ?").all(about, url) as { id: number }[]).map((r) => r.id);
    if (!url || !row("SELECT 1 FROM cards WHERE id = ?", id)) return false;
    keep({ url, cards });
    dropPhotos(about);
  } else if (kind === "story") {
    const s = row<{ story: string }>("SELECT story FROM card_stories WHERE card_id = ?", id);
    if (!s?.story) return false;
    keep({ story: s.story });
    db.prepare("UPDATE card_stories SET story = '', updated_at = ? WHERE card_id = ?").run(now, id);
  } else if (kind === "vendor") {
    const v = row<{ bio: string; channel: string; removed_at: string }>("SELECT u.bio, u.channel, sv.removed_at FROM show_vendors sv JOIN users u ON u.id = sv.user_id WHERE sv.id = ?", id);
    if (!v) return false;
    // Off the show already, by its organizer: that stays so when this is taken back.
    keep({ bio: v.bio, channel: v.channel, boxes: boxesOf(about), off: offByOrganizer(v.removed_at) ? v.removed_at : "" });
    db.prepare("DELETE FROM dig_boxes WHERE user_id = ?").run(about);
    hideTable(id, now);
    db.prepare("UPDATE users SET bio = '', channel = '' WHERE id = ?").run(about);
  } else if (kind === "day") {
    if (!db.prepare("UPDATE day_shares SET removed_at = ? WHERE id = ?").run(now, id).changes) return false;
    keep({});
  } else if (kind === "case_photo") {
    if (!hideCasePhoto(id, now)) return false;
    keep({});
  } else if (kind === "show_word") {
    if (!db.prepare("UPDATE organizer_notes SET off = ? WHERE id = ? AND off = ''").run(`${TAKEN_DOWN}${now}`, id).changes) return false;
    keep({});
  } else if (kind === "missing") {
    const m = missingById(id);
    if (!m || (m.status !== "open" && m.status !== "paused")) return false;
    keep({ ended: m.status });
    endMissing(m, "removed");
  } else if (kind === "night_person") {
    const p = row<PersonRow>("SELECT * FROM trade_night_people WHERE id = ?", id);
    if (!p) return false;
    keep({});
    takeOut(p, "removed");
    db.prepare("UPDATE trade_night_people SET name = 'Guest' WHERE id = ?").run(id);
  } else {
    leavingLines(id);
    if (!db.prepare("UPDATE shows SET removed_at = ? WHERE id = ?").run(now, id).changes) return false;
    keep({});
    // Every case at it as well. Marked, so that putting the show back leaves one down that was taken down by itself.
    db.prepare("UPDATE show_vendors SET removed_at = 'show' WHERE show_id = ? AND removed_at = ''").run(id);
    endEyesOf("SELECT * FROM eyes_requests WHERE status = 'open' AND show_id = ?", id);
  }
  notify(about, { kind: "desk", dedupeKey: `desk:down:${kind}:${id}:${now}`, href: "/account", text: `${WHAT[kind](shown)} was taken down by the people who run ShowSwap.` });
  return true;
}
/** Off every page, with everything in it still there. Who waits in its line and who looks at a card there hears it. `mark`: what removed_at says. */
export function hideTable(id: number, mark: string): void {
  leavingLine(id);
  getDb().prepare("UPDATE show_vendors SET removed_at = ? WHERE id = ?").run(mark, id);
  endSpotsOf(id);
  endEyesOf("SELECT r.* FROM eyes_requests r JOIN show_cards sc ON sc.id = r.show_card_id WHERE r.status = 'open' AND sc.show_vendor_id = ?", id);
}
function hideQuestion(r: EyesRow): void {
  if (r.status === "open") endEyes(r, "hidden");
  else if (r.status !== "hidden") getDb().prepare("UPDATE eyes_requests SET ended = 'reported' WHERE id = ?").run(r.id);
}
function endEyesOf(sql: string, id: number): void {
  for (const r of getDb().prepare(sql).all(id) as EyesRow[]) endEyes(r, "gone", "out");
}

/** The owner left it, or takes a decision back: as it was before anybody reported it. Something its author changed since stays changed. */
export function putBack(kind: ReportKind, id: number, about: number, shown: Shown): void {
  const db = getDb();
  const down = row<{ original: string }>("SELECT original FROM taken_down WHERE kind = ? AND target_id = ?", kind, id);
  db.prepare("DELETE FROM taken_down WHERE kind = ? AND target_id = ?").run(kind, id);
  const o = JSON.parse(down?.original ?? "{}") as { ended?: string; body?: string; trade?: number; note?: string; eta?: string; url?: string; cards?: number[]; story?: string; bio?: string; channel?: string; boxes?: string; off?: string };
  let back = down !== undefined;
  if (kind === "eyes_answer") db.prepare("UPDATE eyes_answers SET hidden_by = NULL WHERE id = ?").run(id);
  if (kind === "eyes_question") {
    const ended = o.ended ?? shown.ended ?? "";
    // Open again: the next look at the show closes it if its doors have closed meanwhile (tidyEyes).
    const n = db.prepare("UPDATE eyes_requests SET status = 'open', ended = '', looker_id = NULL, taken_at = NULL WHERE id = ? AND status = 'hidden'").run(id).changes
      + db.prepare("UPDATE eyes_requests SET ended = ? WHERE id = ? AND ended = 'reported'").run(ended, id).changes;
    // The one thing whose author hears of a report (./eyes-settle), so they hear this too.
    back = n > 0;
  }
  // Not back on a chair: they can sit down again themselves, under a name they choose.
  if (down && kind === "night_person") back = db.prepare("UPDATE trade_night_people SET status = 'left' WHERE id = ? AND status = 'removed'").run(id).changes > 0;
  if (kind === "missing") back = resumeMissing(id, o.ended === "paused");
  if (down && kind === "message") {
    db.prepare("UPDATE messages SET body = ? WHERE id = ? AND body = ?").run(o.body!, id, REMOVED_MESSAGE);
    if (o.trade && o.note) db.prepare("UPDATE trades SET note = ? WHERE id = ? AND note = ''").run(o.note, o.trade);
  }
  if (down && kind === "hold_note") db.prepare("UPDATE reservations SET note = ?, eta = ? WHERE id = ? AND note = '' AND eta = ''").run(o.note ?? "", o.eta ?? "", id);
  if (down && kind === "photo") {
    for (const ids of chunks(o.cards ?? [])) db.prepare(`UPDATE cards SET image_url = ? WHERE image_url = '' AND id IN (${placeholders(ids.length)})`).run(o.url!, ...ids);
  }
  if (down && kind === "story") db.prepare("UPDATE card_stories SET story = ? WHERE card_id = ? AND story = ''").run(o.story!, id);
  if (down && kind === "vendor") {
    const show = row<{ removed_at: string }>("SELECT s.removed_at FROM shows s JOIN show_vendors sv ON sv.show_id = s.id WHERE sv.id = ?", id);
    db.prepare("UPDATE show_vendors SET removed_at = ? WHERE id = ?").run(o.off || (show?.removed_at ? "show" : ""), id);
    db.prepare("UPDATE users SET bio = ? WHERE id = ? AND bio = ''").run(o.bio!, about);
    if (o.channel) db.prepare("UPDATE users SET channel = ? WHERE id = ? AND channel = ''").run(o.channel, about);
    if (o.boxes) db.prepare("INSERT INTO dig_boxes (user_id, boxes, updated_at) VALUES (?, ?, ?) ON CONFLICT (user_id) DO NOTHING").run(about, o.boxes, nowIso());
  }
  if (down && kind === "show_word") db.prepare("UPDATE organizer_notes SET off = '' WHERE id = ?").run(id);
  if (down && kind === "case_photo") back = hideCasePhoto(id, "");
  if (down && kind === "day") db.prepare("UPDATE day_shares SET removed_at = '' WHERE id = ?").run(id);
  if (down && kind === "show") {
    db.prepare("UPDATE shows SET removed_at = '' WHERE id = ?").run(id);
    db.prepare("UPDATE show_vendors SET removed_at = '' WHERE show_id = ? AND removed_at = 'show'").run(id);
  }
  if (back) notify(about, { kind: "desk", dedupeKey: `desk:back:${kind}:${id}:${nowIso()}`, href: "/account", text: `${WHAT[kind](shown)} is back. Somebody looked at it again.` });
}
