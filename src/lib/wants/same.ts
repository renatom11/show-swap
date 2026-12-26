// Which lines of a want list are the same card: "Counterspell (MMQ)" and "Counterspell MMQ 69", "Nami OP01-016" and "op01016". For lines with copies,
// where two of them are one want for more ("2 Thoughtseize" and "1 Thoughtseize" in the sideboard). Only what the words say for certain: a line for a
// certain printing beside one for any is "near", and stays a want of its own until somebody says otherwise. Pure: the paste page and the data layer
// ask the same.
import { normalizeText } from "@/lib/db/text";
import { FLAG, codeIn, withoutOne } from "@/lib/search/deck";
import { tokenize } from "@/lib/search/match";
import { codeAt } from "@/lib/search/meaning";
import { speciesNames } from "@/lib/search/names";

interface Said { line: string; name: string; /** Of the set, or of this very card where `alone`. */ code: string; number: string; alone: boolean; foil: boolean }
const known = new Map<string, Said>();
function read(query: string): Said {
  const had = known.get(query);
  if (had) return had;
  const whole = withoutOne(query), text = whole.replace(FLAG, "").trim(), line = normalizeText(whole), foil = text !== whole.trim(), set = codeIn(text);
  let said: Said = { line, name: normalizeText(text), code: "", number: "", alone: false, foil };
  if (set) said = { ...said, name: normalizeText(set.name), code: set.code.toLowerCase(), number: normalizeText(set.number).replace(/^0+(?=\d)/, "") };
  else {
    const words = tokenize(text), at = words.findIndex((_, i) => codeAt(words.slice(i))), one = at < 0 ? null : codeAt(words.slice(at));
    if (one) said = { ...said, name: [...words.slice(0, at), ...words.slice(at + one.typed.length)].join(" "), code: one.typed.join(""), alone: true };
  }
  if (known.size > 2000) known.clear();
  known.set(query, said);
  return said;
}
export type Alike = "" | "same" | "near";
/** What two lines have to do with each other. */
export function alike(one: string, other: string): Alike {
  const a = read(one), b = read(other);
  if (a.line === b.line) return "same";
  const named = a.name === b.name, foil = a.foil === b.foil;
  if (a.alone && b.alone) {
    if (a.code !== b.code) return "";
    return foil && (named || !a.name || !b.name) ? "same" : "near";
  }
  if (!named || !a.name) return "";
  // Another set, or another number in it, is another card.
  if (a.code && b.code && (a.code !== b.code || (a.number && b.number && a.number !== b.number))) return "";
  // A Pokemon has several numbers in one set.
  const sure = a.code === b.code && (a.number === b.number || !tokenize(a.name).some((t) => speciesNames().includes(t)));
  return sure && foil ? "same" : "near";
}

export interface Wanted { query: string; /** For whom. */ note: string; form: string; min_grade?: number | null; show_id?: number | null; copies: number }
/** The one of these that a line is, or stands close to. `other`: close because of slabs, a grade or one show, and not because of the printing. */
export function besideOf<W extends Wanted>(line: Omit<Wanted, "copies">, list: readonly W[]): { is: "same" | "near"; want: W; other?: true } | null {
  const near: { is: "near"; want: W; other?: true }[] = [], same: W[] = [];
  for (const want of list) {
    const is = want.note.trim().toLowerCase() === line.note.trim().toLowerCase() ? alike(line.query, want.query) : "";
    if (!is) continue;
    if (want.form !== line.form || (want.min_grade ?? null) !== (line.min_grade ?? null) || (want.show_id ?? null) !== (line.show_id ?? null)) near.push({ is: "near", want, other: true });
    else if (is === "near") near.push({ is, want });
    else if (read(want.query).line === read(line.query).line) return { is, want };
    else same.push(want);
  }
  // "(2X2)" beside "(2X2) 48" and "(2X2) 365" can be either.
  if (new Set(same.map((w) => read(w.query).number).filter(Boolean)).size > 1) return { is: "near", want: same[0] };
  if (same.length) return { is: "same", want: same.reduce((a, b) => (b.copies > a.copies ? b : a)) };
  return near.find((n) => !n.other) ?? near[0] ?? null;
}
/** The words that say more: "(MMQ) 69" of "(MMQ)" and "(MMQ) 69". */
export const fuller = (a: string, b: string): string => { const [x, y] = [read(a), read(b)]; return Number(y.code !== "") + Number(y.number !== "") + Number(y.name !== "") > Number(x.code !== "") + Number(x.number !== "") + Number(x.name !== "") ? b : a; };
/** How many are needed once a line is on the list again. `got`: bought already, so the same list pasted a second time does not ask for those anew. "new": what this list says is right, and with 0 the want goes off the list. */
export type Again = "add" | "higher" | "new";
export const MOST_COPIES = 99;
export const copiesAfter = (again: Again, has: number, line: number, got = 0): number => Math.min(MOST_COPIES, again === "new" ? Math.max(0, line - got) : again === "add" ? has + line : Math.max(has, line - got));
