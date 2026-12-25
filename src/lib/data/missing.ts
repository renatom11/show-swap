// "This slab went missing": the notice, who may put one up, who is told, and what the person holding the slab can do.
//
// It can hurt somebody who bought a card in good faith, so every rule here leans their way: the words accuse nobody (src/lib/scan/missing.ts),
// nobody is ever told who has a slab or where it was seen, one tap from whoever holds it takes the notice down until somebody has
// looked, and a card its owner let go of cannot be called missing. The reasons are in the README.
import { getDb } from "@/lib/db";
import { cardTitle, nowIso, showToday, type Clock } from "@/lib/format";
import { cleanPhoto } from "@/lib/eyes/photo";
import type { HasCert } from "@/lib/scan/cert";
import { dayWords, missingWords, normGrader, slabKey, whenWhere, type MissingNotice } from "@/lib/scan/missing";
import { normCert } from "@/lib/scan/cert";
import type { Card } from "@/lib/types";
import { setLocation } from "./case";
import { deskOwners } from "./desk";
import { NotAllowedError, NotFoundError, ValidationError } from "./errors";
import { isHandedOver } from "./handed";
import { lentMissing } from "./lent-settle";
import { getOrCreateThread, sendMessage } from "./messages";
import { isNewTo } from "./strangers";
import { LET_GO, endMissing, holds, knowsOf, missingById, missingShown, othersWith, slabName, type MissingRow, type MissingStatus } from "./missing-settle";
import { notify, rowKey } from "./notifications";
import { report } from "./reports";
import { assertActive, closedTo, whyApart } from "./standing";
import { showTodaySql, tx } from "./util";

export type { MissingNotice } from "@/lib/scan/missing";

/** The slab has to have been in the collection this long before the day it was last seen. A handover on ShowSwap is proof by itself. */
export const MISSING_HAD_DAYS = 14;
/** A notice nobody renews runs out. */
export const MISSING_DAYS = 30;
export const MISSING_REMIND_DAYS = 5;
/** Longer ago than this, and it is not about the shows of the coming weeks any more. */
export const MISSING_BACK_DAYS = 90;
/** A stolen case is many slabs at once. */
export const MAX_MISSING_DAY = 15;
export const MAX_MISSING_OPEN = 30;
/** Shows in the same state that begin within this many days are "nearby". */
export const MISSING_NEAR_DAYS = 28;
/** Alerts about missing slabs one vendor gets in 24 hours. The rest are still said when the slab itself turns up. */
export const MAX_MISSING_ALERTS = 5;
/** Before the owner hears that somebody saw the notice: long enough that a weekend's show is over, so that it does not say where. */
export const MISSING_SEEN_DAYS = 3;
/** Ended notices are kept this long, for the limits and the desk. */
const KEEP_DAYS = 90;
export const MAX_POLICE = 80;

const DAY = 86_400_000;
const ms = (at: Clock) => (at instanceof Date ? at.getTime() : Date.parse(at));
const iso = (t: number) => new Date(t).toISOString();
const plusDays = (day: string, n: number) => iso(Date.parse(`${day}T12:00:00Z`) + n * DAY).slice(0, 10);

// ---------------------------------------------------------------- who may put one up

type Owned = Card & { cert_at: string };
function owned(userId: number, cardId: number): Owned {
  const c = getDb().prepare("SELECT * FROM cards WHERE id = ?").get(cardId) as Owned | undefined;
  if (!c || c.owner_id !== userId) throw new NotFoundError("Card not found");
  return c;
}

