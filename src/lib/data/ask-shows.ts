// What a search means at one show, and at all of them (src/lib/search/ask.ts reads the words, both times the same way). A search that finds a
// card costs what it did before: everything else here is asked of the lists that are kept of the cases, and only when it found nothing.
import { getDb } from "@/lib/db";
import { normalizeText } from "@/lib/db/text";
import type { Clock } from "@/lib/format";
import { boxWords, searchFor, understand, type Asking, type Understood } from "@/lib/search/ask";
import { gradesIn } from "@/lib/search/grades";
import { readPlace, type Place, type PlaceVendor } from "@/lib/search/place";
import { MOST_ONLY, isOnly, surnameIn, type SurnameCard } from "@/lib/search/surname";
import type { Show } from "@/lib/types";
import { countShowSearch, getCaseEntries, listShowCategories, listedFor, searchEachShow, type GlobalCaseEntry } from "./case";
import { boxesFor, digBoxesAt } from "./dig";
import { getShowMap } from "./maps";
import { listedSomewhere, meantAnywhere, meantAtShow, nearAnywhere, nearAtShow, namesAnywhere, namesAtShow } from "./meant";
import { narrowSearch, typeAtShow } from "./narrow";
import { isThere, listedCases, openCases } from "./sheets";
import { listShowsOnly } from "./shows";

export interface AskedVendor extends PlaceVendor { show: Show }
/** What the words are held against at a show. */
export const askingAt = (showId: number): Asking => ({
  place: (q) => readPlace(q, getShowMap(showId), listedCases(showId)),
  finds: (q) => countShowSearch(showId, { q }) > 0,
  meant: (q) => meantAtShow(showId, q),
  near: (q) => nearAtShow(showId, q),
  has: (type) => typeAtShow(showId, type),
  get kinds() { return listShowCategories(showId).map((c) => c.category); },
  get vendors() { return listedCases(showId); },
  get names() { return namesAtShow(showId); },
});

/** "Listed only as Clemente", for somebody who searched "roberto clemente". `found`: cards of that search. Null: there is none, or no surname in it. */
export function surnameOnly(showId: number, q: string, found: readonly { name: string; category: string; set_name?: string }[], absent?: ReadonlySet<number>): { surname: string; cards: SurnameCard[] } | null {
  const said = surnameIn(q, found);
  if (!said) return null;
  const cards = listedFor(showId, { q: said.rest, absent }).filter((l) => isThere(l) && isOnly(l, said.surname));
  if (!cards.length) return null;
  // Those that are drawn: what shape a raw card is in is not kept with the cases.
  const shape = new Map((getDb().prepare("SELECT c.id AS id, c.condition AS condition FROM json_each(?) j CROSS JOIN cards c ON c.id = j.value").all(JSON.stringify(cards.filter((l) => !l.grader).slice(0, MOST_ONLY).map((l) => l.card_id))) as { id: number; condition: string }[]).map((c) => [c.id, c.condition]));
  const by = new Map(openCases(showId).map((c) => [c.id, c]));
  return { surname: said.surname, cards: cards.map((l) => ({ ...l, condition: shape.get(l.card_id) ?? "", show_card_id: l.id, vendor_name: by.get(l.show_vendor_id)?.name ?? "", booth: by.get(l.show_vendor_id)?.booth ?? "" })) };
}

/** "Bree" finds Breece Hall, and Bree Pulls has a table: the names that begin with these very words. */
function tablesCalled(vendors: readonly AskedVendor[], q: string): Place<AskedVendor> | null {
  const typed = normalizeText(q), called = typed.length < 3 ? [] : vendors.filter((v) => `${normalizeText(v.name).replace(/^the /, "")} `.startsWith(`${typed} `));
  return called.length ? { booth: "", mark: null, exit: false, kids: false, help: false, vendors: called.slice(0, MOST_VENDORS), whole: false } : null;
}

