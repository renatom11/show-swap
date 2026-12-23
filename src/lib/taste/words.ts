// A taste in plain words. Everything said here is counted from the answers: nothing is claimed that fewer than two yeses support,
// and what one card alone suggests is said about that card.
import { Learner, type Answer, type Interest } from "./learn";
import { traitsOf, type Facet, type TasteCard, type Trait } from "./traits";

/** "a [person] person", "a soft spot for [love]", "3 of the 4 [things]". */
interface Words { person: string; love: string; things: string }

const LOOKS: Record<string, Words> = {
  "alt-art": { person: "alt-art", love: "alt arts", things: "alternate arts and illustration rares" },
  holo: { person: "holo", love: "holos", things: "holos" },
  "1st Edition": { person: "1st Edition", love: "1st Editions", things: "1st Edition cards" },
  "rookie card": { person: "rookie card", love: "rookie cards", things: "rookie cards" },
  autograph: { person: "autograph", love: "autographs", things: "autographs and patches" },
  refractor: { person: "refractor and silver", love: "refractors and silvers", things: "refractors and silvers" },
};
const BAND: Record<string, Words & { with: string; after: string }> = {
  low: { person: "bargain-box", love: "cards under $50", things: "cards that go for under $50", with: "budget", after: "that go for under $50" },
  mid: { person: "mid-range", love: "cards from $50 to $500", things: "cards that go for $50 to $500", with: "mid-range", after: "that go for $50 to $500" },
  high: { person: "showpiece", love: "showpieces", things: "cards that go for $500 or more", with: "big-ticket", after: "that go for $500 or more" },
};

function traitWords(t: Trait, liked: readonly TasteCard[]): Words {
  switch (t.facet) {
    case "look": return LOOKS[t.label];
    case "form": return t.key === "form:graded" ? { person: "slab", love: "slabs", things: "graded cards" } : { person: "raw card", love: "raw cards", things: "raw cards" };
    case "band": return BAND[t.key.slice(5)];
    case "town": {
      // "Detroit sports" only when it was more than one of them.
      const cats = new Set(liked.map((c) => traitsOf(c)).filter((x) => x.town.some((o) => o.key === t.key)).flatMap((x) => x.cat.map((k) => k.label)));
      const s = `${t.label} ${cats.size === 1 ? [...cats][0] : "sports"}`;
      return { person: s, love: s, things: `${s} cards` };
    }
    case "era": return { person: t.label, love: `${t.label} cards`, things: `${t.label} cards` };
    default: return { person: t.label, love: t.label, things: `${t.label} cards` };
  }
}

export function wordsFor(i: Interest, liked: readonly TasteCard[]): Words {
  const [a, b] = i.traits;
  // An era belongs to one sport or game, so any card under this interest can say which.
  const one = liked.find((c) => i.traits.every((t) => traitsOf(c)[t.facet].some((x) => x.key === t.key)));
  const cat = one ? traitsOf(one).cat[0]?.label ?? "" : "";
  const sport = one ? traitsOf(one).sport : false;
  const era = (t: Trait): Words => ({ person: `${t.label} ${cat}`, love: `${t.label} ${cat}`, things: `${t.label} ${cat} cards` });
  const w = a.facet === "era" ? era(a) : traitWords(a, liked);
  if (!b) return w;
  const x = traitWords(b, liked);
  switch (i.kind) {
    case "era+look": {
      const front = sport ? `${a.label} ${cat}` : a.label;
      return { person: `${front} ${x.person}`, love: `${front} ${x.love}`, things: `${front} ${x.things}` };
    }
    case "cat+look": return { person: `${a.label} ${x.person}`, love: `${a.label} ${x.love}`, things: `${a.label} ${x.things}` };
    case "who+era": return { person: `${b.label} ${a.label}`, love: `${b.label} ${a.label}`, things: `${b.label} ${a.label} cards` };
    case "town+cat": { const s = `${a.label} ${b.label}`; return { person: s, love: s, things: `${s} cards` }; }
    case "cat+band": case "era+band": {
      const r = BAND[b.key.slice(5)];
      return { person: `${r.with} ${w.person}`, love: `${r.with} ${w.love}`, things: `${w.things} ${r.after}` };
    }
    default: return { person: `${b.label} ${w.person}`, love: `${b.label} ${w.love}`, things: `${b.label} ${w.things}` };
  }
}