/** The earliest day it can have been last seen, or why it cannot be called missing at all. `need`: what they can do about it. */
export type MayCallMissing = { ok: true; from: string } | { ok: false; why: string; need?: "cert" };
export function mayCallMissing(userId: number, cardId: number, at: Clock = new Date()): MayCallMissing {
  const db = getDb();
  const c = owned(userId, cardId);
  const no = (why: string): MayCallMissing => ({ ok: false, why });
  const key = slabKey({ cert: c.cert_number, grader: c.grader });
  if (!key) return { ok: false, need: "cert", why: "A notice goes by the grader and the cert number on the label, and this card does not have both" };
  if (c.quantity > 1) return no(`This entry stands for ${c.quantity} cards, and a cert number belongs to one`);
  const sold = "ShowSwap has it as sold, traded or handed over by you. A card you let go of cannot be called missing";
  if (isHandedOver(c.id) || db.prepare(`SELECT 1 FROM cards c WHERE c.id = ? AND ${LET_GO}`).get(c.id)) return no(sold);
  // How it came here last, if that was on ShowSwap.
  const came = (db.prepare("SELECT MAX(done_at) AS at FROM handovers WHERE to_id = ? AND new_card_id = ? AND status = 'done'").get(userId, c.id) as { at: string | null }).at ?? "";
  const [grader, cert] = key.split(" ");
  // The same slab on an older row of theirs, or on the row of whoever got it from them.
  const given = db
    .prepare(
      `SELECT h.done_at AS at, x.grader AS g1, x.cert_number AS c1, y.grader AS g2, y.cert_number AS c2 FROM handovers h
       LEFT JOIN cards x ON x.id = h.card_id LEFT JOIN cards y ON y.id = h.new_card_id WHERE h.from_id = ? AND h.status = 'done'`,
    )
    .all(userId) as { at: string; g1: string | null; c1: string | null; g2: string | null; c2: string | null }[];
  if (given.some((h) => h.at >= came && [[h.g1, h.c1], [h.g2, h.c2]].some(([g, n]) => slabKey({ grader: g ?? "", cert: n ?? "" }) === key))) return no(sold);
  const went = db.prepare("SELECT at FROM slabs_let_go WHERE owner_id = ? AND grader = ? AND cert = ?").get(userId, grader, cert) as { at: string } | undefined;
  if (went && went.at >= came) return no(sold);
  if (came && !c.cert_at) return { ok: true, from: showToday(null, came) };
  const from = plusDays((c.cert_at || c.created_at).slice(0, 10), MISSING_HAD_DAYS);
  if (from > showToday(null, at)) {
    return no(`It has been in your collection with this cert number since ${dayWords((c.cert_at || c.created_at).slice(0, 10))}. A slab has to be there for ${MISSING_HAD_DAYS} days before it can be called missing, so that nobody can claim one they only saw at a show`);
  }
  return { ok: true, from };
}

/** Where they can say they last had it: shows of the last weeks, their own first. */
export interface MissingPlace { show_id: number; slug: string; name: string; place: string; starts_on: string; ends_on: string; timezone: string; mine: boolean }
export function missingPlaces(userId: number, at: Clock = new Date()): MissingPlace[] {
  const today = showTodaySql(at);
  const since = iso(ms(at) - MISSING_BACK_DAYS * DAY).slice(0, 10);
  return (getDb()
    .prepare(
      `SELECT s.id AS show_id, s.slug, s.name, s.city AS place, s.starts_on, s.ends_on, s.timezone, EXISTS (SELECT 1 FROM show_vendors sv WHERE sv.show_id = s.id AND sv.user_id = ?) AS mine
       FROM shows s WHERE s.removed_at = '' AND s.starts_on <= ${today.sql} AND s.ends_on >= ? ORDER BY mine DESC, s.ends_on DESC, s.id DESC LIMIT 40`,
    )
    .all(userId, ...today.params, since) as (Omit<MissingPlace, "mine"> & { mine: number })[]).map((r) => ({ ...r, mine: r.mine === 1 }));
}

export interface MissingInput { last_on: string; /** Null: not at a show. */ show_id: number | null; police?: string; /** Vendors there and nearby may be told now. */ tell?: boolean }

