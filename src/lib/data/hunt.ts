// "Hunt together": two to five friends at one show, who share the tables and look for each other's cards. Starting a group, joining by a
// link, what each of them shares, what they answer each other, and leaving. Whose turn a table is and what that does to a walk: ./hunt-share.
//
// - Joining is a yes to one sentence (the page shows it): the wants they leave ticked, and the stop they go to next.
// - A link says nothing about who is in the group to anybody who is not signed in, and first names to those who are. When it does not
//   work it says so in the same words, whether the group is full, over, closed or has somebody in it they are apart from (./standing).
// - One thing is told by itself: where and when they meet, in Alerts and on every page of the show until that time. The others answer with one
//   tap, and that rings nobody. Never that somebody has seen it: that would tell on them, and does not mean that they come. What friends found is
//   there when somebody looks.
import { randomBytes } from "node:crypto";
import { getDb } from "@/lib/db";
import { LANDMARK_LABEL, boothIndex, boothKey, type LandmarkKind } from "@/lib/floormap";
import { cardTitle, formatDateRange, showPhase, showToday, type Clock } from "@/lib/format";
import { clockText } from "@/lib/route";
import { shortList } from "@/lib/sets/checklist";
import type { CaseEntry, Show, Want } from "@/lib/types";
import { NotFoundError, ValidationError } from "./errors";
import { arrange, crewOf, groupIdOf, hallOf, isWaiting, sharedHits, sharedSets, shownNews, sweepHunts, takeOutOfHunt, wasQuiet, type Arranged, type Crew, type GroupRow, type Hall, type HuntReply, type HuntWhy, type Person, type Says } from "./hunt-share";
import { getShowMap } from "./maps";
import { notify } from "./notifications";
import { getCaseEntries } from "./market";
import { copiesWanted, requestReservation } from "./reservations";
import { ring } from "./ring";
import { myBuiltSets, setNames } from "./sets";
import { getShow } from "./shows";
import { anyApart, assertActive } from "./standing";
import { cleanIds, nowIso, tx } from "./util";
import { minuteAt, ownStops, tablesAhead } from "./walk";

export type { HuntReply, HuntWhy, Says };
export { sweepHunts };
export const MAX_HUNT_PEOPLE = 5;
export const MAX_HUNT_NAME = 20;
/** Wants one person can share with a group. */
export const MAX_HUNT_WANTS = 40;
export const HUNT_LINK_OFF = "This link does not work any more. Ask your friend for a new one";
const CODE = /^[A-Za-z0-9_-]{16}$/;
const newCode = () => randomBytes(12).toString("base64url");
const SAYS: readonly Says[] = ["good", "poor", "gone"];

const dayOf = (show: Show, at: Clock) => (showPhase(show, at) === "live" ? showToday(show.timezone, at) : show.starts_on);
function openShow(showId: number, at: Clock): Show {
  const show = getShow(showId);
  if (!show) throw new NotFoundError("Show not found");
  if (showPhase(show, at) === "past") throw new ValidationError("This show is over");
  return show;
}
/** "Casey Collector" -> "Casey". */
export const firstName = (name: string) => (name.trim().split(/\s+/)[0] ?? "").slice(0, MAX_HUNT_NAME) || "Friend";
function cleanName(text: unknown): string {
  const name = String(text ?? "").replace(/[\u0000-\u001f\u200b-\u200f\u202a-\u202e\u2060-\u2069]+/g, " ").replace(/\s+/g, " ").trim();
  if (!name) throw new ValidationError("Write a first name, so your friends know who you are");
  if ([...name].length > MAX_HUNT_NAME) throw new ValidationError(`Keep the name under ${MAX_HUNT_NAME + 1} letters`);
  return name;
}
/** Their wants that count at this show, newest first. */
export function huntWants(userId: number, showId: number): Pick<Want, "id" | "query">[] {
  return getDb().prepare("SELECT id, query FROM wants WHERE user_id = ? AND paused = 0 AND (show_id IS NULL OR show_id = ?) ORDER BY id DESC").all(userId, showId) as Pick<Want, "id" | "query">[];
}
function cleanWants(userId: number, showId: number, ids: readonly number[]): string {
  const own = new Set(huntWants(userId, showId).map((w) => w.id));
  const wants = cleanIds(ids).filter((id) => own.has(id));
  if (wants.length > MAX_HUNT_WANTS) throw new ValidationError(`Share up to ${MAX_HUNT_WANTS} wants. Untick a few`);
  return JSON.stringify(wants);
}

