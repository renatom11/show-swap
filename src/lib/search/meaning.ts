// What a search means: nicknames, set abbreviations, shorthand and names in other languages, on top of the words as typed.
// The tables are in ./words.ts, the foreign names in ./names.ts. Pure, quick, and the same for a search, a want and a question in the
// ask log. Nothing here is a guess: guesses about slips of the thumb are in ./correct.ts.
import { normalizeText } from "@/lib/db/text";
import { ASIAN, beginning, inEnglish, nameKey, speciesNames, startsName } from "./names";
import { BRANDS, GROUPS, INITIALS, JAPANESE_FORMS, NICKNAMES, SETS, SETS_WITH_NUMBER, SHORTHAND } from "./words";

/** Pieces of a card's search text, spaces included, that must all be there. */
export type Way = readonly string[];
export interface Span {
  /** The words as typed, in normal form. */
  typed: string[];
  /** What else they can be on a card. Empty for an ordinary word. */
  ways: readonly Way[];
  /** The proper name, for people to read and for counting two questions as one. */
  proper?: string[];
}

const NUMBER = /^\d+(\.\d+)?$/;
/** As typed: a word may go on ("char"), a number is whole. */
export const asTyped = (t: string) => (NUMBER.test(t) ? ` ${t} ` : ` ${t}`);

interface Entry { ways: Way[]; proper?: string[]; numbered?: boolean }
const way = (s: string): Way => s.trim().split(/\s+/).map((w) => (w.endsWith("*") ? ` ${normalizeText(w)}` : ` ${normalizeText(w)} `));
const table = new Map<string, Entry>();
/** The first words of entries of two or more. */
const starts = new Set<string>();
function enter(words: Record<string, string>, named: boolean, more?: Partial<Entry>) {
  for (const [said, printed] of Object.entries(words)) {
    const key = nameKey(normalizeText(said));
    const ways = printed.split("|");
    table.set(key, { ways: ways.map(way), ...(named && { proper: normalizeText(ways[0]).split(" ") }), ...more });
    if (key.includes(" ")) starts.add(key.slice(0, key.indexOf(" ")));
  }
}
enter(SHORTHAND, false);
enter(GROUPS, false);
enter(SETS_WITH_NUMBER, true, { numbered: true });
enter(SETS, true);
enter(NICKNAMES, true);
for (const i of INITIALS.split(" ")) table.set(i, { ways: [[` ${i[0]} `, ` ${i[1]} `]] });
const LONGEST = 3;

const brands = new Set(BRANDS.split(" "));
const forms = Object.entries(JAPANESE_FORMS).map(([ja, en]) => [normalizeText(ja), en] as const);
const katakana = (s: string) => s.replace(/[\u3041-\u3096]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60));
const whole = (names: readonly string[]): Way[] => names.map((n) => n.split(" ").map((w) => ` ${w} `));
const isCardNumber = (t: string | undefined) => t !== undefined && /^([a-z]{1,2})?\d{1,3}$/.test(t);

function foreignName(key: string): readonly string[] | undefined {
  const k = katakana(key);
  const hit = inEnglish(k) ?? table.get(k)?.ways.map((w) => w.join(" ").replace(/\s+/g, " ").trim());
  if (hit) return hit;
  for (const [ja, en] of forms) {
    const rest = k.startsWith(ja) ? inEnglish(k.slice(ja.length)) : undefined;
    if (rest) return rest.map((r) => `${en} ${r}`);
  }
  return beginning(k);
}

/** A word that is no ordinary one: in Asian writing, with or without "ex" and the like stuck to it. */
function asianWord(token: string): Omit<Span, "typed"> | null {
  const key = nameKey(token);
  const [, name, rest] = /^([^a-z0-9]+)([a-z0-9.]*)$/.exec(key) ?? [];
  if (!name) return null;
  const names = foreignName(name);
  const tail = rest ? [asTyped(rest)] : [];
  const ways: Way[] = names ? whole(names).map((w) => [...w, ...tail]) : [];
  if (rest) ways.push([` ${normalizeText(name)}`, ...tail]);
  return ways.length ? { ways, ...(names?.length === 1 && { proper: [...names[0].split(" "), ...(rest ? [rest] : [])] }) } : null;
}