/** Owner only. Nothing they write is shown to anybody: the words are made from the show's town and the day. */
export function startMissing(userId: number, cardId: number, input: MissingInput, at: Clock = new Date()): number {
  assertActive(userId);
  const db = getDb();
  const c = owned(userId, cardId);
  const may = mayCallMissing(userId, cardId, at);
  if (!may.ok) throw new ValidationError(may.why);
  const day = String(input.last_on ?? "");
  const today = showToday(null, at);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(day)) || iso(Date.parse(day)).slice(0, 10) !== day) throw new ValidationError("Say which day you last had it");
  if (day < plusDays(today, -MISSING_BACK_DAYS)) throw new ValidationError(`A notice is for the last ${MISSING_BACK_DAYS} days. For anything older, ask the grading company and the police`);
  if (day < may.from) throw new ValidationError(`Your collection can only vouch for days from ${dayWords(may.from)} on. Pick the day you last had it in your hands`);
  const show = input.show_id === null ? null : missingPlaces(userId, at).find((p) => p.show_id === input.show_id);
  if (show === undefined) throw new ValidationError("Pick the show from the list");
  // At a show it is the day there.
  if (day > showToday(show?.timezone, at)) throw new ValidationError("That day has not come yet");
  if (show && (day < plusDays(show.starts_on, -1) || day > plusDays(show.ends_on, 1))) throw new ValidationError(`${show.name} was not on that day. Pick another day, or another place`);
  const police = String(input.police ?? "").replace(/\s+/g, " ").trim();
  if (police.length > MAX_POLICE) throw new ValidationError(`Keep the report number under ${MAX_POLICE} characters`);
  const [grader, cert] = slabKey({ cert: c.cert_number, grader: c.grader }).split(" ");

  const now = ms(at);
  const open = db.prepare("SELECT * FROM missing_slabs WHERE grader = ? AND cert = ? AND status IN ('open','paused')").get(grader, cert) as MissingRow | undefined;
  if (open?.owner_id === userId) return open.id;
  if (open) {
    // Two people say that it is theirs. That is for the desk alone, and it is not said to either of them.
    toDesk(userId, open, "Has the same slab in their collection, and wanted to put up a notice too.");
    throw new ValidationError("There is a notice with this cert number already, and there can be one at a time. The people who run ShowSwap will look at it");
  }
  // Ending a notice that somebody disputed and putting it up again would go around the desk.
  const before = db
    .prepare(
      `SELECT 1 FROM missing_slabs m WHERE m.owner_id = ? AND m.grader = ? AND m.cert = ?
         AND (m.status = 'removed' OR EXISTS (SELECT 1 FROM reports r WHERE r.kind = 'missing' AND r.target_id = m.id AND r.status = 'open'))`,
    )
    .get(userId, grader, cert);
  if (before) throw new ValidationError("The people who run ShowSwap are looking at an earlier notice for this slab, or took it down. Another one cannot go up now");
  const n = db.prepare("SELECT COALESCE(SUM(created_at > ?), 0) AS day, COALESCE(SUM(status IN ('open','paused')), 0) AS open FROM missing_slabs WHERE owner_id = ?").get(iso(now - DAY), userId) as { day: number; open: number };
  if (n.day >= MAX_MISSING_DAY) throw new ValidationError(`You put up ${MAX_MISSING_DAY} notices in a day, which is the most. Add the others tomorrow`);
  if (n.open >= MAX_MISSING_OPEN) throw new ValidationError(`You have ${MAX_MISSING_OPEN} notices up, which is the most`);

  const id = tx(() => {
    const id = Number(
      db.prepare("INSERT INTO missing_slabs (owner_id, card_id, grader, cert, title, show_id, place, last_on, police, tell, until, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
        .run(userId, c.id, grader, cert, cardTitle(c).slice(0, 160), show?.show_id ?? null, show?.place ?? "", day, police, input.tell === false ? 0 : 1, iso(now + MISSING_DAYS * DAY), iso(now)).lastInsertRowid,
    );
    // Nobody should walk to a table for it.
    const t = showTodaySql(at);
    const out = db
      .prepare(`SELECT sc.id FROM show_cards sc JOIN show_vendors sv ON sv.id = sc.show_vendor_id JOIN shows s ON s.id = sv.show_id WHERE sc.card_id = ? AND sc.location <> 'off_site' AND s.ends_on >= ${t.sql}`)
      .all(c.id, ...t.params) as { id: number }[];
    const elsewhere = lentMissing(out.map((e) => e.id));
    for (const e of out) if (!elsewhere.has(e.id)) setLocation(userId, e.id, "off_site");
    return id;
  });
  const row = missingById(id)!;
  if (othersWith(userId, grader, cert)) toDesk(userId, row, "");
  tellVendors(row, at);
  return id;
}

/** Straight to the desk. When it is ShowSwap itself that noticed something, the owner of the notice stands in for the reporter. */
function toDesk(byId: number, r: MissingRow, words: string): void {
  const now = nowIso();
  getDb()
    .prepare("INSERT INTO reports (kind, target_id, reporter_id, about_id, words, shown, created_at) VALUES ('missing', ?, ?, ?, ?, ?, ?) ON CONFLICT (reporter_id, kind, target_id) DO NOTHING")
    .run(r.id, byId, r.owner_id, words, JSON.stringify(missingShown(r)), now);
  for (const id of deskOwners()) notify(id, { kind: "desk", dedupeKey: `desk:waiting:${now.slice(0, 10)}`, href: "/desk", text: "Somebody reported something on ShowSwap. It is waiting on your desk." });
}

