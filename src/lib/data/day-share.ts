// "Get a link to share": one day of one person on a page that anybody with its address can open. What is stored is only what they left
// ticked, as it was at that moment: the page never looks at their account again, so nothing can turn up on it later. The two things
// that are looked up again only ever take something away: a vendor whose table is not public any more loses their name, and a page
// whose person, show or table is gone is gone.
import { randomBytes } from "node:crypto";
import { getDb } from "@/lib/db";
import { nowIso, type Clock } from "@/lib/format";
import type { Show } from "@/lib/types";
import { PREVIEW } from "@/lib/day-art/size";
import { choose, isEmpty, plain, readChoices, type Choices, type DayFacts } from "@/lib/day/facts";
import { cleanPhoto } from "@/lib/eyes/photo";
import { getDay, type DaySide } from "./day";
import { NotFoundError, ValidationError } from "./errors";
import { getShow } from "./shows";
import { assertActive } from "./standing";
import { tx } from "./util";

/** Links one person can have on at the same time. */
export const MAX_DAY_LINKS = 60;
export const DAY_TAKEN_DOWN = "This page was taken down by the people who run ShowSwap";
const TOKEN = /^[A-Za-z0-9_-]{22}$/;

interface ShareRow { id: number; token: string; user_id: number; show_id: number; side: DaySide; day: string; doc: string; named: string; choices: string; picture: string; removed_at: string; updated_at: string }
interface Doc { facts: DayFacts }

export interface DayShare { id: number; token: string; choices: Choices; /** Taken down by the desk: it cannot be switched on again. */ removed: boolean; /** What the page shows now, to compare with what it would show. */ facts: DayFacts }

const find = (userId: number, showId: number, side: DaySide, day: string) =>
  getDb().prepare("SELECT * FROM day_shares WHERE user_id = ? AND show_id = ? AND side = ? AND day = ?").get(userId, showId, side, day) as ShareRow | undefined;

/** My link for this day, or null when it is private. */
export function getDayShare(userId: number, showId: number, side: DaySide, day: string): DayShare | null {
  const r = find(userId, showId, side, day);
  return r ? { id: r.id, token: r.token, choices: readChoices(JSON.parse(r.choices)), removed: r.removed_at !== "", facts: (JSON.parse(r.doc) as Doc).facts } : null;
}

/** The facts as they would stand on the page with these ticks. One function for what they are shown and for what is stored. */
export function chosenDay(userId: number, facts: DayFacts, choices: Choices): DayFacts {
  const { name } = getDb().prepare("SELECT name FROM users WHERE id = ?").get(userId) as { name: string };
  return choose(facts, choices, name);
}

/**
 * Switch the link on, or put what is ticked now on the page that is on already (the address stays the same).
 * `picture`: the preview for chats and feeds, drawn on their own phone. Null: the page has none.
 */
export function shareDay(userId: number, showId: number, input: { side?: DaySide; day?: string; choices?: unknown; picture?: Uint8Array | null }, at: Clock = new Date()): { token: string } {
  assertActive(userId);
  const side: DaySide = input.side === "table" ? "table" : "walk";
  const page = getDay(userId, showId, { side, day: String(input.day ?? "") }, at);
  if (!page || page.side !== side || page.day !== String(input.day ?? "")) throw new NotFoundError("There is nothing to share from that day");
  const choices = readChoices(input.choices);
  const facts = chosenDay(userId, page.facts, choices);
  if (isEmpty(facts)) throw new ValidationError("Leave at least one thing ticked: there is nothing on the picture");
  const picture = input.picture?.length ? cleanPhoto(input.picture) : null;
  if (picture && (picture.width !== PREVIEW.width || picture.height !== PREVIEW.height)) throw new ValidationError("The preview picture has the wrong size");
  const db = getDb();
  return tx(() => {
    const had = find(userId, showId, side, page.day);
    if (had?.removed_at) throw new ValidationError(DAY_TAKEN_DOWN);
    const { n } = db.prepare("SELECT COUNT(*) AS n FROM day_shares WHERE user_id = ?").get(userId) as { n: number };
    if (!had && n >= MAX_DAY_LINKS) throw new ValidationError(`You have ${MAX_DAY_LINKS} links on, which is the most. Switch one off first`);
    const token = had?.token ?? randomBytes(16).toString("base64url");
    const now = nowIso();
    db.prepare(
      `INSERT INTO day_shares (token, user_id, show_id, side, day, doc, named, choices, picture, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (user_id, show_id, side, day) DO UPDATE SET doc = excluded.doc, named = excluded.named, choices = excluded.choices, picture = excluded.picture, updated_at = excluded.updated_at`,
    ).run(token, userId, showId, side, page.day, JSON.stringify({ facts } satisfies Doc), JSON.stringify(vendorsIn(facts, showId)), JSON.stringify(choices), picture ? Buffer.from(picture.bytes).toString("base64") : "", now, now);
    return { token };
  });
}

