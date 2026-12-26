// "charizard base psa 6", as somebody behind a table types it or says it into the keyboard, taken apart into the parts of a card.
// Pure text: the phone uses it to know whether a grade is still missing, the server to write the card.
import { properLabel } from "@/lib/search/label";
import { LABEL, VINTAGE_CONDITIONS, conditionCode, isLabel } from "@/lib/shape";

export interface CardLine { name: string; set_name: string; card_number: string; year: number | null; grader: string; grade: string; condition: string; /** "4x": only when there are several. */ copies?: number; /** "MC" on the label beside the grade, in words. */ flaw?: string }
export const LINE_MAX = 120;
/** What a tap offers. The four companies nearly every slab is from. */
export const LINE_GRADERS = ["PSA", "BGS", "CGC", "SGC"] as const;
export const LINE_CONDITIONS = ["NM", "LP", "MP", "HP", "DMG"] as const;
export const LINE_GRADES = ["10", "9.5", "9", "8.5", "8", "7", "6", "5", "4", "3", "2", "1"] as const;

const NUMBERS = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const CONDITION: [RegExp, string][] = [
  // These say only one thing, wherever they stand.
  [/\b(?:ex[-/]?(?:mt|mint)|excellent[- ]mint)(?!\w)/i, "EX-MT"], [/\b(?:vg[-/ ]?ex|very good[-/ ]excellent)\b/i, "VG-EX"],
  [/\b(?:nm(?:[-/ ]?(?:m|mt|mint))?|near mint)(?!\w)/i, "NM"], [/\b(?:lp|light(?:ly)? played?)\b/i, "LP"], [/\b(?:mp|moderate(?:ly)? played?)\b/i, "MP"], [/\b(?:hp|heav(?:y|ily) played?)\b/i, "HP"], [/\b(?:dmg|damaged)\b/i, "DMG"],
  [/\bvg\b/i, "VG"],
];
/** "ex" is part of a Pokemon's name, "good" and "fair" are ordinary words, and "pr" can be anything: a condition only after "raw", before "condition", or on an old card. */
const LOOSE = "(ex[ -]?mt|very good|excellent|good|gd|fair|fr|poor|pr|ex)";
const AFTER_RAW = new RegExp(`\\b(?:raw|condition|cond)[:,]?\\s+${LOOSE}(?![\\w'])|\\b${LOOSE}\\s+(?:condition|cond|raw)\\b`, "i");
const AT_END = new RegExp(`(?:^|[\\s,(])${LOOSE}(?=\\+?\\)?\\s*$)`, "i"), OLD_EX = /(?:^|[\s,(])(ex)(?=\+?\)?(?:[\s,]|$))(?!\s*(?:19|20)\d\d)/i;
/** Who made cards of athletes. A word among them that is also a name or a verb counts only next to the year, or as the last word (LAST). */
const MAKER = "topps|bowman|fleer|donruss|upper deck|panini|prizm|o-?pee-?chee|opc|goudey|parkhurst|skybox|pro set|play ball|kellogg'?s|hostess|stadium club|national treasures|allen (?:and|&) ginter";
const NEXT = "score|leaf|select|hoops|mosaic|optic|finest|post|contenders|philadelphia|pinnacle|pacific|playoff|sp authentic|spx|sp|ultra|metal universe|flair|national chicle|cracker jack|t206|red man", LAST = "score|select|hoops|mosaic|optic|finest|contenders";
/** What such a set can be called after its maker. */
const MORE = "chrome|update|traded|heritage|tiffany|finest|optic|prizm|select|mosaic|hoops|score|stadium club|draft(?: picks)?|prospects|sapphire|cosmic|archives|gallery|gypsy queen|big league|sterling|platinum|premier|tradition|ultra|metal universe|flair|showcase|contenders|elite|absolute|certified|crown royale|national treasures|immaculate|flawless|spectra|phoenix|chronicles|illusions|revolution|obsidian|court kings|origins|rookies (?:and|&) stars|prestige|sp authentic|spx|black diamond|artifacts|stickers?|now|series (?:1|2|one|two)";
const SPORT = "baseball|basketball|football|hockey|soccer";
/** After a sport these make a name of it: "Hockey Hall of Fame", "Football Champions", "Baseball Card Shop", "Dave's Football Cards". Before it: "Mr. Hockey", "Pro Football", a signed ball. */
const NAMED = "(?:\\s+(?:and|&|or|of|hall|halls|hof|heroes|heros|champions?|championships?|greats?|stars?|superstars?|all-?stars?|legends?|legendary|immortals|kings?|royalty|classics?|warriors|thunder|night|nights|america|american|world|league|series|team|players?|coach|magazine|digest|weekly|news|draft|preview|highlights|history|cards|card (?:shop|store|show|club|co|company|collectibles)|shop|store|club|hobby|collectibles|collectors?|memorabilia|outlet|exchange|factory|complete|set|lot|wax|cello|rack|box|pack|stickers?|albums?|pins?|coins?|balls?|helmets?|jerseys?|bats?|pucks?|gloves?|sticks?)\\b)";
const BEFORE = "(?:vintage|mr\\.?|mister|mrs\\.?|miss|the|of|and|or|&|king|father|pro|college|fantasy|street|national|world|women['’]?s|youth|signed|autographed|mini|used|official|\\S+['’]s)";
const SPORT_SAID = new RegExp(`(?:^|\\s)(?<!(?:^|\\s)${BEFORE}\\s)(${SPORT})(?!${NAMED})(?:\\s+card(?=\\s*$))?(?=[\\s,]|$)`, "i");
/** The sport that a name says and is no part of: "Bradshaw football". Null when there is none, or nothing else would be left. */
export function sportIn(name: string): { sport: string; name: string } | null {
  const m = SPORT_SAID.exec(name), rest = m ? flat(cut(name, m).replace(/\s+,|^[\s,;:-]+|[\s,;:-]+$/g, " ")) : "";
  return m && /\p{L}{2}/u.test(rest) && !ONLY_SET.test(rest) ? { sport: m[1][0].toUpperCase() + m[1].slice(1).toLowerCase(), name: rest } : null;
}
export const MAKERS = new RegExp(`(?:^|\\s)(?:${MAKER})(?=\\s|$)`, "i"), SET = `((?:${MAKER}|%)(?:\\s+(?:${MAKER}|${MORE}))*)(?:\\s+(?:${SPORT})(?!${NAMED}))?(?=\\s|$)`;
const ANYWHERE = new RegExp(`(?:^|\\s)${SET.replace("|%", "")}`, "i"), FIRST = new RegExp(`^${SET.replace("%", NEXT)}`, "i"), LASTLY = new RegExp(`\\s(${LAST})$`, "i"), ONLY_SET = new RegExp(`^(?:(?:${MAKER}|${NEXT}|${MORE})(?:\\s+|$))+$`, "i");
/** Pokemon cards called "ex" began in 2003, and nobody makes them but one company. */
const isOld = (t: string, year: number | null) => (year !== null && year < 2003) || (MAKERS.test(t) && !/\b(pok[e\u00e9]mon|pkmn)\b/i.test(t));
const LEAF = new RegExp(`(?:^|\\s)(leaf(?:\\s+(?:${MORE}))*)(?=\\s|$)`, "i");
const COMPANY = "(psa|bgs|beckett|bvg|cgc|sgc|tag|csg)";
const GRADE = new RegExp(`\\b${COMPANY}\\s*(?:${LABEL}\\+?\\s*)?(10|[1-9](?:\\.5)?)(?!\\d|[./]\\d)`, "i");
/** Somebody means a slab, and has not said its number. "PSA ready" is raw. */
const SLAB = new RegExp(`\\b${COMPANY}\\b(?!\\s*(?:ready|worthy|candidate|contender))`, "i");
/** "SGC Authentic": in a slab, and with no number on it. An authentic autograph is another thing. */
const AUTHENTIC = new RegExp(`\\b${COMPANY}\\s+(authentic|auth)\\b\\.?(?!\\s+(?:auto|sig))`, "i");
/** What PSA prints beside a grade. "ST" and "OF" in small letters are anything. */
const FLAWS: Record<string, string> = { OC: "off center", MC: "miscut", MK: "marks", PD: "print defect", ST: "stain", OF: "out of focus" };
const FLAW = /^[\s,(]*([OM]C|MK|PD|[om]c|mk|pd|ST|OF)\)?(?=[\s,]|$)(?!\s+hammer\b)/;
/** "71 Topps", "'86 Fleer", "18-19 Prizm": two digits right before who made it. "Luka 10 Prizm" is more likely a grade. */
const SHORT_YEAR = new RegExp(`(?:^|\\s)(?<!\\b(?:no\\.?|number)\\s)(?:['’]?(\\d\\d)(?:-\\d\\d)?)(?=\\s+(?:${MAKER})(?:\\s|$))`, "i");
const YEAR = /(?:^|\s)((?:19[0-9]|20[0-4])\d)(?:-\d\d)?(?=\s|$)/;
const flat = (s: string) => s.replace(/[\u0000-\u001f\u007f\u2028\u2029\u202a-\u202e\u2066-\u2069]+/g, " ").replace(/\s+/g, " ").trim();