// ---------------------------------------------------------------- telling vendors

/** Vendors at the show it went missing at, and at shows in the same state in the coming weeks, who have not been told. */
function tellVendors(r: MissingRow, at: Clock): void {
  if (!r.tell || r.status !== "open" || r.show_id === null) return;
  const db = getDb();
  const today = showToday(null, at);
  const people = (db
    .prepare(
      `SELECT DISTINCT sv.user_id AS id FROM show_vendors sv JOIN shows s ON s.id = sv.show_id JOIN shows here ON here.id = @show
       WHERE sv.removed_at = '' AND s.removed_at = '' AND sv.user_id <> @owner
         AND ((s.id = here.id AND s.ends_on >= @since) OR (here.region <> '' AND lower(s.region) = lower(here.region) AND s.ends_on >= @today AND s.starts_on <= @soon))
         AND NOT EXISTS (SELECT 1 FROM missing_told t WHERE t.missing_id = @id AND t.user_id = sv.user_id AND t.alert_at <> '') ORDER BY sv.user_id LIMIT 500`,
    )
    .all({ show: r.show_id, owner: r.owner_id, id: r.id, today, since: plusDays(today, -MISSING_NEAR_DAYS), soon: plusDays(today, MISSING_NEAR_DAYS) }) as { id: number }[]).map((x) => x.id);
  const closed = closedTo(r.owner_id);
  const lately = db.prepare("SELECT COUNT(*) AS n FROM missing_told WHERE user_id = ? AND alert_at > ?");
  const put = db.prepare("INSERT INTO missing_told (missing_id, user_id, alert_at) VALUES (?, ?, ?) ON CONFLICT (missing_id, user_id) DO UPDATE SET alert_at = excluded.alert_at");
  for (const id of people) {
    if (closed.has(id) || (lately.get(id, iso(ms(at) - DAY)) as { n: number }).n >= MAX_MISSING_ALERTS) continue;
    put.run(r.id, id, iso(ms(at)));
    notify(id, {
      kind: "missing", dedupeKey: `missing:${rowKey(r)}`, href: `/missing/${r.id}`,
      text: `The owner of ${slabName(r)} says it went missing ${whenWhere(r)}. If it comes to your table, you can let them know through ShowSwap. Please do not confront anybody: it may be a mistake.`,
    });
  }
}
/**
 * What falls due by itself: notices that run out, the word before that, vendors who signed up since, and the one line to an owner that
 * somebody saw the notice. Runs when somebody opens a page of a show or their alerts. With no notices it is one small query.
 */
export function sweepMissing(at: Clock = new Date()): void {
  const db = getDb();
  if (!db.prepare("SELECT 1 FROM missing_slabs LIMIT 1").get()) return;
  const now = iso(ms(at));
  db.prepare("DELETE FROM missing_slabs WHERE status NOT IN ('open','paused') AND ended_at < ?").run(iso(ms(at) - KEEP_DAYS * DAY));
  const rows = db.prepare("SELECT * FROM missing_slabs m WHERE status IN ('open','paused') AND NOT EXISTS (SELECT 1 FROM accounts_off o WHERE o.user_id = m.owner_id)").all() as MissingRow[];
  for (const r of rows) {
    const href = `/cards/${r.card_id}/missing`;
    const mine = (key: string, text: string) => notify(r.owner_id, { kind: "missing", dedupeKey: `${key}:${rowKey(r)}`, href, text });
    if (r.until <= now) {
      endMissing(r, "expired");
      mine("missing-out", `Your notice about ${slabName(r)} has run out, and nobody sees it any more. If it is still missing, put it up again.`);
      continue;
    }
    if (r.status !== "open") continue;
    if (Date.parse(r.until) - ms(at) <= MISSING_REMIND_DAYS * DAY) mine(`missing-soon:${r.until}`, `Your notice about ${slabName(r)} runs out on ${dayWords(r.until.slice(0, 10))}. Still missing? One tap keeps it up.`);
    if (wasSeen(r, at)) mine("missing-seen", `Somebody saw your notice about ${slabName(r)}. We never say who, where or when. The page has what you can do next.`);
    tellVendors(r, at);
  }
}
const wasSeen = (r: Pick<MissingRow, "id">, at: Clock) =>
  getDb().prepare("SELECT 1 FROM missing_told WHERE missing_id = ? AND seen_at <> '' AND seen_at < ? LIMIT 1").get(r.id, iso(ms(at) - MISSING_SEEN_DAYS * DAY)) !== undefined;

