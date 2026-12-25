import { plainText } from "@/lib/plain-text";
import { LABEL, conditionCode } from "@/lib/shape";
import type { Intent } from "@/lib/types";

// Value-level parsing shared by every importer. Pure functions, safe on server or client.

/** Trim, unwrap Excel's ="00123" text guard, and turn "no value" placeholders into "". */
export function clean(value: unknown): string {
  let s = value == null ? "" : plainText(String(value).slice(0, 10_000)).replace(/\u00a0/g, " ").trim();
  const guarded = /^="(.*)"$/.exec(s);
  if (guarded) s = guarded[1].trim();
  // The ' that keeps a spreadsheet app from running a text as a formula (ours: src/lib/data/cards-csv.ts).
  if (/^'[=+\-@]/.test(s)) s = s.slice(1);
  return /^(n\/a|null|undefined|-+|—)$/i.test(s) ? "" : s;
}

/** One number as written in a price, or null when its separators make no sense or could mean two amounts. */
function parseAmount(s: string): number | null {
  if (/^\d+$/.test(s)) return Number(s);
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) return Number(s.replace(/,/g, "")); // 1,234.50
  if (/^\d{1,3}((\.\d{3})+,\d{1,2}|(\.\d{3}){2,})$/.test(s)) return Number(s.replace(/\./g, "").replace(",", ".")); // 1.234,50
  if (/^\d*,\d{1,2}$/.test(s)) return Number(s.replace(",", ".")); // 12,5
  if (/^[1-9]\d{0,2}\.\d{3}$/.test(s)) return null; // 1.234 is $1.23 or 1,234 euros: a thousandfold guess
  return /^\d*\.\d+$/.test(s) ? Number(s) : null;
}

/**
 * "$1,234.50" -> 123450, "1.2k" -> 120000. Null means "no price": blank, zero, negative (also accounting style,
 * "(20.00)"), unreadable, or more than one number ("$45-50", "2 for $5"). No price beats a wrong one.
 */