/**
 * A number with the code of its set in front, as games print it: "OP05-119", "ST01-001", "P-001" (One Piece, Digimon), "BT5-086", "EX1-001", "GD01-004", "FB01-139", and
 * "LOB-EN001" or "RA01-EN012" (Yu-Gi-Oh, by its language). "LOB-001" only in capitals and with a zero in front, or beside "Yugioh": the same letters begin names.
 */
const CODED = [/(?:^|\s)((?:op|st|eb|prb|bt|ex|fb|gd)\d{1,2}-\d{2,3})(?=[\s,)]|$)/i, /(?:^|\s)(p-\d{3})(?=[\s,)]|$)/i, /(?:^|\s)([a-z][a-z\d]{1,3}-(?:en|de|fr|it|es|sp|pt|jp|kr|ae)\d{3})(?=[\s,)]|$)/i, /(?:^|\s)((?!PSA|BGS|BVG|CGC|SGC|CSG|TAG)[A-Z]{3,4}-0\d\d)(?=[\s,)]|$)/];
const YUGIOH_CODE = /(?:^|\s)([a-z]{3,4}-\d{3})(?=[\s,)]|$)/i;
/** The same without its dash, where nothing else is written like that. */
const GLUED = /(?:^|\s)(op|eb|prb) ?(\d\d) ?(\d{3})(?=[\s,)]|$)/i;
/** The words beside it that name no card. */
const NO_NAME = /\b(?:foil|holo|alt(?:ernate)?|art|parallel|manga|leader|promo|sr|sec|sp|japanese|jp|english|one piece|yu-?gi-?oh|digimon|dragon ball|gundam|cards?)\b/gi;
export function codeNumber(t: string): { number: string; rest: string } | null {
  const m = CODED.map((re) => re.exec(t)).find(Boolean) ?? (/\byu-?gi-?oh\b/i.test(t) ? YUGIOH_CODE.exec(t) : null), g = m ? null : GLUED.exec(t), at = m ?? g;
  if (!at) return null;
  const rest = cut(t, at).replace(/\(\s*\)/g, " ").replace(/\s+/g, " ").trim();
  return { number: (g ? `${g[1]}${g[2]}-${g[3]}` : m![1]).toUpperCase(), rest };
}