// ---------------------------------------------------------------- the moment it matters

const notice = (r: MissingRow): MissingNotice => ({ id: r.id, title: r.title, grader: r.grader, cert: r.cert, words: missingWords(r) });

/**
 * Notices that are up for these slabs, by their key (slabKey). Of other people only. None is no news: it does not mean that a slab
 * is anybody's or genuine, and no screen says so. Call sawMissing when one is on the screen.
 */
export function noticesFor(userId: number, slabs: readonly HasCert[]): Map<string, MissingNotice> {
  return new Map([...rowsFor(slabs)].filter(([, r]) => r.owner_id !== userId).map(([k, r]) => [k, notice(r)]));
}
function rowsFor(slabs: readonly HasCert[]): Map<string, MissingRow> {
  const keys = [...new Set(slabs.map(slabKey).filter(Boolean))];
  const db = getDb();
  if (!keys.length || !db.prepare("SELECT 1 FROM missing_slabs WHERE status IN ('open','paused') LIMIT 1").get()) return new Map();
  const rows = db
    .prepare(
      `SELECT m.* FROM missing_slabs m WHERE m.status = 'open' AND m.until > ? AND m.grader || ' ' || m.cert IN (SELECT value FROM json_each(?))
         AND NOT EXISTS (SELECT 1 FROM accounts_off o WHERE o.user_id = m.owner_id)`,
    )
    .all(nowIso(), JSON.stringify(keys)) as MissingRow[];
  return new Map(rows.map((r) => [`${r.grader} ${r.cert}`, r]));
}
/** The same by card id, for cards of anybody. Left out when it is the owner of the notice who is handing the card on: then it is found. */
export function noticesForCards(userId: number, cardIds: readonly number[]): Map<number, MissingNotice> {
  if (!cardIds.length) return new Map();
  const cards = getDb().prepare("SELECT id, owner_id, grader, cert_number AS cert FROM cards WHERE cert_number <> '' AND id IN (SELECT value FROM json_each(?))").all(JSON.stringify(cardIds)) as { id: number; owner_id: number; grader: string; cert: string }[];
  return noticesOn(userId, cards);
}
/** The same for cards that have been read already. */
export function noticesOn(userId: number, all: readonly { id: number; owner_id: number; grader: string; cert: string }[]): Map<number, MissingNotice> {
  const cards = all.filter((c) => c.cert !== ""), rows = rowsFor(cards);
  return new Map(cards.flatMap((c) => {
    const r = rows.get(slabKey(c));
    return r && r.owner_id !== userId && r.owner_id !== c.owner_id ? [[c.id, notice(r)] as const] : [];
  }));
}
/** A number read off a label whose code does not say which company it is from. Every notice with that number: the label tells. */
export function noticesByNumber(userId: number, number: string, grader = ""): MissingNotice[] {
  const cert = normCert(number);
  if (cert.length < 5) return [];
  const g = normGrader(grader);
  const rows = getDb().prepare("SELECT grader FROM missing_slabs WHERE cert = ? AND status = 'open'").all(cert) as { grader: string }[];
  return [...noticesFor(userId, rows.filter((r) => !g || r.grader === g).map((r) => ({ grader: r.grader, cert }))).values()];
}
/** These were on this person's screen, so they hear when it is over. The owner hears days later that somebody saw it, and no more. */
export function sawMissing(userId: number, ids: readonly number[], at: Clock = new Date()): void {
  const put = getDb().prepare("INSERT INTO missing_told (missing_id, user_id, seen_at) VALUES (?, ?, ?) ON CONFLICT (missing_id, user_id) DO UPDATE SET seen_at = excluded.seen_at WHERE seen_at = ''");
  for (const id of new Set(ids)) {
    const r = missingById(id);
    if (r?.status === "open" && r.owner_id !== userId) put.run(id, userId, iso(ms(at)));
  }
}
/** Before cards go into a case: these can, and these have a notice to be read first. */
export function splitByNotice(userId: number, cardIds: readonly number[]): { clear: number[]; held: { card_id: number; notice: MissingNotice }[] } {
  const found = noticesForCards(userId, cardIds);
  return { clear: cardIds.filter((id) => !found.has(id)), held: [...found].map(([card_id, n]) => ({ card_id, notice: n })) };
}