export function parseMoney(value: string): number | null {
  if (value.length > 100) return null; // prose, not a price; also keeps the patterns below cheap
  const s = clean(value
    .replace(/(\d)[\u00a0\u202f\u2009'’](?=\d{3}(?!\d))/g, "$1")) // 1'234.50, or no-break spaces between thousands
    .replace(/(\d) (?=\d{3}(?: \d{3})*,\d{2}(?!\d))/g, "$1"); // 1 234,50
  // A leading "." is a decimal point in "$.50" but not in "Rs.500".
  const numbers = [...s.matchAll(/(?:(?<![\p{L}\d])[.,])?\d(?:[\d.,]*\d)?/gu)];
  if (numbers.length !== 1) return null;
  const [text] = numbers[0];
  const before = s.slice(0, numbers[0].index).slice(-12);
  const after = s.slice(numbers[0].index + text.length, numbers[0].index + text.length + 12);
  if (/[-−–(]\s*(\p{Sc}|[a-z]{3})?\s*$/iu.test(before) || /^\s*%/.test(after)) return null;
  const amount = parseAmount(text);
  if (amount === null) return null;
  const unit = /^\s*(k|m|mil|thousand|grand|million|¢)(?=usd|cad|aud|eur|gbp|[^\p{L}]|$)/iu.exec(after)?.[1].toLowerCase() ?? "";
  const scale = unit === "¢" ? 0.01 : /^(k|thousand|grand)$/.test(unit) ? 1e3 : unit ? 1e6 : 1;
  const cents = Math.round(amount * scale * 100);
  return Number.isSafeInteger(cents) && cents > 0 ? cents : null;
}

/** "2", "x2", "2.0" -> 2. Blank -> 1. Unreadable -> null. */
export function parseQuantity(value: string): number | null {
  const s = clean(value);
  if (!s) return 1;
  const m = /^x?\s*(-?\d+)(?:\.0+)?\s*x?$/i.exec(s.replace(/,/g, ""));
  return m ? Number(m[1]) : null;
}

/** First plausible card year in the text: "2018-19 Prizm" -> 2018. */
export function parseYear(value: string): number | null {
  const m = /(?<!\d)(18[89]\d|19\d\d|20\d\d)(?!\d)/.exec(value);
  const year = m ? Number(m[1]) : null;
  return year !== null && year <= new Date().getFullYear() + 1 ? year : null;
}

/** What stands in a column of years: also "'89", "89", "1989.0" and "96-97". `lone`: "4" is 2004, where a spreadsheet app dropped the 0 of "04". A two-digit year that would be in the future is of the last century. */
export function yearIn(cell: string, lone: boolean): number | null {
  const [, short, to] = (cell.length < 13 && /^['’‘`´]?\s?(\d\d?)['’]?(?:\s?[-–/]\s?['’]?(\d\d))?$/.exec(cell)) || [];
  if (!short || (to ? Number(to) !== (Number(short) + 1) % 100 : short.length === 1 && !lone)) return parseYear(cell); // "12/64" is a card
  const n = Number(short);
  return n + (n <= (new Date().getFullYear() + 1) % 100 ? 2000 : 1900);
}
/** Nobody knows the year, or nobody said: that is no year we failed to read. */
export const noYear = (cell: string) => /^(\W*|0+|no|none|unknown|unk|tbd|no year)$/i.test(cell);

const SECTION = /^(pok[eé]mon|football|baseball|basketball|hockey|soccer|sports?|non|magic|mtg|yu|gi|oh|yugioh|one|piece|lorcana|digimon|wrestling|wwe|ufc|golf|racing|nascar|tcg|cards?|stuff|junk|wax|commons?|stars?|rookies?|rcs?|inserts?|vintage|modern|misc|other|bulk|singles?|slabs?|graded|raw|new|old|and|(\d\d)?\d0s|\d0ies)$/i;
/** A line between the cards of a sheet, "*** BASEBALL 80s ***", "POKEMON", "BIN 12 STARTS HERE", "stuff from Lou". Only asked about a row that says nothing but this. */
export function isDivider(text: string): boolean {
  const words = text.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  return /^([*=_~#<>.•+|–—-])\1/.test(text) || /^(stuff|cards?|things|lot) from\s/i.test(text) || (words.length > 0 && words.every((w) => SECTION.test(w)) && !/^one$/i.test(words.join("")))
    || /^(start of |end of )?(bin|box|case|binder|shelf|drawer|row) ?#?(\d{1,4}[a-z]?|[a-z])( (starts?|begins?|ends?)( here)?)?\W*$/i.test(text);
}

const GRADERS: [RegExp, string][] = [
  [/\bPSA(?:\/DNA)?(?=\b|\d)/i, "PSA"], // "PSA10" too
  [/\b(?:BGS|Beckett)(?=\b|\d)/i, "BGS"],
  [/\bProfessional Sports Authenticator\b/i, "PSA"],
  [/\bCertified Guaranty Company\b/i, "CGC"],
  [/\b(BVG|BCCG|CGC|SGC|CSG|HGA|GMA|TAG|ACE|ARS|AGS|KSA|MNT|PCG|ISA)(?=\b|\d)/i, ""],
];
const UNGRADED = /^(raw|ungraded|not graded|none|no|no grade|0(\.0+)?)$/i;

function findGrader(text: string): string {
  for (const [re, name] of GRADERS) {
    const m = re.exec(text);
    if (m) return name || m[1].toUpperCase();
  }
  return "";
}

/** "PSA 10", "BGS 9.5", "PSA GEM MT 10", "CGC Pristine 10.0", "PSA Authentic", or a bare "10". */
export function parseGrade(gradeText: string, graderText = ""): { grader: string; grade: string } {
  const g = clean(gradeText);
  const co = clean(graderText);
  if (UNGRADED.test(co) || (UNGRADED.test(g) && !findGrader(co))) return { grader: "", grade: "" };
  // An unknown grading company in its own column is kept as written.
  const grader = findGrader(co) || findGrader(g) || co;
  const num = /(?<![\d.])(10|[1-9])(?:\.(5|0+))?(?![\d.])/.exec(g || co);
  if (num) return { grader, grade: num[1] + (num[2] === "5" ? ".5" : "") };
  if (grader && /\bauth(entic|entication)?\b|\baltered\b/i.test(g || co)) return { grader, grade: "Authentic" };
  return { grader, grade: "" };
}

const CERT_SAID = /(?:\b(?:cert(?:ificate|ification)?|slab|serial|psa|bgs|cgc|sgc|beckett)\b[\s:#.]*(?:(?:no|num|number)\b[\s:#.]*)?|#\s?)(\d{7,10})(?!\d)/gi;
/**
 * The cert number in a note about a slab, for apps that have no column for one: "cert 45880177", "CGC 4022187003", "same slab 48213377",
 * or nothing but the number. "" when there is none, or when two are named. `rest` is what else the note says.
 */
export function certInNote(note: string): { cert: string; rest: string } {
  const text = note.length > 300 ? "" : note.trim();
  if (/^\d{7,10}$/.test(text) && !/^20\d\d(0[1-9]|1[0-2])([0-2]\d|3[01])$/.test(text)) return { cert: text, rest: "" }; // 20261224 is a day
  const found = [...text.matchAll(CERT_SAID)];
  if (new Set(found.map((m) => m[1])).size !== 1) return { cert: "", rest: note };
  return { cert: found[0][1], rest: found[0][0].length === text.length ? "" : note };
}

/** "PSA 8 (OC)", "PSA 7 MK": a grade with a flaw named beside it, which is worth less than the plain grade. "" when there is none. */
export function gradeQualifier(gradeText: string): string {
  return /(?:^|[\d\s(])(OC|ST|PD|OF|MK|MC|Q)\)?\s*$/.exec(clean(gradeText))?.[1] ?? "";
}

const TITLE_GRADE = new RegExp(`\\b(PSA|BGS|BVG|CGC|SGC|CSG)\\s*(?:${LABEL}\\+?\\s+)?(10|[1-9](?:\\.5)?)(?![\\d.])`, "i");
/** Finds "PSA 10" or "PSA VG-EX 4" inside a full card title. Strict, so "Ace 10" style names don't match. */
export function gradeFromTitle(title: string): { grader: string; grade: string } {
  const m = TITLE_GRADE.exec(title);
  return m ? { grader: m[1].toUpperCase(), grade: m[2] } : { grader: "", grade: "" };
}

const CONDITIONS: Record<string, string> = {
  "mint": "M", "near mint": "NM", "near mint/mint": "NM", "lightly played": "LP", "light played": "LP",
  "moderately played": "MP", "heavily played": "HP", "damaged": "DMG", "dmg": "DMG", "excellent": "EX",
  "normal wear": "", // PriceCharting writes it on every card
};
export function parseCondition(value: string): string {
  const s = clean(value).replace(/_/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2"); // ManaBox: near_mint. Dragon Shield: NearMint
  if (UNGRADED.test(s)) return "";
  // One way to write "vg-ex" and "EX/MT". Words such as "Very Good" stay as the file has them: the key of a card is made of its condition.
  return CONDITIONS[s.toLowerCase()] ?? (/^(m|nm|lp|mp|hp|ex|vg|gd|fr|pr)\+?$/i.test(s) ? s.toUpperCase() : /^(vg)[-/ ](ex)$|^(ex)[-/ ](mt)$/i.test(s) ? s.toUpperCase().replace(/[/ ]/, "-") : s);
}

/** "NM", "LP", "Near Mint", "Raw NM": what somebody writes under "Grade" for a card in no slab. "" when it is no condition we know. */
export function rawCondition(gradeText: string): string {
  const s = clean(gradeText).replace(/^(raw|ungraded)[\s:,/-]+/i, "");
  return conditionCode(s) ? parseCondition(s.replace(/\+$/, "")) : "";
}

export function parseCategory(value: string): string {
  const s = clean(value);
  if (/^pok[eé]mon( tcg)?$/i.test(s)) return "Pokemon";
  if (/^(mtg|magic|magic: the gathering)$/i.test(s)) return "Magic";
  return s;
}

/** Intent from a status word or a collection called e.g. "PC". Whole-value matches only. */
export function parseIntent(value: string): Intent | undefined {
  const s = clean(value).toLowerCase().replace(/[^a-z]+/g, " ").trim();
  if (/^(pc|personal|personal collection|my pc|nfs|not for sale|keep|keeper|keepers)$/.test(s)) return "pc";
  if (/^(for )?(sale|sell) (or |and )?(for )?trade$|^(for )?trade (or |and )?(for )?(sale|sell)$|^fs ft$/.test(s)) return "sale_or_trade";
  if (/^(for )?(sale|sell)$|^fs$|^listed$/.test(s)) return "for_sale";
  if (/^(for )?trades?$|^ft$|^trade only$/.test(s)) return "for_trade";
  return undefined;
}

/** true / false for yes-no cells, undefined when blank or something else. */
export function parseBool(value: string): boolean | undefined {
  const s = clean(value);
  if (/^(true|yes|y|1|x|✓)$/i.test(s)) return true;
  if (/^(false|no|n|0)$/i.test(s)) return false;
  return undefined;
}

/** "paid $40", "cost me 12": a note that says what the vendor paid. Notes are public. */
export const tellsCost = (note: string) => /\b(paid|cost|bought (it )?(for|at)|basis|invested)\b.{0,40}\d/i.test(note);

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
/**
 * What a card number was before Excel read it as a date: the pairs (number, set total) it can have been, the likely one first.
 * "Jan-64" was 1/64 and "4-Feb" was 2/4 or 4/2 (or 4/102: the total may have lost its hundreds). Null for anything else; "MAR-12" in
 * capitals is a real number of a real card.
 */
export function datePairs(value: string): [number, number][] | null {
  let m = /^([A-Z][a-z]{2})-(\d\d)$/.exec(value);
  if (m) { const month = MONTHS.indexOf(m[1].toLowerCase()) + 1; return month ? [[month, Number(m[2])]] : null; }
  m = /^(\d{1,2})-([A-Z][a-z]{2})$/.exec(value);
  let day = 0, month = 0, year = 0;
  if (m) { day = Number(m[1]); month = MONTHS.indexOf(m[2].toLowerCase()) + 1; if (!month) return null; }
  else if ((m = /^(\d{4})-(\d\d)-(\d\d)(?:[T ].*)?$/.exec(value))) [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])];
  else if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value))) [month, day, year] = [Number(m[1]), Number(m[2]), Number(m[3])];
  else return null;
  if (year && year < 2000 && (day === 1 || month === 1)) return [[day === 1 ? month : day, year % 100]];
  if (month > 12) return [[day, month]];
  return day > 12 ? [[month, day]] : month <= day ? [[month, day], [day, month]] : [[day, month], [month, day]];
}

export function normalizeKeyPart(value: string): string {
  return value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[\s\p{P}]+/gu, " ").trim();
}

/** cyrb53: small, synchronous, stable everywhere. Not for security, only for matching. */
export function stableHash(text: string): string {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, "0");
}

/** "Mew ex 151" with the number 205/165: that is the set called 151. With another number, or none, the words stay as they are. Null: it is not said. */
export function set151(name: string, number: string): string | null {
  const m = /\/165$/.test(number) ? /(?:^|\s)(?:(?:sv|scarlet (?:& |and )?violet)[ :-]*)?151(?=\s|$)/i.exec(name) : null;
  return (m && `${name.slice(0, m.index)} ${name.slice(m.index + m[0].length)}`.replace(/\s+/g, " ").trim()) || null;
}

/** "1999 Pokemon Base Set Charizard #4 PSA 9" in a file that has nothing but titles: the number and the grade come out of the name. */
export function splitTitle(title: string): { name: string; number: string } {
  const number = /(?:^|\s)#\s?([a-z\d][a-z\d/-]*)|(?:^|\s)([a-z]{0,4}\d{1,3}\/[a-z]{0,4}\d{1,3})(?=\s|$)/i.exec(title);
  const { grader, grade } = gradeFromTitle(title);
  const name = title.replace(number?.[0] ?? "", " ")
    .replace(grader && grade ? TITLE_GRADE : "", " ")
    .replace(/^\s*(18[89]\d|19\d\d|20\d\d)(-\d\d(\d\d)?)?\s+(?=\S)/, " ").replace(/\s+/g, " ").trim();
  return { name: name || title, number: number?.[1] ?? number?.[2] ?? "" };
}