/** ShowSwap carries no prices. Narrower than for a sentence: "Topps 100" is a card, and so is "2K Sports". */
export const lineHasPrice = (text: string) => /[$€£¥]|\b\d+\s*(?:dollars?|bucks|usd|obo)\b|\busd\s*\d|@\s*\d|\b(?:paid|asking|sold|bought)\s+(?:for\s+|at\s+)?\d|\bfor\s+\d+(?:[.,]\d+)?\s*$|\b\d+[.,]\d+k\b/i.test(text);

/** The raw condition a line names, and the line without it. "VG-EX 4" is what stands on a slab: nobody said whose, so it is asked and not guessed. */
function readCondition(t: string): { condition: string; rest: string } | null {
  if (SLAB.test(t)) return null;
  const old = isOld(t, Number(YEAR.exec(t)?.[1]) || null);
  const loose = AFTER_RAW.exec(t) ?? (old ? AT_END.exec(t) ?? OLD_EX.exec(t) : null);
  for (const [re, code] of CONDITION) {
    const m = re.exec(t);
    if (!m) continue;
    const after = t.slice(m.index + m[0].length), grade = /^\+?\s*(10|[1-9](?:\.5)?)(?![\w./])/.exec(after)?.[1];
    if (grade && isLabel(m[0], grade)) return null;
    return taken(t, m.index, m[0].length + Number(after.startsWith("+")), code);
  }
  if (!loose) return null;
  const word = loose[1] ?? loose[2], at = loose.index + loose[0].toLowerCase().indexOf(word.toLowerCase(), /^(?:raw|cond)/i.test(loose[0]) ? 3 : 0), after = t.slice(at + word.length);
  const grade = /^\+?\s*(10|[1-9](?:\.5)?)(?![\w./])/.exec(after)?.[1];
  return grade && isLabel(word, grade) ? null : taken(t, at, word.length + Number(after.startsWith("+")), conditionCode(word));
}
/** Takes the condition out ("EX+" is EX: there is no box for a plus), with the "raw" or "condition" that stands beside it. */
function taken(t: string, at: number, length: number, code: string): { condition: string; rest: string } {
  const before = t.slice(0, at).replace(/\b(?:raw|condition|cond)[:,]?\s*$/i, "").replace(/\(\s*$/, ""), after = t.slice(at + length).replace(/^\s*\)/, "").replace(/^[,\s]*(?:raw|condition|cond)\b(?!\s+is\b)/i, "");
  return { condition: code, rest: flat(`${before} ${after}`) };
}