export interface HuntSet { id: number; name: string; missing: { slot: string; name: string; shared: boolean }[] }
/** The sets they build with the numbers they still miss, `shared` as given. For their own eyes. */
export function huntSets(userId: number, shared: Record<string, readonly string[]> = {}): HuntSet[] {
  const sets = myBuiltSets(userId).filter((s) => s.missing.length), names = sets.length ? setNames(sets) : {};
  return sets.map((s) => ({ id: s.id, name: s.name, missing: s.missing.map((slot) => ({ slot, name: names[s.id]?.[slot] ?? "", shared: shared[s.id]?.includes(slot) ?? false })) }));
}
/** Set -> the numbers they left ticked, or "all" of those they miss. */
export type SharedNumbers = Record<string, readonly string[] | "all">;
function cleanSets(userId: number, ticked: SharedNumbers): string {
  const out: Record<string, string[]> = {};
  if (Object.keys(ticked).length) for (const s of myBuiltSets(userId)) {
    const may = ticked[s.id], left = may === "all" ? s.missing : may ? s.missing.filter((slot) => may.includes(slot)) : [];
    if (left.length) out[s.id] = left;
  }
  return JSON.stringify(out);
}

interface In { show: Show; crew: Crew; me: Person }
function find(userId: number, showId: number, at: Clock): In | null {
  const show = getShow(showId), id = groupIdOf(userId, showId);
  if (!show || id === null || showPhase(show, at) === "past") return null;
  const crew = crewOf(id, dayOf(show, at)), me = crew?.people.find((p) => p.id === userId);
  return crew && me ? { show, crew, me } : null;
}
function inGroup(userId: number, showId: number, at: Clock): In {
  openShow(showId, at);
  const found = find(userId, showId, at);
  if (!found) throw new NotFoundError("You are not in a group at this show any more");
  return found;
}
/** Splits the tables again, now that this person has changed something. What each goes to anyway is written down first, or it would come in, and move tables, when they open their walk. */
function resettle(userId: number, showId: number, at: Clock, hall: Hall, why: HuntWhy): void {
  const own = ownStops(getShow(showId)!, at, hall);
  for (const p of why === "joined" ? find(userId, showId, at)?.crew.people ?? [] : [{ id: userId }]) own(p.id);
  const now = find(userId, showId, at);
  if (now) arrange(now.crew, now.show, at, hall, why);
}
const put = (userId: number, showId: number, column: "wants" | "sets" | "self" | "replies" | "solo" | "name", value: string | number) =>
  getDb().prepare(`UPDATE hunt_people SET ${column} = ? WHERE user_id = ? AND show_id = ?`).run(value, userId, showId);

// ---------------------------------------------------------------- coming and going

export interface JoinHunt { /** They have read whom they leave, and said yes. */ leave?: boolean; name: unknown; /** Ids of the wants they left ticked. */ wants: readonly number[]; /** The missing numbers of their sets they left ticked. */ sets?: SharedNumbers }