// ---------------------------------------------------------------- reading one

/** For somebody who was told, or has a slab with that number. Never the owner's name, and never who else was told. */
export interface MissingView extends MissingNotice {
  status: "open" | "paused";
  /** The slab is among their own cards: they can say that there is a mistake. */
  holding: { card_id: number; name: string } | null;
  /** Null: they can write to the owner. */
  no_contact: string | null;
  show: { name: string; slug: string } | null;
}
export function readMissing(userId: number, id: number): MissingView | null {
  const r = missingById(id);
  if (!r || (r.status !== "open" && r.status !== "paused") || r.owner_id === userId || !knowsOf(userId, r)) return null;
  if (getDb().prepare("SELECT 1 FROM accounts_off WHERE user_id = ?").get(r.owner_id)) return null;
  const card = holds(userId, r)
    ? (getDb().prepare("SELECT id AS card_id, name, grader, cert_number AS cert FROM cards WHERE owner_id = ? AND cert_number <> ''").all(userId) as { card_id: number; name: string; grader: string; cert: string }[]).find((c) => slabKey(c) === `${r.grader} ${r.cert}`)
    : undefined;
  const show = r.show_id === null ? undefined : (getDb().prepare("SELECT name, slug FROM shows WHERE id = ? AND removed_at = ''").get(r.show_id) as { name: string; slug: string } | undefined);
  // The reason would have the owner's name in it.
  return { ...notice(r), status: r.status, holding: card ? { card_id: card.card_id, name: card.name } : null, no_contact: whyApart(userId, r.owner_id) || isNewTo(userId, r.owner_id) ? "The owner can’t be written to here at the moment." : null, show: show ?? null };
}

/** The holder's own choice: a conversation like any other, in which both see each other's names. Returns the thread. */
export function writeToMissingOwner(userId: number, id: number, words: string): number {
  assertActive(userId);
  const r = missingById(id);
  if (!r || !readMissing(userId, id)) throw new NotFoundError("That notice is over");
  if (whyApart(userId, r.owner_id) || isNewTo(userId, r.owner_id)) throw new ValidationError("The owner can’t be written to here at the moment");
  const body = String(words ?? "").trim();
  if (!body) throw new ValidationError("Write a line to them first");
  return tx(() => {
    const thread = getOrCreateThread(userId, r.owner_id);
    sendMessage(userId, thread.id, body);
    return thread.id;
  });
}

/**
 * "There is a mistake": one tap by somebody who has a slab with this number among their cards. The notice is off every screen until the
 * desk has looked. Once the desk has looked and left it up, another tap reaches the desk but does not take it down again.
 */
export function disputeMissing(userId: number, id: number): void {
  assertActive(userId);
  const r = missingById(id);
  if (!r || !readMissing(userId, id)) throw new NotFoundError("That notice is over");
  if (!holds(userId, r)) throw new NotAllowedError("Only somebody who has this slab among their cards can do that. You can report the notice instead");
  const kept = getDb().prepare("SELECT 1 FROM reports WHERE kind = 'missing' AND target_id = ? AND status = 'left' AND reporter_id <> about_id").get(id);
  report(userId, "missing", id, "Has this slab among their cards, and says that there is a mistake.");
  if (kept || !getDb().prepare("UPDATE missing_slabs SET status = 'paused' WHERE id = ? AND status = 'open'").run(id).changes) return;
  notify(r.owner_id, {
    kind: "missing", dedupeKey: `missing-pause:${rowKey(r)}`, href: `/cards/${r.card_id}/missing`,
    text: `Your notice about ${slabName(r)} is paused: somebody told us that there may be a mistake. The people who run ShowSwap will look at it. Nobody sees it until then.`,
  });
}

// ---------------------------------------------------------------- the owner