/** How many, and the line without it: "2x mew", "x2 mew", "mew x2", "mew (2)". `bare`: "2 mew" too, as in a list of many. */
export function howMany(line: string, bare = false): [number, string] {
  for (const re of [/^\(?(\d{1,3})\s?[x×]\)?\s+(?=\S)/i, /^\(?[x×]\s?(\d{1,3})\)?\s+/i, ...(bare ? [/^([2-9])\s+(?=\p{L})/u] : []), /[\s,]+\(?[x×](\d{1,3})\)?$/i, /[\s,]+\(?(\d{1,3})[x×]\)?$/i, /\s\((\d{1,2})\)$/, /[\s,]+qty:?\s?(\d{1,3})$/i]) {
    const m = re.exec(line);
    if (m && m[0].length < line.length) return [Number(m[1]), tidy(line.replace(re, " "))];
  }
  return [1, line];
}
export const tidy = (s: string) => s.replace(/\(\s*\)/g, " ").replace(/\s+/g, " ").replace(/^[\s,;:–—-]+|[\s,;:–—-]+$/g, "");

/** `max`: a pasted list can have longer lines. */
export function readLine(text: string, max = LINE_MAX): CardLine {
  let t = flat(text).slice(0, max);
  // As a phone writes what it hears: "p s a six", "number four", "nine point five".
  t = t.replace(/\b([pbcs])[. ]+([sg])[. ]+([asc])\b\.?/gi, (all, a: string, b: string, c: string) => (/^(psa|bgs|cgc|sgc)$/i.test(a + b + c) ? a + b + c : all));
  t = t.replace(new RegExp(`\\b${COMPANY}\\s+(${NUMBERS.join("|")})(\\s+point five|\\s+and a half)?\\b`, "gi"), (_, g: string, n: string, half?: string) => `${g} ${NUMBERS.indexOf(n.toLowerCase()) + 1}${half ? ".5" : ""}`);
  const out: CardLine = { name: "", set_name: "", card_number: "", year: null, grader: "", grade: "", condition: "" };
  const count = () => { const [n, rest] = howMany(t); if (n > 0) { t = rest; if (n > 1) out.copies ??= n; } };
  count();
  const g = GRADE.exec(t), auth = g ? null : AUTHENTIC.exec(t);
  if (auth) {
    out.grader = auth[1].toLowerCase() === "beckett" ? "BGS" : auth[1].toUpperCase();
    out.grade = "Authentic";
    t = cut(t, auth);
  } else if (g) {
    out.grader = g[1].toLowerCase() === "beckett" ? "BGS" : g[1].toUpperCase();
    out.grade = g[2];
    // "PSA 4 VG-EX": the words of the label again, after the number.
    const after = t.slice(g.index + g[0].length), label = new RegExp(`^[\\s,(]*(${LABEL})\\+?\\)?(?=\\s|$)`, "i").exec(after);
    const again = label && isLabel(label[1], out.grade) && (!/^ex$/i.test(label[1]) || !after.slice(label[0].length).trim() || isOld(t, null)) ? label[0].length : 0;
    const flaw = FLAW.exec(after.slice(again));
    if (flaw) out.flaw = `${flaw[1].toUpperCase()} (${FLAWS[flaw[1].toUpperCase()]})`;
    t = flat(`${t.slice(0, g.index)} ${after.slice(again + (flaw?.[0].length ?? 0))}`);
  } else {
    const c = readCondition(t);
    if (c) { out.condition = c.condition; t = c.rest; }
    // "Raw" by itself says that it is in no slab, and is not part of a name. On a wrestling card it is.
    else if (/^raw\s+\S|\S\s+raw$/i.test(t) && !/\b(wwe|wwf|wrestling|monday)\b/i.test(t)) t = t.replace(/^raw\s+|\s+raw$/i, "");
  }
  const code = codeNumber(t), named = code && /\p{L}{2}/u.test(code.rest.replace(NO_NAME, " "));
  if (named) { out.card_number = code.number; t = code.rest; }
  const no = named ? null : /(?:^|\s)#\s?(?=\S*[\d-]|[a-z]{1,4}(?:\s|$))([a-z\d][a-z\d/-]{0,14})(?=[\s,]|$)/i.exec(t) ?? /(?:^|\s)(?:(?:number|no\.?)\s+)([a-z]{0,4}-?\d{1,4}[a-z]?(?:\/[a-z]{0,3}\d{1,4})?)(?=\s|$)/i.exec(t) ?? /(?:^|\s)([a-z]{0,3}\d{1,3}\/[a-z]{0,3}\d{2,3})(?=\s|$)/i.exec(t);
  if (no) { out.card_number = no[1].toUpperCase(); t = cut(t, no); }
  const year = YEAR.exec(t), short = year ? null : SHORT_YEAR.exec(t);
  if (short && (short.index === 0 || short[1] !== "10")) {
    const yy = Number(short[1]);
    out.year = yy > (new Date().getFullYear() + 1) % 100 ? 1900 + yy : 2000 + yy;
    t = cut(t, short);
  }
  // "1999 psa 9" is no card without its year.
  if (year && cut(t, year)) { out.year = Number(year[1]); t = cut(t, year); }
  count();
  t = flat(t.replace(/\s*,(?:\s*,)+/g, ",").replace(/^[\s,.;:-]+|\s+[.,;:-]+$|[\s,;:-]+$/g, ""));
  // Typed in small letters, or in capitals all through.
  out.name = t === t.toLowerCase() || (t === t.toUpperCase() && t.length > 5) ? properLabel(t.toLowerCase()) : t;
  return out;
}