export interface Liking {
  interest: Interest;
  words: Words;
  /** Cards of this kind that got a yes, and that were shown. */
  yes: number;
  shown: number;
}
export interface Portrait {
  /** "You’re a vintage holo person with a soft spot for Detroit sports". */
  title: string;
  /** What that rests on, a sentence each. */
  because: string[];
  likings: Liking[];
  /** none: no yes at all. some: a yes or two that add up to nothing yet. clear: `likings` has something. all: yes to nearly everything. */
  kind: "none" | "some" | "clear" | "all";
  yes: number;
  shown: number;
}

const an = (s: string) => `${/^([aeio]|’8|8|11|18)/i.test(s) ? "an" : "a"} ${s}`;
const list = (names: readonly string[]) => (names.length < 3 ? names.join(" and ") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);
const NUMBERS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
const num = (n: number) => NUMBERS[n] ?? String(n);

/** "1999 Base Set Charizard": enough to know which card it was. */
export function brief(c: TasteCard): string {
  const set = c.set_name.trim();
  return [c.year && !set.includes(String(c.year)) ? c.year : "", set, c.name.trim()].filter(Boolean).join(" ");
}

/** Every holo that got a yes was from the same years, so say "vintage holos": that is as much as the answers show. */
function withEra(i: Interest, liked: readonly TasteCard[]): Interest {
  if (i.kind !== "look" || liked.some((c) => traitsOf(c).sport)) return i;
  const [first, ...more] = liked.map((c) => traitsOf(c).era[0]);
  if (!first || more.some((e) => e?.key !== first.key)) return i;
  return { key: `${first.key}+${i.key}`, traits: [first, ...i.traits], kind: "era+look" };
}

/** What they are into, surest first: at most two, each resting on two yeses or more. */
export function likings(learner: Learner): Liking[] {
  const { answers } = learner;
  const liked = answers.filter((a) => a.liked).map((a) => a.card);
  const belief = learner.belief();
  const count = (i: Interest, among: readonly Answer[]) => {
    const on = among.filter((a) => learner.covered(i, a.card));
    return { yes: on.filter((a) => a.liked).length, shown: on.length };
  };
  const found = learner.interests.map((interest, at) => ({ interest, p: belief[at], ...count(interest, answers) }))
    .filter((f) => f.yes >= 2 && f.yes / f.shown >= 0.6);
  const first = found.reduce<(typeof found)[number] | null>((a, b) => (!a || b.p > a.p + 1e-12 ? b : a), null);
  if (!first) return [];
  const rest = answers.filter((a) => !learner.covered(first.interest, a.card));
  const second = found.filter((f) => f !== first).map((f) => ({ ...f, p: learner.both(first.interest, f.interest), left: count(f.interest, rest) }))
    .filter((f) => f.left.yes >= 2 && f.left.yes / f.left.shown >= 0.6)
    .reduce<{ interest: Interest; p: number; yes: number; shown: number } | null>((a, b) => (!a || b.p > a.p + 1e-12 ? b : a), null);
  const both = [first, ...(second ? [second] : [])].map(({ interest: found }) => {
    const interest = withEra(found, liked.filter((c) => learner.covered(found, c)));
    return { interest, ...count(interest, answers), words: wordsFor(interest, liked) };
  });
  // The one with more behind it is the person, the other the soft spot.
  return both.sort((a, b) => b.yes - a.yes);
}

const DIFFERENCE: Record<Facet, string> = {
  who: "the name", era: "the era", set: "the set", town: "the city", look: "the finish", form: "the grading", band: "what it goes for", cat: "the game",
};
const LOOK_DIFFERENCE: Record<string, string> = { "rookie card": "the rookie card", "alt-art": "the artwork", autograph: "the autograph", "1st Edition": "the 1st Edition stamp" };
const difference = (t: Trait) => LOOK_DIFFERENCE[t.label] ?? (t.facet === "cat" && /^[a-z]/.test(t.label) ? "the sport" : DIFFERENCE[t.facet]);
const SHARED: Facet[] = ["who", "set", "town", "look", "era", "cat"];
const same = (a: TasteCard, b: TasteCard, f: Facet) => traitsOf(a)[f].some((x) => traitsOf(b)[f].some((y) => y.key === x.key));

/**
 * The pair of answers that gives it away: a yes and a no to two cards that have a lot in common, told apart by what they are into.
 * "Yes to the 1999 Base Set Charizard, no to the 2023 Charizard ex: it is the era, not the name."
 */