export interface MyMissing {
  id: number; status: MissingStatus; title: string; grader: string; cert: string; words: string; last_on: string; until: string; police: string; photo: boolean;
  show: { name: string; slug: string } | null;
  /** Vendors who got an alert. */
  told: number;
  /** Somebody had it on their screen, some days ago or longer. Never who, where or when. */
  seen: boolean;
}
/** Owner only: the notice about this card, if one is up or the desk took it down. */
export function myMissing(userId: number, cardId: number, at: Clock = new Date()): MyMissing | null {
  const db = getDb();
  const r = db.prepare("SELECT * FROM missing_slabs WHERE owner_id = ? AND card_id = ? AND status IN ('open','paused','removed') ORDER BY status = 'removed', id DESC LIMIT 1").get(userId, cardId) as MissingRow | undefined;
  if (!r) return null;
  const show = r.show_id === null ? undefined : (db.prepare("SELECT name, slug FROM shows WHERE id = ? AND removed_at = ''").get(r.show_id) as { name: string; slug: string } | undefined);
  return {
    id: r.id, status: r.status, title: r.title, grader: r.grader, cert: r.cert, words: missingWords(r), last_on: r.last_on, until: r.until, police: r.police, show: show ?? null,
    photo: db.prepare("SELECT 1 FROM missing_photos WHERE missing_id = ?").get(r.id) !== undefined,
    told: (db.prepare("SELECT COUNT(*) AS n FROM missing_told WHERE missing_id = ? AND alert_at <> ''").get(r.id) as { n: number }).n,
    seen: wasSeen(r, at),
  };
}
function mineToChange(userId: number, id: number): MissingRow {
  const r = missingById(id);
  if (!r || r.owner_id !== userId || (r.status !== "open" && r.status !== "paused")) throw new NotFoundError("That notice is over");
  return r;
}
/** Owner only: "I have it again". Everybody who was told hears that it is over, and nothing of it stays with the card. */
export function foundMissing(userId: number, id: number): void {
  tx(() => endMissing(mineToChange(userId, id), "found"));
}
/** Owner only: still missing. Another MISSING_DAYS from now. */
export function renewMissing(userId: number, id: number, at: Clock = new Date()): void {
  assertActive(userId);
  getDb().prepare("UPDATE missing_slabs SET until = ? WHERE id = ?").run(iso(ms(at) + MISSING_DAYS * DAY), mineToChange(userId, id).id);
}
/** Owner only. Nobody else ever sees either. */
export function saveMissingPolice(userId: number, id: number, police: string): void {
  const text = String(police ?? "").replace(/\s+/g, " ").trim();
  if (text.length > MAX_POLICE) throw new ValidationError(`Keep the report number under ${MAX_POLICE} characters`);
  getDb().prepare("UPDATE missing_slabs SET police = ? WHERE id = ?").run(text, mineToChange(userId, id).id);
}
export function saveMissingPhoto(userId: number, id: number, file: Uint8Array | null): void {
  const r = mineToChange(userId, id);
  if (!file) { getDb().prepare("DELETE FROM missing_photos WHERE missing_id = ?").run(r.id); return; }
  const p = cleanPhoto(file);
  getDb().prepare("INSERT OR REPLACE INTO missing_photos (missing_id, type, data) VALUES (?, ?, ?)").run(r.id, p.type, Buffer.from(p.bytes).toString("base64"));
}
export function getMissingPhoto(userId: number, id: number): { type: string; bytes: Uint8Array<ArrayBuffer> } | null {
  const p = getDb().prepare("SELECT p.type, p.data FROM missing_photos p JOIN missing_slabs m ON m.id = p.missing_id WHERE m.id = ? AND m.owner_id = ?").get(id, userId) as { type: string; data: string } | undefined;
  return p ? { type: p.type, bytes: new Uint8Array(Buffer.from(p.data, "base64")) } : null;
}
/** Of these cards of theirs, the ones with a notice up. */
export function myMissingIds(userId: number, cardIds: readonly number[]): Set<number> {
  if (!cardIds.length) return new Set();
  return new Set((getDb().prepare("SELECT card_id AS id FROM missing_slabs WHERE owner_id = ? AND status IN ('open','paused') AND card_id IN (SELECT value FROM json_each(?))").all(userId, JSON.stringify(cardIds)) as { id: number }[]).map((r) => r.id));
}
/** The card a notice of theirs is about. Null when the notice is not theirs or is over. */
export function ownMissingCard(userId: number, id: number): number | null {
  const r = missingById(id);
  return r && r.owner_id === userId && ["open", "paused", "removed"].includes(r.status) ? r.card_id : null;
}