export interface TypedCard extends CardLine { /** "Rookie", which "rc" is short for. */ variant: string; /** Written into the line: "Bradshaw football" is Bradshaw. */ sport?: string }
const ROOKIE = /(?:^|\s)(rated rookie|rookie card|rookie|x?rc)(?=\s|$)(?!\s+(?:cup|ticket|patch|autos?|autograph|gallery|year|of the year|sensations?|debut|materials?|premieres?))/i;
/**
 * The same line as the fields of a card: a sports card's maker and set, and "rookie", come out of the name as well. One reading for the
 * quick table, a pasted list and the form. The name of a Pokemon set comes out in ./card.ts, which has the lists of sets.
 * `game`: it is no sports card, whatever else it says.
 */
export function readCard(text: string, max = LINE_MAX, game = false): TypedCard {
  const out: TypedCard = { ...readLine(text, max), variant: "" };
  const keep = (name: string) => { const n = flat(name.replace(/^[\s,;:-]+|[\s,;:-]+$/g, "")); if (n) out.name = n; return Boolean(n); };
  const rookie = ROOKIE.exec(out.name);
  if (rookie && keep(cut(out.name, rookie))) out.variant = /^rated/i.test(rookie[1]) ? "Rated Rookie" : "Rookie";
  const said = game || /\b(pok[e\u00e9]mon|pkmn|yu-?gi-?oh)\b/i.test(out.name) ? null : sportIn(out.name);
  if (said) { out.name = said.name; out.sport = said.sport; }
  // Magic Johnson played basketball.
  else if (/\b(pok[e\u00e9]mon|pkmn|yu-?gi-?oh|magic)\b/i.test(out.name)) return out;
  // "Luka Doncic Silver Prizm" is the silver one out of Prizm.
  const silver = /(?:^|\s)((?:silver|gold|red|blue|green|purple|orange|black) prizm)(?=\s|$)/i.exec(out.name);
  if (silver && keep(cut(out.name, silver))) { out.variant = [silver[1], out.variant].filter(Boolean).join(" "); out.set_name = "Prizm"; }
  // The year stood right before the name, or the line begins with it. "Frank Thomas 1990 leaf": behind a year Leaf made it. Pokemon LeafGreen is no Leaf.
  const leaf = !game && /(?:^|\s)(?:19|20)\d\d\s+leaf(?!\s+green\b)(?=[\s,]|$)/i.test(text) ? LEAF.exec(out.name) : null;
  const m = leaf ?? (out.year ? FIRST.exec(out.name) : null) ?? ANYWHERE.exec(out.name) ?? (out.name.split(" ").length > 2 ? LASTLY.exec(out.name) : null);
  if (m && keep(cut(out.name, m))) out.set_name = m[1] === m[1].toLowerCase() ? properLabel(m[1]) : m[1];
  return out;
}
const cut = (t: string, m: RegExpExecArray) => flat(`${t.slice(0, m.index)} ${t.slice(m.index + m[0].length)}`);
/** What stands under a card's name on the quick table: "1955 Topps #164 Rookie, 2 copies". */
export const lineAbout = (c: Pick<TypedCard, "year" | "set_name" | "card_number" | "variant" | "copies">) =>
  [[c.year, c.set_name, c.card_number && (c.card_number.includes("/") ? c.card_number : `#${c.card_number}`), c.variant].filter(Boolean).join(" "), (c.copies ?? 1) > 1 && `${c.copies} copies`].filter(Boolean).join(", ");
