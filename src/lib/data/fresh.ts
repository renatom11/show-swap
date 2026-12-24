// "New on the tables": what came into the cases of a show while its doors were open, and which of it came after one person had been at
// that table. What counts as new is in src/lib/fresh/rule.ts and nowhere else; the doors are added here.
//
// Two things stay unsaid. Where a card came from: nothing here reads a deal, a handover or a passport for anybody but the person who asks.
// And who has been where: a visit is only ever worked out for the visitor's own page. No function here takes a vendor.
import { getDb } from "@/lib/db";
import { showPhase, showToday, type Clock } from "@/lib/format";
import { clockText } from "@/lib/route";
import type { Show } from "@/lib/types";
import { lastVisits } from "./day";
import { doorsNow, opensOn, type Doors } from "./hours";
import { cameLaterIn, openCases, type Listed, type OpenCase } from "./sheets";
import { closedTo } from "./standing";
import { minuteAt } from "./walk";

const MINUTE = 60_000;
/** When nobody has said when the doors open. */
const DOORS = 9 * 60;

export interface Fresh { card: Listed; at: number; /** After the doors opened today, and not on another day of the show. */ today: boolean }
/** New cards at a table they had been at already. */
export interface Since {
  show_vendor_id: number; vendor_name: string; booth: string;
  /** "at 10:40 AM", "yesterday" or "on Saturday". */
  when: string;
  /** Show cards, newest first. */
  cards: number[];
}
export interface CameIn { fresh: Fresh[]; since: Map<number, Since> }

const ms = (at: Clock) => (at instanceof Date ? at.getTime() : Date.parse(at));

/** Can be had, at the table, now. One that sold a minute after it came out is no news, and neither is what is not for sale. */
const toBeHad = (c: Listed) => c.status === "available" && c.location !== "off_site" && c.intent !== "pc";

/**
 * Everything new at a show, newest first, and what of it is news to `userId` (null: not signed in). From the kept lists of the cases:
 * a show where nothing came in costs nothing, and otherwise it is a few rows about the person. Do not call it in a transaction.
 */
export function cameIn(show: Show, userId: number | null, at: Clock = new Date(), doors: Doors | null = doorsNow(show, at)): CameIn {
  const none: CameIn = { fresh: [], since: new Map() };
  if (showPhase(show, at) !== "live") return none;
  const now = ms(at), today = showToday(show.timezone, at), cases = openCases(show.id);
  const opens = new Map<string, number | null>([[today, doors?.opens ?? DOORS]]);
  /** After the doors opened on the day it was put in, and its load too. */
  const during = (iso: string): string | null => {
    const day = showToday(show.timezone, iso);
    if (day < show.starts_on || day > show.ends_on) return null;
    if (!opens.has(day)) opens.set(day, opensOn(show, day) ?? DOORS);
    return minuteAt(show, iso) >= opens.get(day)! ? day : null;
  };
  const demo = doors?.demo ? demoNews(doors, now) : null;
  let fresh: Fresh[] = [];
  for (const c of cases) {
    const late = cameLaterIn(c.id), told = demo?.cards;
    if (!late.length && !told?.size) continue;
    const byId = new Map(late.map(([id, put, from]) => [id, { put, from }]));
    for (const card of c.cards) {
      const said = told?.get(card.id), l = byId.get(card.id);
      if (said === undefined && !l || c.user_id === userId || !toBeHad(card)) continue;
      // Further on in this hour.
      if (said !== undefined && said > now) continue;
      if (said !== undefined) { fresh.push({ card, at: said, today: true }); continue; }
      const day = l!.put <= now && during(new Date(l!.from).toISOString()) ? during(new Date(l!.put).toISOString()) : null;
      if (day) fresh.push({ card, at: l!.put, today: day === today });
    }
  }
  if (!fresh.length) return none;
  // 0 is nobody: then it is only the accounts that are paused or gone.
  const closed = closedTo(userId ?? 0);
  fresh = fresh.filter((f) => !closed.has(f.card.owner_id)).sort((a, b) => b.at - a.at || b.card.id - a.card.id);
  return { fresh, since: userId === null || !fresh.length ? new Map() : sinceVisits(show, userId, fresh, cases, today, demo) };
}

function sinceVisits(show: Show, userId: number, fresh: readonly Fresh[], cases: readonly OpenCase[], today: string, demo: DemoNews | null): Map<number, Since> {
  const was = lastVisits(userId, show);
  const out = new Map<number, Since>();
  for (const c of cases) {
    const real = was.get(c.user_id), told = demo && demo.been.get(`${userId} ${c.id}`);
    // What somebody did there since the demo was made goes before what the demo tells of them.
    const been = told && !(real !== undefined && real > demo.made) ? told : real;
    if (been === undefined || been === null) continue;
    const cards = fresh.filter((f) => f.card.show_vendor_id === c.id && f.at > been).map((f) => f.card.id);
    if (!cards.length) continue;
    const iso = new Date(been).toISOString(), day = showToday(show.timezone, iso);
    const when = day === today ? `at ${clockText(minuteAt(show, iso))}`
      : Date.parse(today) - Date.parse(day) <= 86_400_000 ? "yesterday" : `on ${new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" })}`;
    out.set(c.id, { show_vendor_id: c.id, vendor_name: c.name, booth: c.booth, when, cards });
  }
  return out;
}

// ---- The demo ----

/** db_state.demo_new: shares of the time since the demo's doors opened, for cards, and for tables somebody was at. From 1 to 2: in the hour that is running. */
export interface DemoSays { made: number; cards: [showCardId: number, share: number][]; been: [userId: number, showVendorId: number, share: number][] }
interface DemoNews { made: number; cards: Map<number, number>; been: Map<string, number> }
export const DEMO_NEW = "demo_new";
/** People open the demo at any hour, so its news is told by the clock, like its doors (./hours). It stands still for an hour at a time. */
function demoNews(doors: Doors, now: number): DemoNews | null {
  const row = getDb().prepare("SELECT value FROM db_state WHERE key = ?").get(DEMO_NEW) as { value: string } | undefined;
  if (!row) return null;
  const says = JSON.parse(row.value) as DemoSays, hour = Math.floor(doors.now / 60) * 60;
  const from = Math.max(doors.opens ?? 0, hour - 60), to = hour || Math.max(1, doors.now);
  const time = (share: number) => Math.round((Math.floor(now / MINUTE) - doors.now + from + (to - from) * share) * MINUTE);
  return { made: says.made, cards: new Map(says.cards.map(([id, share]) => [id, time(share)])), been: new Map(says.been.map(([user, table, share]) => [`${user} ${table}`, time(share)])) };
}