const MOST_VENDORS = 6;
export interface EveryShow {
  /** Soonest first, as searchEachShow has them. */
  found: { matches: number; entries: GlobalCaseEntry[] }[];
  /** Boxes with what was looked for on a divider. */
  boxes: { show: Show; found: ReturnType<typeof boxesFor> }[];
  /** Cards with only the surname. */
  only: { show: Show; surname: string; cards: number }[];
  asked: Understood<AskedVendor>;
  /** Whoever has said what is in their boxes, when the words were about those ("monster box"). */
  digs: { show: Show; tables: PlaceVendor[] }[];
  /** A table was named that has none of it: these are at others. */
  elsewhere: boolean;
}
/** The search over every show that has not ended. `literal`: only what was typed. */
export function askEveryShow(q: string, each: number, today?: Clock, literal = false): EveryShow {
  let found = searchEachShow(q, each, today);
  const shows = listShowsOnly({ upcoming: true, today }), ids = shows.map((s) => s.id);
  const plain: EveryShow["asked"] = { spot: null, wishes: null, words: q, meant: null, lost: false };
  const vendorsAt = (show: Show) => listedCases(show.id).map((c): AskedVendor => ({ id: c.id, name: c.name, booth: c.booth, blurb: c.blurb, partial: c.partial, show }));
  // The soonest show first, and a whole name before the beginning of one.
  const placeAt = (text: string): Place<AskedVendor> | null => {
    const at = shows.flatMap((show) => readPlace(text, null, vendorsAt(show)) ?? []), whole = at.some((p) => p.whole);
    return at.length ? { ...at.find((p) => p.whole === whole)!, vendors: at.filter((p) => p.whole === whole).flatMap((p) => p.vendors).slice(0, MOST_VENDORS) } : null;
  };
  const asked = literal || (found.length && !q.includes("$") && !gradesIn(q)) ? { ...plain, spot: literal || !q ? null : readPlace(q, null, [])?.boxes ? placeAt(q) : tablesCalled(shows.flatMap(vendorsAt), q), near: literal ? undefined : nearAnywhere(q, today) || undefined } : understand<AskedVendor>(q, found.length > 0, {
    place: placeAt,
    finds: (text) => listedSomewhere(ids, text),
    meant: (text) => meantAnywhere(text, today),
    near: (text) => nearAnywhere(text, today),
    has: (type) => ids.some((id) => typeAtShow(id, type)),
    get vendors() { return shows.flatMap(vendorsAt); },
    get names() { return namesAnywhere(today); },
    kinds: [...new Set(ids.flatMap((id) => listShowCategories(id).map((c) => c.category)))],
  });
  const words = searchFor(asked);
  let elsewhere = false;
  if (asked.wishes || asked.tables) {
    const look = (at: Show[], table?: (show: Show) => number | undefined) => at.flatMap((show) => {
      const { filters } = narrowSearch(show.id, { q: words, table: table?.(show) }, asked.wishes ?? {}), { held } = filters;
      const cards = listedFor(show.id, filters).filter(isThere), all = held ? [...cards.filter((l) => !held.has(l.id)), ...cards.filter((l) => held.has(l.id))] : cards;
      if (!all.length) return [];
      const { starts_on, ends_on, city, region, venue, timezone } = show;
      return [{ matches: all.length, entries: getCaseEntries(all.slice(0, each).map((l) => l.id)).map((e) => ({ ...e, starts_on, ends_on, city, region, venue, timezone, show_slug: show.slug, show_name: show.name })) }];
    });
    const tableAt = (show: Show) => asked.tables?.find((t) => t.show.id === show.id)?.id;
    found = asked.tables ? look(shows.filter(tableAt), tableAt) : look(shows);
    // They have none of it, and others do.
    if (asked.tables && !found.length) { found = look(shows); elsewhere = true; }
  } else if (words && words !== q) found = searchEachShow(words, each, today);
  const boxes = asked.spot && !found.length ? [] : shows.flatMap((show) => { const b = boxesFor(show.id, boxWords(asked)); return b.length ? [{ show, found: b }] : []; });
  const names = found.flatMap((f) => f.entries), only = asked.wishes || asked.spot || asked.any || asked.tables || !words ? [] : shows.flatMap((show) => { const o = surnameOnly(show.id, words, names); return o ? [{ show, surname: o.surname, cards: o.cards.length }] : []; });
  const digs = asked.spot?.boxes ? shows.flatMap((show) => { const tables = tablesWithBoxes(show.id); return tables.length ? [{ show, tables }] : []; }) : [];
  return { found, boxes, digs, only, asked, elsewhere };
}

/** Tables that have said what is in a box, for "dollar box". */
export const tablesWithBoxes = (showId: number): PlaceVendor[] => digBoxesAt(showId).map((t) => ({ id: t.show_vendor_id, name: t.vendor, booth: t.booth }));
/** Whether any card at a show says that it is in this language. */
export const languageAt = (showId: number, word: string): boolean => countShowSearch(showId, { q: word }) > 0;