/** The line with the whole name, once somebody has tapped who it is. The rest stays as they typed it. */
export function withName(text: string, whole: string): string {
  const said = readCard(text).name.split(" ")[0], at = said ? text.toLowerCase().search(new RegExp(`(?<![a-z])${said.toLowerCase().replace(/[^a-z]/g, "")}(?![a-z])`)) : -1;
  return at < 0 ? text : `${text.slice(0, at)}${whole}${text.slice(at + said.length)}`.slice(0, LINE_MAX);
}
/** The words for a raw card that fit this line: nobody says "moderately played" of a card from 1957. */
export function conditionsFor(text: string): readonly string[] {
  const year = Number(YEAR.exec(text)?.[1]) || null;
  return (year ? year < 1990 && !/\b(pok[e\u00e9]mon|pkmn)\b/i.test(text) : /\b(topps|bowman|fleer|goudey|vintage)\b/i.test(text)) ? VINTAGE_CONDITIONS : LINE_CONDITIONS;
}
/** Somebody has said what shape it is in. */
export const isGradedLine = (l: Pick<CardLine, "grade" | "condition">) => Boolean(l.grade || l.condition);
/** A line of "I bought it" (src/components/offered). It goes the way of the quick table's, and its key says that it is none of its first cards. */
export const BOUGHT = "b-";
export const isBought = (l: { key: string }) => l.key.startsWith(BOUGHT);