/** Tables they were done with before there was a group. */
function beenTo(userId: number, showId: number): string {
  const rows = getDb().prepare("SELECT DISTINCT sc.show_vendor_id AS id FROM walk_cards w JOIN show_cards sc ON sc.id = w.show_card_id JOIN show_vendors sv ON sv.id = sc.show_vendor_id WHERE w.user_id = ? AND w.done_at IS NOT NULL AND sv.show_id = ?").all(userId, showId) as { id: number }[];
  return JSON.stringify(rows.map((r) => r.id));
}
function addPerson(userId: number, showId: number, groupId: number, input: JoinHunt): void {
  getDb().prepare("INSERT INTO hunt_people (user_id, show_id, group_id, name, wants, sets, been, joined_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    .run(userId, showId, groupId, cleanName(input.name), cleanWants(userId, showId, input.wants), cleanSets(userId, input.sets ?? {}), beenTo(userId, showId), nowIso());
}

/** A group of one, with a link for the others. Tapped twice it is still one group. */
export function startHunt(userId: number, showId: number, input: JoinHunt, at: Clock = new Date()): void {
  assertActive(userId);
  openShow(showId, at);
  sweepHunts(at);
  tx(() => {
    if (groupIdOf(userId, showId) !== null) return;
    const { lastInsertRowid } = getDb().prepare("INSERT INTO hunt_groups (show_id, code, created_at) VALUES (?, ?, ?)").run(showId, newCode(), nowIso());
    addPerson(userId, showId, Number(lastInsertRowid), input);
  });
}

/** The group behind a link, when this person may join it. */
function behind(userId: number, showId: number, code: string): GroupRow | null {
  if (!CODE.test(code)) return null;
  const db = getDb();
  const group = db.prepare("SELECT * FROM hunt_groups WHERE code = ? AND show_id = ? AND open = 1").get(code, showId) as GroupRow | undefined;
  if (!group) return null;
  const ids = (db.prepare("SELECT user_id AS id FROM hunt_people WHERE group_id = ?").all(group.id) as { id: number }[]).map((r) => r.id);
  return !ids.length || ids.length >= MAX_HUNT_PEOPLE || anyApart([userId, ...ids]) ? null : group;
}
/** A link to the group they are in: it only opens it, also when the group is full. */
export const isOwnHunt = (userId: number, showId: number, code: string): boolean =>
  Boolean(getDb().prepare("SELECT 1 FROM hunt_people p JOIN hunt_groups g ON g.id = p.group_id WHERE p.user_id = ? AND p.show_id = ? AND g.code = ?").get(userId, showId, code));
/** What the link shows before a yes: first names, and nothing else. Null: it does not work, for whatever reason. */
export function peekHunt(userId: number, showId: number, code: string, at: Clock = new Date()): string[] | null {
  const show = getShow(showId);
  const group = show && showPhase(show, at) !== "past" ? behind(userId, showId, code) : null;
  return group && (getDb().prepare("SELECT name FROM hunt_people WHERE group_id = ? ORDER BY joined_at, user_id").all(group.id) as { name: string }[]).map((r) => firstName(r.name));
}
export function joinHunt(userId: number, showId: number, code: string, input: JoinHunt, at: Clock = new Date()): void {
  assertActive(userId);
  openShow(showId, at);
  const hall = hallOf(showId);
  tx(() => {
    const mine = groupIdOf(userId, showId);
    if (mine !== null) {
      // Tapped twice.
      if ((getDb().prepare("SELECT code FROM hunt_groups WHERE id = ?").get(mine) as { code: string }).code === code) return;
      const others = getDb().prepare("SELECT 1 FROM hunt_people WHERE group_id = ? AND user_id <> ? LIMIT 1").get(mine, userId);
      if (others && !input.leave) throw new ValidationError("You are already in a group at this show, and somebody is in it with you. Open the link again to leave them");
    }
    const group = behind(userId, showId, code);
    if (!group) throw new NotFoundError(HUNT_LINK_OFF);
    const name = cleanName(input.name).toLowerCase();
    if ((getDb().prepare("SELECT name FROM hunt_people WHERE group_id = ?").all(group.id) as { name: string }[]).some((p) => p.name.toLowerCase() === name)) {
      throw new ValidationError("Somebody in this group goes by that name already. Add a letter to yours");
    }
    takeOutOfHunt(userId, showId);
    addPerson(userId, showId, group.id, input);
    resettle(userId, showId, at, hall, "joined");
  });
}
/** One tap, and it is as if they had never been in it. */
export function leaveHunt(userId: number, showId: number): void {
  takeOutOfHunt(userId, showId);
}
/** "That is everybody": the link stops. On again it is another one, so that the old picture of a code lets nobody in. */
export function setHuntLink(userId: number, showId: number, on: boolean, at: Clock = new Date()): void {
  assertActive(userId);
  const { crew: { group } } = inGroup(userId, showId, at);
  if (Boolean(group.open) === on) return;
  getDb().prepare("UPDATE hunt_groups SET open = ?, code = ? WHERE id = ?").run(on ? 1 : 0, newCode(), group.id);
}

// ---------------------------------------------------------------- what they share, and who goes where

/** The wants the others may see from now on, and the missing numbers. Without `sets` those stay as they are. */
export function shareHuntWants(userId: number, showId: number, ids: readonly number[], at: Clock = new Date(), sets?: SharedNumbers): void {
  assertActive(userId);
  const hall = hallOf(showId);
  tx(() => {
    const { crew, me } = inGroup(userId, showId, at), next = cleanWants(userId, showId, ids);
    const had = JSON.stringify(me.sets), numbers = sets ? cleanSets(userId, sets) : had;
    if (next === JSON.stringify(me.wants) && numbers === had) return;
    put(userId, showId, "wants", next);
    if (numbers !== had) put(userId, showId, "sets", numbers);
    if (crew.people.length > 1) resettle(userId, showId, at, hall, "asked");
  });
}
/** "I'll go myself", or not after all. */
export function goMyself(userId: number, showId: number, showVendorId: number, on: boolean, at: Clock = new Date()): void {
  assertActive(userId);
  const hall = hallOf(showId);
  tx(() => {
    const { crew, show, me } = inGroup(userId, showId, at), now = arrange(crew, show, at, hall);
    if (on === me.self.includes(showVendorId)) return;
    if (on && !now.need.get(showVendorId)?.has(userId) && !quietAt(now, me).has(showVendorId)) throw new ValidationError("There is nothing left for you to see at that table");
    put(userId, showId, "self", JSON.stringify(on ? [...me.self, showVendorId] : me.self.filter((v) => v !== showVendorId)));
    resettle(userId, showId, at, hall, "asked");
  });
}
/** Their own walk back, all of it, while they stay in the group. */
export function setHuntSolo(userId: number, showId: number, on: boolean, at: Clock = new Date()): void {
  assertActive(userId);
  const hall = hallOf(showId);
  tx(() => {
    const { me } = inGroup(userId, showId, at);
    if (me.solo === on) return;
    put(userId, showId, "solo", on ? 1 : 0);
    resettle(userId, showId, at, hall, "asked");
  });
}

// ---------------------------------------------------------------- what they find for each other

/** "It's here, looks good": for a card a friend looks for. The latest answer about a card counts. Null takes one's own back. */
export function answerHunt(userId: number, showId: number, showCardId: number, says: Says | null, at: Clock = new Date()): void {
  assertActive(userId);
  if (says !== null && !SAYS.includes(says)) throw new ValidationError("Choose one of the three answers");
  const hall = hallOf(showId);
  tx(() => {
    const { crew, show } = inGroup(userId, showId, at), db = getDb();
    if (showPhase(show, at) !== "live") throw new ValidationError("The show has not started yet");
    if (says === null) {
      db.prepare("DELETE FROM hunt_looks WHERE group_id = ? AND show_card_id = ? AND by_id = ?").run(crew.group.id, showCardId, userId);
      return;
    }
    const others = crew.people.filter((p) => p.id !== userId);
    const hits = sharedHits(others, show, hall);
    if (!others.some((p) => hits.get(p.id)!.has(showCardId))) throw new ValidationError("Your friends are not looking for that card any more");
    if (crew.looks.get(showCardId)?.says === says) return;
    // What was said about a number before is about another card, or about an answer that was taken back.
    if (!crew.looks.has(showCardId)) {
      for (const p of others.filter((o) => o.replies[showCardId])) put(p.id, showId, "replies", JSON.stringify({ ...p.replies, [showCardId]: undefined }));
    }
    db.prepare("INSERT INTO hunt_looks (group_id, show_card_id, by_id, says, at) VALUES (?, ?, ?, ?, ?) ON CONFLICT (group_id, show_card_id) DO UPDATE SET by_id = excluded.by_id, says = excluded.says, at = excluded.at")
      .run(crew.group.id, showCardId, userId, says, new Date(at).toISOString());
  });
}
/** What whoever wants the card says to that. A hold is asked for in their own name, like any other. */
export function replyHunt(userId: number, showId: number, showCardId: number, reply: HuntReply, at: Clock = new Date()): void {
  assertActive(userId);
  if (!["hold", "coming", "pass"].includes(reply)) throw new ValidationError("Choose what to do about the card");
  const hall = hallOf(showId);
  tx(() => {
    const { crew, show, me } = inGroup(userId, showId, at), look = crew.looks.get(showCardId);
    if (!look || look.by_id === userId || !sharedHits([me], show, hall).get(userId)!.has(showCardId)) throw new ValidationError("That card is not here any more");
    const had = me.replies[showCardId];
    if (had?.[0] === reply && had[1] === look.says) return;
    if (look.says === "gone" && reply === "hold") throw new ValidationError("Your friend says that this card is gone");
    if (reply === "hold") requestReservation(userId, showCardId, "", "", false, false, copiesWanted(userId, showCardId));
    put(userId, showId, "replies", JSON.stringify({ ...me.replies, [showCardId]: [reply, look.says] }));
    resettle(userId, showId, at, hall, "asked");
  });
}

// ---------------------------------------------------------------- where they meet

/** Places on the map to meet at. Without a map there is always the way in. A booth can be said besides, also one that is on no map. */
export function meetingPlaces(showId: number): LandmarkKind[] {
  const kinds = new Set((getShowMap(showId)?.landmarks ?? []).map((l) => l.kind));
  return kinds.size ? [...kinds].sort() : ["entrance"];
}
const AT: Record<LandmarkKind, string> = { entrance: "at the entrance", food: "at the food court", grading: "at the grading desk", restrooms: "at the restrooms", stage: "at the stage", help: "at the help desk" };
/** For so long "now" stands on the pages of the group. */
export const MEET_NOW_MIN = 30;
const BOOTH = /^[\p{L}\p{N}](?:[\p{L}\p{N} ./-]{0,10}[\p{L}\p{N}])?$/u;
/** As it stands on the map, or as it was typed. */
function boothSaid(showId: number, typed: unknown): string {
  const text = String(typed ?? "").replace(/\s+/g, " ").trim().replace(/^(?:booth|table)\s+(?=\S)/i, "");
  if (!text) throw new ValidationError("Write the number of the booth, or choose another place");
  if (!BOOTH.test(text) || !/\p{N}|^\p{L}{1,3}$/u.test(text)) throw new ValidationError("Write just the number of the booth, such as B12");
  return boothIndex(getShowMap(showId)?.booths.map((b) => b.label) ?? []).get(boothKey(text)) ?? text.toUpperCase();
}
/** `in`: so many minutes from now, 0 is now. Or `minute` after midnight, on the day of the show it is, or its first. */
export type MeetWhen = { minute: number } | { in: number };
/** Whoever sets it asks the others, and what they said to the one before is gone. Null: no meeting. */
export function setHuntMeeting(userId: number, showId: number, meeting: ({ where: string; booth?: string } & MeetWhen) | null, at: Clock = new Date()): void {
  assertActive(userId);
  const { crew: { group, people }, show } = inGroup(userId, showId, at), day = dayOf(show, at), today = day === showToday(show.timezone, at), clock = minuteAt(show, at);
  if (meeting && meeting.where !== "booth" && !(meeting.where in LANDMARK_LABEL && meetingPlaces(showId).includes(meeting.where as LandmarkKind))) throw new ValidationError("Choose a place that is on the map");
  const booth = meeting?.where === "booth" ? boothSaid(showId, meeting.booth) : "";
  if (meeting && "in" in meeting && !(today && Number.isInteger(meeting.in) && meeting.in >= 0 && meeting.in <= 60)) throw new ValidationError("Give a time, such as 1:00 PM");
  const minute = !meeting ? null : "in" in meeting ? clock + meeting.in : meeting.minute, right = meeting && "in" in meeting && meeting.in === 0 ? 1 : 0;
  if (meeting && "in" in meeting && minute! >= 1440) throw new ValidationError("That is after midnight. Choose another time");
  if (minute !== null && !(Number.isInteger(minute) && minute >= 0 && minute < 1440)) throw new ValidationError("Give a time, such as 1:00 PM");
  if (minute !== null && today && minute < clock) throw new ValidationError("That time has passed already");
  const next = { meet_where: meeting?.where ?? "", meet_booth: booth, meet_at: minute, meet_now: right, meet_day: meeting ? day : "" };
  if (minute === group.meet_at && next.meet_where === group.meet_where && booth === group.meet_booth && right === group.meet_now && (!meeting || group.meet_day === day)) return;
  const before = meetingOf(group, show, at), who = people.find((p) => p.id === userId)?.name ?? "A friend";
  tx(() => {
    const db = getDb();
    db.prepare("UPDATE hunt_groups SET meet_where = ?, meet_booth = ?, meet_at = ?, meet_now = ?, meet_day = ? WHERE id = ?").run(next.meet_where, booth, minute, right, next.meet_day, group.id);
    db.prepare("UPDATE hunt_people SET meet_says = '', meet_said = '' WHERE group_id = ? AND meet_says <> ''").run(group.id);
    if (meeting) db.prepare("UPDATE hunt_people SET meet_says = 'asks', meet_said = ? WHERE user_id = ? AND show_id = ?").run(new Date(at).toISOString(), userId, showId);
    const now = meetingOf({ ...group, ...next }, show, at), href = `/shows/${show.slug}/together`;
    for (const p of people) {
      // Never two that say different things.
      db.prepare("DELETE FROM notifications WHERE user_id = ? AND kind = 'meet' AND href = ?").run(p.id, href);
      if (p.id === userId || !(now ?? before)) continue;
      notify(p.id, { kind: "meet", href, text: now ? `${who}: ${now.text}${dayWords(show, day, at)}. ${show.name}` : `${who} called it off: ${before!.text}. ${show.name}` });
      ring(p.id, `meet:${show.id}`, "meet", show.id);
    }
  });
}
export type MeetSays = "way" | "later";
/** One tap of whoever was asked. No phone rings for it and no alert is written: the group reads it on the pages that are open. `key`: the meeting they had before their eyes. */
export function answerMeeting(userId: number, showId: number, key: string, says: MeetSays, at: Clock = new Date()): void {
  assertActive(userId);
  const { crew: { group }, show } = inGroup(userId, showId, at);
  if (says !== "way" && says !== "later") throw new ValidationError("Choose one of the two answers");
  if (!meetingOf(group, show, at)) throw new ValidationError("That meeting is over, or was called off");
  if (key !== keyOf(group)) throw new ValidationError("The place or the time has changed. Look at it again, then answer");
  // Twice the same is one answer, with its first time. Whoever asked has none to give.
  getDb().prepare("UPDATE hunt_people SET meet_says = ?, meet_said = ? WHERE user_id = ? AND show_id = ? AND meet_says NOT IN ('asks', ?)").run(says, new Date(at).toISOString(), userId, showId, says);
}
const dayWords = (show: Show, day: string, at: Clock) => (day === showToday(show.timezone, at) ? "" : `, ${formatDateRange(day, day)}`);
const keyOf = (g: GroupRow) => [g.meet_day, g.meet_at, g.meet_now, g.meet_where, g.meet_booth].join("|");
/** "Meet at the food court at 1:00 PM". Null once that time has passed, or half an hour after "now". */
function meetingOf(g: GroupRow, show: Show, at: Clock): { where: LandmarkKind | "booth"; booth: string; now: boolean; minute: number; text: string } | null {
  if (g.meet_at === null || g.meet_day !== dayOf(show, at) || (g.meet_day === showToday(show.timezone, at) && minuteAt(show, at) > g.meet_at + (g.meet_now ? MEET_NOW_MIN : 0))) return null;
  const place = g.meet_where === "booth" ? g.meet_booth && `at booth ${g.meet_booth}` : AT[g.meet_where as LandmarkKind], time = clockText(g.meet_at);
  return place ? { where: g.meet_where as LandmarkKind | "booth", booth: g.meet_booth, now: g.meet_now === 1, minute: g.meet_at, text: `Meet ${place} ${g.meet_now ? `now, said at ${time}` : `at ${time}`}` } : null;
}
interface MeetRow { user_id: number; name: string; meet_says: "" | "asks" | MeetSays; meet_said: string }
/** Who asked, and what the others said: whoever asked also reads who has not. Nobody is told on: that somebody has seen it is written nowhere. */
function answersOf(groupId: number, userId: number, show: Show): { by: string | null; asked: boolean; mine: { says: MeetSays; text: string } | null; answers: string[] } {
  const rows = getDb().prepare("SELECT user_id, name, meet_says, meet_said FROM hunt_people WHERE group_id = ? ORDER BY joined_at, user_id").all(groupId) as MeetRow[];
  const me = rows.find((r) => r.user_id === userId), asked = me?.meet_says === "asks";
  const words = (r: MeetRow) => `${r.user_id === userId ? "You" : r.name}: ${r.meet_says === "" ? "no answer yet" : `${r.meet_says === "way" ? "on my way" : "later"}, ${clockText(minuteAt(show, r.meet_said))}`}`;
  return {
    by: rows.find((r) => r.meet_says === "asks" && r.user_id !== userId)?.name ?? null, asked, mine: me && (me.meet_says === "way" || me.meet_says === "later") ? { says: me.meet_says, text: words(me) } : null,
    answers: rows.filter((r) => r.user_id !== userId && r.meet_says !== "asks" && (asked || r.meet_says !== "")).map(words),
  };
}
/** What the line on every page and the walk say behind the place. */
const moreOf = (a: ReturnType<typeof answersOf>) => (a.asked ? a.answers.map((x) => `${x}.`).join(" ") : a.mine ? "" : "Tap to answer.");
/** What every page of the show says to the group and nobody else, until that time has passed. `with`: false for somebody who is alone in it or in none. Reads two rows, and the group's while a meeting is set. */
export function huntMeeting(userId: number, show: Show, at: Clock = new Date()): { with: boolean; text: string; /** The time, on the day itself. */ time: string; /** The same with what the others said, or that they wait for an answer. */ line: string } {
  const id = showPhase(show, at) === "past" ? null : groupIdOf(userId, show.id);
  const group = id === null ? undefined : (getDb().prepare("SELECT * FROM hunt_groups WHERE id = ?").get(id) as GroupRow | undefined);
  const meeting = group && meetingOf(group, show, at), text = meeting ? `${meeting.text}${dayWords(show, group.meet_day, at)}` : "";
  return { with: group !== undefined, text, time: meeting && group.meet_day === showToday(show.timezone, at) ? clockText(meeting.minute) : "", line: meeting ? `${text}. ${moreOf(answersOf(group.id, userId, show))}`.trim() : "" };
}

// ---------------------------------------------------------------- the page

export interface HuntFound { entry: CaseEntry; title: string; by: string; says: Says; at: string }
export interface HuntTable { show_vendor_id: number; booth: string; vendor_name: string }
export interface HuntView {
  /** Only while the link works. */
  code: string | null;
  full: boolean;
  me: { name: string; solo: boolean; wants: { id: number; query: string; shared: boolean }[]; sets: HuntSet[] };
  /** `sets`: the numbers they miss and share, "4, 17, 23-30". */
  others: { name: string; next: HuntTable | null; wants: string[]; sets?: { name: string; count: number; numbers: string }[] }[];
  /** What friends found, and nobody has said anything to yet. */
  waiting: HuntFound[];
  /** Tables with something shared that are still to see, the same number on every phone: all of them, mine now, and mine without the group. `only`: further stops
   *  of my walk (a hold, a box, a want nobody else sees). Those are told to nobody else. `mine` and `only` together are my walk. */
  count: { all: number; mine: number; alone: number; only: number };
  /** Tables with something for me that one of the others looks at. */
  elsewhere: (HuntTable & { cards: string[] })[];
  /** Tables where a friend was and said nothing about these. No stop of mine unless I say so. */
  quiet: (HuntTable & { cards: string[] })[];
  /** Tables I said I go to myself. */
  self: HuntTable[];
  /** `key` goes with an answer. `by`: who asks, null when that was me or they have left. `answers`: what the others said, in words. */
  meeting: (NonNullable<ReturnType<typeof meetingOf>> & ReturnType<typeof answersOf> & { key: string }) | null;
  news: string | null;
}

/** Table -> their cards there that a friend stood in front of without a word, and nobody has answered since. */
function quietAt(a: Arranged, me: Person): Map<number, string[]> {
  const out = new Map<number, string[]>(), been = new Set(me.been);
  if (!me.solo) for (const { card: c } of a.hits.get(me.id)!.values()) {
    if (c.status === "reserved" || been.has(c.show_vendor_id) || a.looks.has(c.id) || me.self.includes(c.show_vendor_id) || a.must.get(c.show_vendor_id)?.has(me.id) || !wasQuiet(a.people, me, c.id)) continue;
    out.set(c.show_vendor_id, [...(out.get(c.show_vendor_id) ?? []), c.name]);
  }
  return out;
}
const listed = (names: readonly string[]) => (names.length < 3 ? names.join(" and ") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);
const WHY: Record<HuntWhy, string> = {
  left: "Somebody left the group.", joined: "Somebody joined.", away: "A vendor stepped away.", late: "The tables were split again, so that you are done together.", back: "One of you was there and could not look for you.", asked: "The tables were split again.",
};
/** "Somebody left the group. D12 and D14 are yours now." */
function newsText(a: Arranged, me: Person, at: Clock): string | null {
  const n = shownNews(a.news[me.id], me, at), others = a.people.filter((p) => p.id !== me.id);
  if (!n || me.solo) return null;
  const booths = (ids: readonly number[]) => listed(ids.flatMap((v) => (a.tables.has(v) ? a.tables.get(v)!.booth || a.tables.get(v)!.name : [])));
  // What has been seen to since is no news.
  const more = n.more.filter((v) => a.of.get(v) === me.id), less = n.less.filter((v) => a.of.has(v) && a.of.get(v) !== me.id);
  if (!more.length && !less.length) return null;
  return [
    WHY[n.why], more.length ? `${booths(more)} ${more.length > 1 ? "are" : "is"} yours now.` : "", less.length ? `${booths(less)} ${less.length > 1 ? "are" : "is"} off your walk: ${others.length === 1 ? others[0].name : "one of the others"} goes there.` : "",
  ].filter(Boolean).join(" ");
}
function waitingFor({ crew, show, me }: In, hall = () => hallOf(show.id)): HuntFound[] {
  const looks = [...crew.looks.values()].filter((l) => isWaiting(me, l));
  if (!looks.length) return [];
  const mine = sharedHits([me], show, hall()).get(me.id)!, name = new Map(crew.people.map((p) => [p.id, p.name]));
  const entries = new Map(getCaseEntries(looks.filter((l) => mine.has(l.show_card_id)).map((l) => l.show_card_id)).map((e) => [e.show_card_id, e]));
  return looks.sort((a, b) => (a.at < b.at ? -1 : 1)).flatMap((l): HuntFound[] => {
    const entry = entries.get(l.show_card_id);
    return entry ? [{ entry, title: cardTitle(entry), by: name.get(l.by_id)!, says: l.says, at: l.at }] : [];
  });
}

/** Everything one of them sees of the group. Null for whoever is in none at this show. */
export function getHunt(userId: number, showId: number, at: Clock = new Date()): HuntView | null {
  const known = find(userId, showId, at);
  if (!known) return null;
  // The stops of their own walk are what counts as theirs here. It goes first: it knows what came in since.
  const hall = hallOf(showId), ahead = tablesAhead(userId, known.show, at, hall), mine = find(userId, showId, at)!;
  const { crew, show, me } = mine, { group, people } = crew;
  const a = arrange(crew, show, at, hall), hits = a.hits.get(me.id)!;
  const tableOf = (v: number): HuntTable | null => { const t = a.tables.get(v); return t ? { show_vendor_id: v, booth: t.booth, vendor_name: t.name } : null; };
  const goes = ahead.map((s) => s.id), own = new Set([...a.tables.keys()].filter((v) => a.need.get(v)?.has(me.id)).concat(ahead.filter((s) => s.own).map((s) => s.id)));
  const shared = new Set([...a.need.keys(), ...a.open]), of = (ids: readonly number[]) => ids.filter((v) => shared.has(v)).length;
  const elsewhere = me.solo ? [] : [...own].filter((v) => !goes.includes(v));
  const ticked = new Set(me.wants), meeting = meetingOf(group, show, at);
  return {
    code: group.open && people.length < MAX_HUNT_PEOPLE ? group.code : null, full: people.length >= MAX_HUNT_PEOPLE,
    me: { name: me.name, solo: me.solo, wants: huntWants(userId, showId).map((w) => ({ ...w, shared: ticked.has(w.id) })), sets: huntSets(userId, me.sets) },
    others: people.filter((p) => p.id !== userId).map((p) => ({ name: p.name, next: p.next === null ? null : tableOf(p.next), wants: queries(p, show), ...(sharedSets(p).length && { sets: sharedSets(p).map((s) => ({ name: s.name, count: s.missing.length, numbers: shortList(s.missing) })) }) })),
    waiting: waitingFor(mine, () => hall),
    count: { all: shared.size, mine: of(goes), alone: of([...own]), only: goes.length - of(goes) },
    elsewhere: elsewhere.map((v) => ({ ...tableOf(v)!, cards: [...hits.values()].filter((h) => h.card.show_vendor_id === v && !crew.looks.has(h.card.id)).map((h) => h.card.name) })),
    quiet: [...quietAt(a, me)].flatMap(([v, cards]) => { const t = tableOf(v); return t ? [{ ...t, cards }] : []; }),
    self: me.self.flatMap((v) => (a.need.get(v)?.has(me.id) ? tableOf(v) ?? [] : [])),
    meeting: meeting && { ...meeting, ...answersOf(group.id, userId, show), key: keyOf(group) }, news: newsText(a, me, at),
  };
}
/** The words of the wants somebody shares, those that still count. */
function queries(p: Person, show: Show): string[] {
  const shared = new Set(p.wants);
  return shared.size ? huntWants(p.id, show.id).filter((w) => shared.has(w.id)).map((w) => w.query) : [];
}

export interface HuntOnWalk { others: string[]; waiting: HuntFound[]; meeting: string | null; /** What the others said about it, and what stands behind it on the page. */ answers: string[]; more: string; news: string | null; solo: boolean; /** Tables where a friend said nothing about their cards. */ quiet: string[]; /** Is there a table left for anybody? */ left: boolean }
/** For the top of the walk. One row for somebody without a group. */
export function huntOnWalk(userId: number, showId: number, at: Clock = new Date()): HuntOnWalk | null {
  const mine = find(userId, showId, at);
  if (!mine) return null;
  const { crew, show, me } = mine, hall = hallOf(showId), a = arrange(crew, show, at, hall), meeting = meetingOf(crew.group, show, at)?.text ?? null, said = meeting ? answersOf(crew.group.id, userId, show) : null;
  return { others: crew.people.filter((p) => p.id !== userId).map((p) => p.name), waiting: waitingFor(mine, () => hall), meeting, answers: said?.answers ?? [], more: said ? moreOf(said) : "", news: newsText(a, me, at), solo: me.solo, quiet: [...quietAt(a, me).keys()].map((v) => a.tables.get(v)!.booth || a.tables.get(v)!.name), left: a.need.size + a.open.size > 0 };
}
/** For the ways into a show: who they came with, and how many answers wait for theirs. */
export function huntNote(userId: number, showId: number, at: Clock = new Date()): { others: string[]; waiting: number } | null {
  const mine = find(userId, showId, at);
  return mine && { others: mine.crew.people.filter((p) => p.id !== userId).map((p) => p.name), waiting: waitingFor(mine).length };
}
