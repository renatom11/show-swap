// "I found a box" (src/lib/found): what a phone needs to work out which tables to walk to. It is the same for everybody who asks, but for
// their own table and people they have blocked, and says nothing that is not public: what tables say they buy, and how many cards of
// which kind they show.
//
// WHAT IS KEPT OF THE PERSON: nothing. What they answer stays on the phone. There is no list, no count and no note that somebody asked, and
// a vendor cannot find out that a box is on its way.
import type { FoundHall, FoundTable } from "@/lib/found/box";
import { narrowIn } from "@/lib/found/narrow";
import { formatDateRange, showPhase, type Clock } from "@/lib/format";
import { shortTime } from "@/lib/hours";
import type { Buying } from "@/lib/sell/kinds";
import { limitsOf } from "@/lib/sell/limits";
import type { Show } from "@/lib/types";
import { breaksAt } from "./away";
import { crowdOn } from "./crowd";
import { doorsNow, opensOn } from "./hours";
import { getShowMap } from "./maps";
import { dealersAt, timingAt } from "./selling";
import { quietFor } from "./strangers";

/** "Raw only" can also stand in their sentence. */
function formOf({ form, line }: Buying): Buying["form"] {
  const said = limitsOf(line);
  return form !== "any" || said.raw === said.slab ? form : said.slab ? "raw" : "slab";
}
/** Null once nobody can walk to a table any more: after the show, and when the doors have closed on its last day. `userId`: 0 without an account. */
export function foundHall(userId: number, show: Show, at: Clock = new Date()): FoundHall | null {
  const phase = showPhase(show, at), doors = doorsNow(show, at), closed = doors?.state === "closed";
  if (phase === "past" || (closed && doors!.day >= show.ends_on)) return null;
  const opens = phase === "upcoming" ? opensOn(show, show.starts_on) : doors?.opens ?? null, open = phase === "live" && doors?.state === "open";
  const wait = phase === "upcoming" ? `The show opens on ${formatDateRange(show.starts_on, show.starts_on)}${opens === null ? "" : ` at ${shortTime(opens)}`}. Go then. More tables may join until that day.`
    : closed ? "The doors are closed for today. These are the tables to go to tomorrow." : open ? "" : `The doors open at ${shortTime(opens!)}. These are the tables to go to then.`;
  const map = getShowMap(show.id), away = open ? breaksAt(show, at) : null;
  const timing = timingAt(map, (open && map && crowdOn(show, map, at)?.areas) || [], closed ? null : doors);
  const quiet = quietFor(userId, show.id);
  const tables = dealersAt(userId, show, [], at).flatMap((d): FoundTable[] => {
    if (!d.says && !d.total) return [];
    const when = timing(d), gone = away?.get(d.id), narrow = d.says ? narrowIn(d.says) : [];
    return [{
      id: d.id, name: d.name, booth: d.booth, ...(!quiet.has(d.userId) && { to: d.userId }), says: d.says && { ...d.says, form: formOf(d.says), line: "" }, ...(narrow.length > 0 && { narrow }), ...(d.says?.line && (narrow.length || d.says.kinds.includes("pokemon:jp")) && { line: d.says.line }), full: d.full, total: d.total, slabs: d.slabs, kinds: [...d.kinds], eras: [...d.eras].filter(([k]) => /\/(old|80s)$/.test(k)),
      timing: when.text, late: when.late, away: gone ? { about: gone.about, until: gone.until, minute: gone.minute } : null,
    }];
  });
  return { id: show.id, slug: show.slug, show: show.name, wait, now: open ? doors!.now : null, map, joined: tables.length, hall: show.table_count || map?.booths.length || 0, tables };
}
