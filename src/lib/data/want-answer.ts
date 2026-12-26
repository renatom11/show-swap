// What to say about a want that matches nothing. "Not here at all" and "here, but in another grade" are two answers, and a slip of the thumb is a third:
// somebody who reads "no match" for "Charzard ex 199/165" goes home without the Charizard that lay in B07. Only words on the want list: such a card
// is no match, it sends no alert and is on no walk. Nothing is asked of the database but the cards that come out.
import type { Clock } from "@/lib/format";
import { codeIn } from "@/lib/search/deck";
import { partsOfLine, saysRookie } from "@/lib/search/line";
import { spansOf } from "@/lib/search/meaning";
import type { Want } from "@/lib/types";
import type { GlobalCaseEntry } from "./case";
import { meantAnywhere } from "./meant";
import { shownWith } from "./shown";
import { normalizeText, tokenize } from "./util";
import { caseMatcher } from "./want-match";
import { isVagueWant, openCards, placed } from "./wants";

export interface WantAnswer {
  /** What was probably meant by a slip of the thumb. */
  slip: string;
  /** Cards for the slip put right, or in another grade or condition than the want says. */
  cards: GlobalCaseEntry[]; count: number;
  /** What those cards are not: "PSA 10", "LP", "graded 9 or better". "" for a slip that is right in everything else. */
  not: string;
  /** None of those cards was brought to the show. */
  home: boolean;
  /** Words that are on no card at any show. */
  unknown: string[];
}
/** Wants that are read again for a slip: each takes a few milliseconds. */
const MOST_CHECKED = 10;
/** Cards listed for one want. */
const MOST_CARDS = 4;

/** The card a want is about, in any grade, and what was left out for that. */
function anyOf<W extends Want>(want: W, query = want.query): { want: W; not: string } | null {
  // In their own words: a slip comes back in small letters.
  const { card } = partsOfLine(query), { copy } = partsOfLine(want.query), form = want.min_grade ? `graded ${want.min_grade}${want.min_grade < 10 ? " or better" : ""}` : want.form === "any" ? "" : want.form;
  const not = [copy, form].filter(Boolean).join(", ");
  return not && !isVagueWant(card) ? { want: { ...want, query: card, form: "any", min_grade: null }, not } : null;
}

/** A pasted list before it is saved: by its place in the list, what a line that finds nothing was probably meant to say. */
export function listSlips(queries: readonly string[], at?: Clock): Record<number, string> {
  const wants = queries.flatMap((query, i) => (query.trim() && !isVagueWant(query) ? [{ id: i + 1, user_id: 0, query, form: "any", min_grade: null, show_id: null, paused: 0, note: "", copies: 1, game: "", created_at: "", updated_at: "" } as Want] : []));
  if (!wants.length) return {};
  const find = caseMatcher(openCards(wants, at)), answers = wantAnswers(wants.filter((w) => !find(w).length), at);
  return Object.fromEntries([...answers].flatMap(([id, a]) => (a.slip ? [[id - 1, a.slip]] : [])));
}

/** For wants of one person that match nothing. */
export function wantAnswers(wants: readonly Want[], at?: Clock): Map<number, WantAnswer> {
  const out = new Map<number, WantAnswer>(wants.map((w) => [w.id, { slip: "", cards: [], count: 0, not: "", home: false, unknown: [] }]));
  if (!wants.length) return out;
  const fill = (tries: readonly { id: number; want: Want; not: string }[]) => {
    const find = tries.length ? caseMatcher(openCards(tries.map((t) => t.want), at)) : null;
    for (const { id, want, not } of tries) {
      const a = out.get(id)!, hits = a.count ? [] : find!(want).filter((c) => want.show_id === null || c.show_id === want.show_id);
      // What is on a table comes first, and alone where there is some.
      const there = hits.filter((c) => c.location !== "off_site"), cards = there.length ? there : hits;
      if (hits.length) Object.assign(a, { cards: placed(cards.slice(0, MOST_CARDS)), count: cards.length, not, home: !there.length });
    }
  };
  fill(wants.flatMap((w) => { const x = anyOf(w); return x ? [{ id: w.id, ...x }] : []; }));

  const none = wants.filter((w) => !out.get(w.id)!.count);
  for (const w of none) {
    // The code of a set is on few cards, and is not spelled wrong.
    const code = codeIn(w.query)?.code.toLowerCase();
    out.get(w.id)!.unknown = spansOf(tokenize(w.query)).flatMap((s) => (s.typed[0] === code || s.ways.length || s.typed.length > 1 || !/^\p{L}{3,}$/u.test(s.typed[0]) || saysRookie(s.typed[0]) || shownWith(s.typed).length ? [] : (w.query.split(/\s+/).find((x) => tokenize(x)[0] === s.typed[0]) ?? s.typed[0])));
  }
  const slips = [...none].sort((a, b) => Number(out.get(b.id)!.unknown.length > 0) - Number(out.get(a.id)!.unknown.length > 0)).slice(0, MOST_CHECKED).flatMap((w) => {
    const m = meantAnywhere(w.query, at), slip = m && !m.odd ? m.q : "";
    // "Counter spell" for "Counterspell" is no other word.
    if (!slip || normalizeText(slip).replaceAll(" ", "") === normalizeText(w.query).replaceAll(" ", "")) return [];
    out.get(w.id)!.slip = slip;
    const other = anyOf(w, slip);
    return [{ id: w.id, want: { ...w, query: slip }, not: "" }, ...(other ? [{ id: w.id, ...other }] : [])];
  });
  fill(slips);
  return out;
}
