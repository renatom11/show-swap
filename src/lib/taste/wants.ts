// Want list entries somebody might like to have, worded the way they would type them.
import { norm, setKey } from "@/lib/pricing/cardtext";
import type { WantForm } from "@/lib/types";
import type { Learner } from "./learn";
import { traitsOf, type TasteCard } from "./traits";
import { brief, type Liking } from "./words";

export interface WantIdea { query: string; form: WantForm; /** Cards at this show it finds. */ matches: number; because: string }

/** People type "charizard base set", not "Charizard ex". */
const typed = (s: string) => s.replace(/[’']/g, "'").replace(/[^\p{L}\p{N}' -]+/gu, " ").replace(/\s+/g, " ").trim().toLowerCase();

/**
 * At most `max`, each from a card that got a yes, the surest first and no two for the same name. `count` says how many cards at the show
 * a want would find, 0 when it is too vague to be one or on the list already. The name and set is tried first; when the name is what they
 * are into, the name alone.
 */
export function wantIdeas(learner: Learner, likings: readonly Liking[], count: (query: string, form: WantForm) => number, max = 3): WantIdea[] {
  const yes = learner.answers.filter((a) => a.liked).map((a, i) => ({ card: a.card, i, p: learner.score(a.card) })).sort((a, b) => b.p - a.p || a.i - b.i);
  const out: WantIdea[] = [];
  const names = new Set<string>();
  const add = (query: string, form: WantForm, because: string, name: string): boolean => {
    if (out.length >= max || !query || query.length > 80 || names.has(name)) return false;
    const matches = count(query, form);
    if (matches < 1) return false;
    names.add(name);
    out.push({ query, form, matches, because });
    return true;
  };
  const formOf = (l: Liking | undefined): WantForm => {
    const key = l?.interest.traits.find((t) => t.facet === "form")?.key;
    return key === "form:graded" ? "graded" : key === "form:raw" ? "raw" : "any";
  };
  const covering = (c: TasteCard) => likings.find((l) => learner.covered(l.interest, c));
  // What they are into, when it is something that can be searched for: a name or a set.
  for (const l of likings) {
    for (const t of l.interest.traits) {
      if (t.facet === "who" || t.facet === "set") add(typed(t.label), formOf(l), `You said yes to ${l.yes} of ${l.shown} ${l.words.things}.`, t.key);
    }
  }
  // Then cards they went for, one from each liking in turn so that a soft spot is not left out.
  const groups = new Map<string, typeof yes>();
  for (const y of yes) {
    const k = covering(y.card)?.interest.key ?? "";
    groups.set(k, [...(groups.get(k) ?? []), y]);
  }
  const queue = [...groups.entries()].sort(([a], [b]) => Number(!a) - Number(!b)).map(([, g]) => g);
  for (let turn = 0; out.length < max && queue.some((g) => g[turn]); turn++) {
    for (const g of queue) {
      const c = g[turn]?.card;
      const who = c && traitsOf(c).who[0];
      if (!c || !who) continue;
      const set = setKey(c.set_name);
      const because = `You said yes to the ${brief(c)}.`;
      const form = formOf(covering(c));
      // "base set" is more than its key: keep the words that are on the card.
      const words = typed(c.set_name.replace(/^\s*[A-Za-z0-9.-]{1,7}:\s*/, ""));
      const same = norm(c.name) === who.key ? typed(who.label) : typed(c.name);
      if (!(set && add(`${typed(who.label)} ${words}`, form, because, who.key))) {
        if (!add(`${same} ${words}`.trim(), form, because, who.key)) add(same, form, because, who.key);
      }
    }
  }
  return out;
}
