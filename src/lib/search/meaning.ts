// What a search means: nicknames, set abbreviations, shorthand and names in other languages, on top of the words as typed.
// The tables are in ./words.ts, the foreign names in ./names.ts. Pure, quick, and the same for a search, a want and a question in the
// ask log. Nothing here is a guess: guesses about slips of the thumb are in ./correct.ts.
import { normalizeText } from "@/lib/db/text";
import { ASIAN, beginning, inEnglish, nameKey, speciesNames, startsName } from "./names";
import { BRANDS, GROUPS, INITIALS, JAPANESE_FORMS, KEPT_AS, LEAGUES, NICKNAMES, SETS, SETS_WITH_NUMBER, SHORTHAND, SPORTS_SAID } from "./words";

/** Pieces of a card's search text, spaces included, that must all be there. */
export type Way = readonly string[];
export interface Span {
  /** The words as typed, in normal form. */
  typed: string[];
  /** What else they can be on a card. Empty for an ordinary word. */
  ways: readonly Way[];
  /** The proper name, for people to read and for counting two questions as one. */
  proper?: string[];
  /** "Griffey 89": `ways` are the years it can be, and the number of a card comes first. */
  year?: true;
}

const NUMBER = /^\d+(\.\d+)?$/;
/** As typed: a word may go on ("char"), a number is whole. */
export const asTyped = (t: string) => (NUMBER.test(t) ? ` ${t} ` : ` ${t}`);

interface Entry { ways: Way[]; proper?: string[]; numbered?: boolean }
const way = (s: string): Way => s.trim().split(/\s+/).map((w) => (w.startsWith("=") ? ` ${w} ` : w.endsWith("*") ? ` ${normalizeText(w)}` : ` ${normalizeText(w)} `));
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
enter(KEPT_AS, false);
enter(LEAGUES, false);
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

/** "10" is 2010, or a tobacco card of 1910. */
export const yearWays = (t: string): Way[] => (Number(t) <= 30 ? [[` 20${t} `], [` 19${t} `]] : [[` 19${t} `]]);
/** Before two digits these say that they are a number, a grade or a place. */
const NO_YEAR_AFTER = new Set("psa bgs bvg cgc sgc csg hga tag gem mint grade graded gma pristine auth no num number pop lot of x set series vol volume part level lv promo promos swsh svp sm xy bw dp hgss bin box case binder shelf drawer tray row booth table page".split(" "));
/** "Griffey 89", as it is said. Never where a number of the card, a grade or another year is meant; a Pokemon is said with its number, but "Charizard 99" is the first one. */
function isShortYear(tokens: readonly string[], i: number): boolean {
  const t = tokens[i], before = tokens[i - 1] ?? "", next = tokens[i + 1] ?? "";
  if (!/^\d\d$/.test(t) || /^\d/.test(before) || /^\d/.test(next) || NO_YEAR_AFTER.has(before) || /^(?:psa|bgs|bvg|cgc|sgc|csg|hga|tag)$/.test(next) || isSetCode(before)) return false;
  if (!tokens.some((w) => /^\p{L}{3,}$/u.test(w) && !NO_YEAR_AFTER.has(w)) || tokens.some((w) => /^(?:1[89]|20)\d\d$/.test(w))) return false;
  return Number(t) >= 96 || !tokens.some((w) => speciesNames().includes(w));
}

const GRADERS = /^(?:psa|bgs|bvg|cgc|sgc|csg|hga|tag|beckett)\d*$/;
const DECADES = "twenties thirties forties fifties sixties seventies eighties nineties".split(" ");
/** "80s", "1980s", "eighties": the first year. Null for any other word. "20s" is nothing certain. */
export function decadeOf(t: string): number | null {
  const m = /^(?:(1[89]\d0|20[0-2]0)|([3-9]0))s$/.exec(t), said = DECADES.indexOf(t);
  return m ? (m[1] ? Number(m[1]) : 1900 + Number(m[2])) : said >= 0 ? 1920 + said * 10 : null;
}

