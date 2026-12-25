// A long want list, one line for each want: what is at one show, what is there in another condition only, and what is not. For the page of
// somebody with twelve wants and more, where a panel for each would be ten screens. Read in two queries, however long the list is.
import { showPhase, type Clock } from "@/lib/format";
import { cardGradeLine } from "@/components/format";
import { readLine } from "@/lib/tables/line";
import type { Show, Want } from "@/lib/types";
import { getCaseEntries } from "./market";
import { getShow } from "./shows";
import { caseMatcher } from "./want-match";
import { isVagueWant, openCards } from "./wants";

export interface WantPlace { href: string; booth: string; vendor: string; /** "PSA 9", "LP": said where it is not the one they want. */ label: string }
export interface WantLine { want: Want; /** Tables at this show that have it, or cards in another condition, and the first few of them. */ count: number; places: WantPlace[]; /** The first other show that has one. */ elsewhere: Show | null }
export interface WantLines { /** The show it is about. Null: no show has any of it. */ show: Show | null; live: boolean; here: WantLine[]; other: WantLine[]; none: WantLine[] }
/** Cards of one want that are looked up for its booths. */
const PLACES = 4;

/** The same card in whatever shape it is. Null when the want says nothing about that. */
function anyShape(w: Want): Want | null {
  const l = readLine(w.query), query = [l.name, l.card_number, l.year].filter(Boolean).join(" ");
  return (l.grade || l.grader || l.condition || w.form !== "any" || w.min_grade) && !isVagueWant(query) ? { ...w, query, form: "any", min_grade: null } : null;
}

/** `slug`: the show somebody chose. Otherwise the one that is on, or else the first that has one of these cards. */
export function wantLines(wants: readonly Want[], at?: Clock, slug = ""): WantLines {
  const loose = wants.map(anyShape), cards = openCards([...wants, ...loose.filter((w) => w !== null)], at), find = caseMatcher(cards);
  const hits = wants.map((w) => find(w).filter((c) => w.show_id === null || c.show_id === w.show_id));
  const other = loose.map((w, i) => (w && !hits[i].length ? find(w).filter((c) => w.show_id === null || c.show_id === w.show_id) : []));
  // Soonest first, as openCards gives them.
  const ids = [...new Set(cards.map((c) => c.show_id))], met = new Set([...hits, ...other].flat().map((c) => c.show_id));
  const shows = new Map(ids.filter((id) => met.has(id)).map((id) => [id, getShow(id)!]));
  const all = [...shows.values()], show = all.find((s) => s.slug === slug) ?? all.find((s) => showPhase(s, at) === "live") ?? all[0] ?? null;
  const at1 = (list: typeof cards) => list.filter((c) => c.show_id === show?.id);
  // One table is one line of it, however many copies lie there.
  const tables = (list: typeof cards) => [...new Map(list.toReversed().map((c) => [c.owner_id, c])).values()].reverse();
  const near = other.map((o, i) => (at1(hits[i]).length ? [] : at1(o)));
  const entries = new Map(getCaseEntries([...new Set([...hits.map((h) => tables(at1(h))), ...near].flatMap((l) => l.slice(0, PLACES).map((c) => c.show_card_id)))]).map((e) => [e.show_card_id, e]));
  const line = (want: Want, list: typeof cards, i: number): WantLine => ({
    want, count: list.length, elsewhere: shows.get(hits[i].find((c) => c.show_id !== show?.id)?.show_id ?? 0) ?? null,
    places: list.slice(0, PLACES).flatMap((c) => { const e = entries.get(c.show_card_id); return e && show ? [{ href: `/shows/${show.slug}/cards/${e.show_card_id}`, booth: e.booth, vendor: e.vendor_name, label: cardGradeLine(e) }] : []; }),
  });
  const out: WantLines = { show, live: show !== null && showPhase(show, at) === "live", here: [], other: [], none: [] };
  wants.forEach((w, i) => {
    const here = at1(hits[i]);
    if (here.length) out.here.push(line(w, tables(here), i));
    else if (near[i].length) out.other.push(line(w, near[i], i));
    else out.none.push(line(w, [], i));
  });
  return out;
}