function oneWord(tokens: readonly string[], i: number): Omit<Span, "typed"> | null {
  const t = tokens[i];
  const at = table.get(t);
  if (at && (!at.numbered || isCardNumber(tokens[i + 1]) || isCardNumber(tokens[i - 1]))) return at;
  if (/^\d/.test(t)) {
    const next = tokens[i + 1];
    // "86 fleer". Cards were not made in 2031 yet, and hardly before 1931.
    if (/^\d\d$/.test(t) && next && brands.has(next)) return { ways: [[` ${Number(t) <= 30 ? 20 : 19}${t} `]] };
    // "95/203" is printed as 095/203. The same number, so nothing is changed about it.
    if (/^\d{1,3}$/.test(t) && next && /^\d{2,3}$/.test(next)) {
      const n = String(Number(t));
      const other = [n, n.padStart(2, "0"), n.padStart(3, "0")].filter((x, at, all) => x !== t && all.indexOf(x) === at);
      return { ways: other.map((x) => [` ${x} `]) };
    }
    return null;
  }
  const names = inEnglish(t);
  if (names) return { ways: whole(names), ...(names.length === 1 && { proper: names[0].split(" ") }) };
  // "Pikachus". "Gyarados" is one.
  const one = t.endsWith("s") ? t.slice(0, -1) : "";
  if (one && speciesNames().includes(one)) return { ways: [[` ${one}`]], proper: [one] };
  // "evs215"
  const glued = /^([a-z]{3})(\d{1,3})$/.exec(t);
  const set = glued && table.get(glued[1]);
  if (set && (glued[1] in SETS || set.numbered)) return { ways: set.ways.map((w) => [...w, ` ${glued[2]} `]), proper: [...set.proper!, glued[2]] };
  return ASIAN.test(t) ? asianWord(t) : null;
}

/** A search cut into words and set phrases, each with what it can also be. `tokens` are in normal form. */
export function spansOf(tokens: readonly string[]): Span[] {
  const out: Span[] = [];
  for (let i = 0; i < tokens.length; ) {
    const t = tokens[i];
    let taken = 0;
    const foreign = startsName(t) || startsName(nameKey(t));
    if (starts.has(t) || foreign) {
      for (let n = Math.min(LONGEST, tokens.length - i); n > 1 && !taken; n--) {
        const typed = tokens.slice(i, i + n);
        const key = nameKey(typed.join(" "));
        const names = foreign ? inEnglish(key) : undefined;
        const hit = names ? { ways: whole(names), proper: names[0].split(" ") } : table.get(key);
        if (!hit) continue;
        out.push({ typed, ways: hit.ways, ...(hit.proper && { proper: hit.proper }) });
        taken = n;
      }
    }
    // "C.J." is CJ
    if (!taken && t.length === 1 && tokens[i + 1]?.length === 1 && /[a-z]/.test(t) && /[a-z]/.test(tokens[i + 1])) {
      out.push({ typed: [t, tokens[i + 1]], ways: [[` ${t}${tokens[i + 1]} `]] });
      taken = 2;
    }
    if (!taken) {
      const hit = oneWord(tokens, i);
      out.push(hit ? { typed: [t], ways: hit.ways, ...(hit.proper && { proper: hit.proper }) } : { typed: [t], ways: [] });
      taken = 1;
    }
    i += taken;
  }
  return out;
}

/** The words with every nickname, abbreviation and foreign name written out: "zard evs 215" -> charizard evolving skies 215. */
export function properWords(tokens: readonly string[]): string[] {
  return spansOf(tokens).flatMap((s) => s.proper ?? s.typed);
}