export function tell(answers: readonly Answer[], likings: readonly Liking[]): string | null {
  for (const f of SHARED.slice(0, 4)) {
    for (const { interest } of likings) {
      const covers = (c: TasteCard) => interest.traits.every((t) => traitsOf(c)[t.facet].some((x) => x.key === t.key));
      for (const yes of answers) {
        if (!yes.liked || !covers(yes.card)) continue;
        for (const no of answers) {
          if (no.liked || !same(yes.card, no.card, f) || likings.some((l) => l.interest.traits.every((t) => traitsOf(no.card)[t.facet].some((x) => x.key === t.key)))) continue;
          const by = interest.traits.find((t) => t.facet !== f && !traitsOf(no.card)[t.facet].some((x) => x.key === t.key));
          if (!by || brief(yes.card) === brief(no.card)) continue;
          return `Yes to the ${brief(yes.card)}, no to the ${brief(no.card)}: it’s ${difference(by)}, not ${DIFFERENCE[f]}.`;
        }
      }
    }
  }
  return null;
}

/**
 * Who they are, from their answers and nothing else: not from what happens to be at the show, so it reads the same everywhere.
 */
export function portrait(answers: readonly Answer[]): Portrait {
  const learner = new Learner([], answers);
  const yes = answers.filter((a) => a.liked), shown = answers.length;
  const base = { yes: yes.length, shown };
  if (!yes.length) {
    return { ...base, kind: "none", likings: [], title: "Nothing here made you cross the hall", because: shown ? [`You passed on all ${num(shown)}, so what you like is probably not what we showed you. That is worth knowing too.`] : [] };
  }
  if (shown >= 6 && yes.length / shown >= 0.85) {
    return { ...base, kind: "all", likings: [], title: "You’d cross the hall for almost anything", because: [`A yes to ${yes.length} of ${shown}. Start at the nearest booth and enjoy the day.`] };
  }
  const found = likings(learner);
  if (!found.length) {
    const names = yes.slice(0, 3).map((a) => brief(a.card));
    return {
      ...base, kind: "some", likings: [], title: yes.length === 1 ? "You know what you want" : "You pick your cards one by one",
      because: [`Out of ${shown} cards you went for the ${list(names)}${yes.length > 3 ? ` and ${num(yes.length - 3)} more` : ""}. That is not a pattern yet, and we won’t pretend it is.`],
    };
  }
  const [first, second] = found;
  const because = found.map((l, i) => {
    const all = l.yes === l.shown;
    const what = `${all ? (l.shown === 2 ? "both" : `all ${num(l.shown)}`) : `${num(l.yes)} of the ${num(l.shown)}`} ${l.words.things}`;
    return i ? `And yes to ${what}.` : `You said yes to ${what} we showed you.`;
  });
  const others = answers.filter((a) => !found.some((l) => learner.covered(l.interest, a.card)));
  const odd = others.filter((a) => a.liked);
  const give = tell(answers, found);
  if (give) because.push(give);
  else if (others.length > 2 && !odd.length) because.push(`Of the other ${num(others.length)}, not one.`);
  if (odd.length) because.push(`Then there is the ${list(odd.slice(0, 2).map((a) => brief(a.card)))}${odd.length > 2 ? ` and ${num(odd.length - 2)} more` : ""}. We can’t explain ${odd.length === 1 ? "that one" : "those"}, and like you for it.`);
  return { ...base, kind: "clear", likings: found, because, title: `You’re ${an(first.words.person)} person${second ? ` with a soft spot for ${second.words.love}` : ""}` };
}

const SAME: Partial<Record<Facet, string>> = { who: "name", set: "set", town: "city", look: "finish", era: "era", cat: "game" };
const OTHER: [Facet, string][] = [["who", "name"], ["era", "era"], ["form", "grading"], ["look", "finish"], ["set", "set"], ["band", "value"]];
/** Why this card came next, from the answers before it. */
export function reasonFor(before: readonly Answer[], card: TasteCard): string {
  const yes = before.filter((a) => a.liked).map((a) => a.card);
  if (!yes.length) return before.length ? "Something else, to see more of the room." : "A first card, with a bit of everything in it.";
  let best = yes[0], most = -1;
  for (const c of yes) {
    const n = SHARED.reduce((sum, f, i) => sum + (same(c, card, f) ? 2 ** (SHARED.length - i) : 0), 0);
    if (n >= most) [best, most] = [c, n];
  }
  const shared = SHARED.find((f) => same(best, card, f));
  if (!shared) return "Something else, to see if there is more to you.";
  const word = shared === "cat" && traitsOf(card).sport ? "sport" : SAME[shared];
  const other = OTHER.find(([f]) => f !== shared && traitsOf(card)[f].length + traitsOf(best)[f].length > 0 && !same(best, card, f));
  return `Same ${word} as the ${brief(best)}${other ? `, different ${other[1]}, to see which one it was` : ", to be sure"}.`;
}