function oneWord(tokens: readonly string[], i: number): Omit<Span, "typed"> | null {
  const t = tokens[i];
  const at = t === "mint" ? undefined : table.get(t);
  if (t in SPORTS_SAID && tokens.some((w) => brands.has(w))) return { ways: SPORTS_SAID[t].split("|").map(way) };
  if (at && (!at.numbered || isCardNumber(tokens[i + 1]) || isCardNumber(tokens[i - 1]))) return at;
  const decade = decadeOf(t);
  if (decade !== null) return { ways: Array.from({ length: 10 }, (_, n) => [` ${decade + n} `]) };
  // "PSA 9 mint", "gem mint": the word on the slab.
  if (t === "mint" && (tokens[i - 1] === "gem" || tokens.some((w) => GRADERS.test(w)))) return { ways: [[" =g "]] };
  if (t === "mint") return table.get(t)!;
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
    if (isShortYear(tokens, i)) return { ways: yearWays(t), year: true };
    return null;
  }
  const names = inEnglish(t);
  if (names) return { ways: whole(names), ...(names.length === 1 && { proper: names[0].split(" ") }) };
  // "Pikachus". "Gyarados" is one.
  const one = t.endsWith("s") ? t.slice(0, -1) : "";
  if (one && speciesNames().includes(one)) return { ways: [[` ${one}`]], proper: [one] };
  // "evs215", "mmq69". "PSA10" is a grade.
  const glued = /^(?!psa|bgs|bvg|cgc|sgc|csg|hga|tag)([a-z]{3,4})(\d{1,3})$/.exec(t);
  if (glued) {
    const [, code, n] = glued, set = table.get(code), apart = [` ${code} `, ` ${n} `];
    return set && (code in SETS || set.numbered) ? { ways: [...set.ways.map((w) => [...w, ` ${n} `]), apart], proper: [...set.proper!, n] } : { ways: [apart] };
  }
  return ASIAN.test(t) ? asianWord(t) : null;
}

/**
 * "OP01-025" is two words here, "op01" and "025", on a card and in a search. The dash is on the second keyboard of a phone, so it is also typed
 * "OP01025", "OP01 025" or "op 01 025", and some vendors write it without. A year, a sum and a cert number have no letters, or more digits.
 */
const CODE = /^(?:(op|st|eb|prb|bt) (\d\d) ?|(?!psa|bgs|bvg|cgc|sgc|csg|hga|tag)([a-z]{2,4}\d{1,2}) ?)(\d{3})(?= |$)/;
/** The code of a card at the front of these words. */
export function codeAt(tokens: readonly string[]): Span | null {
  const m = CODE.exec(tokens.slice(0, 3).join(" "));
  if (!m) return null;
  const code = m[3] ?? m[1] + m[2], n = m[4], set = table.get(code), typed = tokens.slice(0, m[0].split(" ").length), ways: Way[] = [[` ${code} `, ` ${n} `], [` ${code}${n} `], ...(set?.ways ?? []).map((w) => [...w, ` ${n} `])];
  return { typed, ways, proper: [...(set?.proper ?? [code]), n] };
}

/** "SWSH 123": the number of a promo, printed "SWSH123". With the space it is also card 123 of that series. */
function promoAt(tokens: readonly string[]): Span | null {
  const [code, n] = tokens;
  if (!/^(swsh|svp|sm|xy|bw|hgss|dp)$/.test(code) || !/^\d{2,3}$/.test(n ?? "")) return null;
  const set = table.get(code);
  return { typed: [code, n], ways: [[` ${code}${n} `], ...(set?.ways ?? []).map((w) => [...w, ` ${n} `])], proper: [...(set?.proper ?? [code]), n] };
}

/** "ltr", "evs", "pal": the code of a set in ./words.ts. */
export const isSetCode = (t: string): boolean => t in SETS || t in SETS_WITH_NUMBER || t === "ltr";

/** A search cut into words and set phrases, each with what it can also be. `tokens` are in normal form. */
export function spansOf(tokens: readonly string[]): Span[] {
  const out: Span[] = [];
  for (let i = 0; i < tokens.length; ) {
    const t = tokens[i], code = codeAt(tokens.slice(i, i + 3)) ?? promoAt(tokens.slice(i, i + 2));
    if (code) { out.push(code); i += code.typed.length; continue; }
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
      out.push(hit ? { typed: [t], ways: hit.ways, ...(hit.proper && { proper: hit.proper }), ...(hit.year && { year: hit.year }) } : { typed: [t], ways: [] });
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

/** Enough to look for while somebody types: three letters, or a name in two, "MJ". */
export const isEnough = (q: string): boolean => q.trim().length >= 3 || Object.hasOwn(NICKNAMES, q.trim().toLowerCase());