/** Switch it off. The address is gone for good: the next link is another one. */
export function stopSharingDay(userId: number, showId: number, side: DaySide, day: string): void {
  // One that was taken down stays on file, so that it cannot be put up again by switching it off and on.
  getDb().prepare("DELETE FROM day_shares WHERE user_id = ? AND show_id = ? AND side = ? AND day = ? AND removed_at = ''").run(userId, showId, side === "table" ? "table" : "walk", String(day ?? ""));
}

const namesIn = (f: DayFacts) => new Set(f.side === "walk" ? [...f.cards.map((c) => c.from), ...f.stamps.map((s) => s.from), ...f.walks.flatMap((w) => w.stops.map((s) => s.name))].filter(Boolean) : []);
type Named = Record<string, number[]>;
/** Whose name each one is, to ask later whether it may still be shown. */
function vendorsIn(f: DayFacts, showId: number): Named {
  const out: Named = {};
  const names = namesIn(f);
  for (const v of publicVendors(showId)) if (names.has(v.name)) (out[v.name] ??= []).push(v.id);
  return out;
}
const publicVendors = (showId: number) =>
  (getDb()
    .prepare(
      `SELECT u.id AS id, u.name AS name FROM show_vendors sv JOIN users u ON u.id = sv.user_id
       WHERE sv.show_id = ? AND sv.removed_at = '' AND NOT EXISTS (SELECT 1 FROM accounts_off o WHERE o.user_id = u.id)`,
    )
    .all(showId) as { id: number; name: string }[]).map((v) => ({ id: v.id, name: plain(v.name) }));

function live(token: string): { row: ShareRow; show: Show } | null {
  if (!TOKEN.test(String(token ?? ""))) return null;
  const row = getDb()
    .prepare("SELECT d.* FROM day_shares d WHERE d.token = ? AND d.removed_at = '' AND NOT EXISTS (SELECT 1 FROM accounts_off o WHERE o.user_id = d.user_id)")
    .get(token) as ShareRow | undefined;
  const show = row && getShow(row.show_id);
  if (!row || !show) return null;
  // A table that was taken down is on no public page, and this would be one.
  if (row.side === "table" && !getDb().prepare("SELECT 1 FROM show_vendors WHERE show_id = ? AND user_id = ? AND removed_at = ''").get(row.show_id, row.user_id)) return null;
  return { row, show };
}

export interface PublicDay { id: number; facts: DayFacts; show: Show; /** Changes when the picture does. */ version: string; picture: boolean; /** Which day of theirs it is. Only for the person it belongs to. */ own: { side: DaySide; day: string } | null }
/** Anybody with the address. Null: there is no such page, or not any more, and nobody is told which. */
export function publicDay(token: string, viewerId: number | null = null): PublicDay | null {
  const found = live(token);
  if (!found) return null;
  const { row, show } = found;
  const { facts } = JSON.parse(row.doc) as Doc;
  const named = JSON.parse(row.named) as Named;
  const now = new Map(publicVendors(row.show_id).map((v) => [v.id, v.name]));
  // Under the name they go by today, or not at all. Two tables of one name cannot be told apart here, so either both are fine or none.
  const name = (was: string): string => {
    const ids = Object.hasOwn(named, was) ? named[was] : [];
    const names = new Set(ids.map((id) => now.get(id) ?? ""));
    return names.size === 1 ? [...names][0] : "";
  };
  const shown: DayFacts = facts.side === "table" ? facts : {
    ...facts,
    cards: facts.cards.map((c) => ({ ...c, from: name(c.from) })), stamps: facts.stamps.map((s) => ({ ...s, from: name(s.from) })),
    walks: facts.walks.map((w) => ({ ...w, stops: w.stops.map((s) => ({ ...s, name: name(s.name) })) })),
  };
  return { id: row.id, facts: shown, show, version: row.updated_at.replace(/\D/g, ""), picture: row.picture !== "", own: row.user_id === viewerId ? { side: row.side, day: row.day } : null };
}
/** The preview for chats and feeds. */
export function publicDayPicture(token: string): Uint8Array<ArrayBuffer> | null {
  const found = live(token);
  return found?.row.picture ? new Uint8Array(Buffer.from(found.row.picture, "base64")) : null;
}
