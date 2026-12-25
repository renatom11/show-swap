// The organizer's paper list, one table on a line: "17 Dot's Cards", "A4, A5 – Big Al's", "Dot's Cards, 17", or the columns of a spreadsheet. What it
// says and which of its lines a vendor on ShowSwap stands for. Only words here: who may read it is asked in src/lib/data/paper-list.ts.
import { tablesOf } from "@/lib/booths";
import { boothIndex, isNoBooth, matchBooths } from "@/lib/floormap";

/** `booth`: every table of the line, "A4, A5". `name`: the shop first, then what else stood there: a person, "Not paid". `is`: the vendor it is (show_vendors.id), said by the organizer or by its invitation. `code`: of that invitation. `used`: the account that joined with it, and `ok`: the organizer said that it is that vendor. `not`: the vendor they said it is not. */
export interface PaperLine { booth: string; name: string; is?: number; code?: string; used?: number; ok?: number; not?: number }
export interface OnSite { id: number; name: string; booth: string; cards: number; /** Whose account it is. */ user?: number; /** The organizer gave them the number they have now. */ moved?: boolean }
/** One line, and the vendor it stands for, if one has signed up. `by`: what told so. "booth" only for a line without a name. */
export interface Compared extends PaperLine { on: OnSite | null; by: "said" | "name" | "booth" | ""; sameBooth: boolean }
/** Signed up, and on no line for sure. `at`: whose number they have on the list. `like`: lines with their name, when there are several. */
export interface Extra extends OnSite { at: PaperLine | null; like: PaperLine[] }

const ONE = "(?:[a-z]{1,3}-?)?\\d{1,4}[a-z]?";
const WORD = "(?:(?:tables?|booths?|no\\.?|nr\\.?|#)\\s*)*";
/** What can follow a number that is a booth: not "2nd Street", "17's", "1.5" or "2-Guys". */
const END = "(?![\\p{L}\\d'’]|-(?![a-z]{1,3}-?\\d)\\p{L}|\\.\\d)";
const FIRST = new RegExp(`^${WORD}(${ONE})${END}`, "iu");
const NEXT = new RegExp(`^(\\s*)(,|&|\\+|/|-|(?<=\\s)and(?=\\s))(\\s*)(${ONE})${END}`, "iu");
/** After it comes the next thing, and not the rest of a name: "17, 3 Brothers Cards" is at 17. */
const CLEAN = /^\s*(?:$|[,:&+/-]|and\s)/i;
const LAST = new RegExp(`(?:[,:]\\s*${WORD}|\\s-\\s+${WORD}|\\s(?:tables?|booths?|no\\.?|#)\\s*)(${ONE}(?:\\s*(?:[,&+/-]|\\sand\\s)\\s*${ONE})*)[\\s,]*$`, "iu");
const HEADING = /^[^\d]*\b(?:booths?|tables?|number|no|nr)\b[^\d]*\b(?:names?|vendors?|dealers?|business|company|shop)\b[^\d]*$|^[^\d]*\b(?:names?|vendors?|dealers?|business|company|shop)\b[^\d]*\b(?:booths?|tables?|number|no|nr)\b[^\d]*$/i;
/** Nobody on the list was asked, so what reaches them at home is not kept, also when it is pasted along. */
const REACH = /[^\s,<>()]+@[^\s,<>()]+|\+?\(?\d(?:[\s().-]*\d){6,}/g;
/** Seven digits are a phone number and not a booth. */
const PHONE = /^\W*\d(?:[\s().-]*\d){6,}/;

/** The booths a line begins with, and what comes after them. Null when it begins with none. */
function leading(line: string): { booth: string; rest: string } | null {
  const m = PHONE.test(line) ? null : FIRST.exec(line);
  if (!m) return null;
  let booth = m[1], rest = line.slice(m[0].length), last = m[1];
  for (let n; (n = NEXT.exec(rest)) && !PHONE.test(rest.slice(n[1].length + n[2].length)); last = n[4], rest = rest.slice(n[0].length)) {
    const [, before, sep, , next] = n, after = rest.slice(n[0].length), [a, b] = [last, next].map((x) => /^(\D*)(\d+)/.exec(x.toUpperCase())!);
    // "12-13" and "12 & 13" are said to belong together. "A4, A5 Big Al's" goes on in one row, and "A4, A1 Sports" does not. Anything else only when it is clearly no part of a name.
    if (!((!before && !n[3] && sep !== ",") || /[&+/a]/i.test(sep) || (a[1] !== "" && a[1] === b[1] && Number(b[2]) > Number(a[2])) || (sep === "," && CLEAN.test(after)))) break;
    booth += (sep === "," ? ", " : sep.length > 1 ? "&" : sep) + next;
  }
  return { booth: booth.toUpperCase(), rest };
}
const flat = (s: string) => s.replace(/[–—]/g, "-").replace(/\s+/g, " ").trim();
/** All of it is booths: "A4, A5", "O5–O7", "Table 12". "" for anything else. */
const onlyBooths = (cell: string) => { const l = leading(flat(cell)); return l && !l.rest.trim() ? l.booth : ""; };
const nameOf = (s: string) => s.replace(REACH, "").replace(/[<(]\s*[)>]/g, "").replace(/\s+/g, " ").replace(/(?:\s*,)+/g, ",").replace(/^[\s,:.)–-]+|[\s,:–-]+$/g, "");

/** The columns of a spreadsheet. Null for a line that somebody typed. `table`: the lines before it were columns. */
function cellsOf(raw: string, table: boolean): string[] | null {
  const by = raw.includes("\t") ? "\t" : raw.includes(";") ? ";" : table || /^\s*"|,\s*"/.test(raw) ? "," : "";
  if (!by) return null;
  const cells: string[] = [];
  let cell = "", quoted = false;
  for (const c of raw) {
    if (c === '"') quoted = !quoted;
    else if (c === by && !quoted) { cells.push(cell); cell = ""; }
    else cell += c;
  }
  return [...cells, cell].map((x) => x.trim());
}
const BOOTH_CELL = /\b(?:booths?|tables?|number|no|nr)\b/i, SHOP_CELL = /\b(?:business|company|shop|store|vendors?|dealers?)\b/i, PERSON_CELL = /\b(?:contact|first|last|person|owner|phone|email|mail)\b/i;

export function readPaper(text: string): PaperLine[] {
  const lines: PaperLine[] = [];
  let head: { booth: number; shop: number; comma: boolean; wide: number } | null = null;
  text.split(/\r\n?|\n/).forEach((raw, i) => {
    if (!raw.replace(/[",;\s]/g, "")) return;
    if (!lines.length && i < 3 && HEADING.test(raw.replace(/[\t;,"]/g, " "))) {
      const comma = !/[\t;]/.test(raw), cells = cellsOf(raw, true)!, booth = cells.findIndex((c) => BOOTH_CELL.test(c));
      const shop = [(c: string) => SHOP_CELL.test(c) && !PERSON_CELL.test(c), (c: string) => /\bnames?\b/i.test(c) && !PERSON_CELL.test(c)].map((is) => cells.findIndex((c, k) => k !== booth && is(c))).find((k) => k >= 0) ?? -1;
      if (cells.length > 1) head = { booth, shop, comma, wide: cells.length };
      return;
    }
    const cells = cellsOf(raw, head?.comma ?? false);
    let booth = "", name = "";
    if (cells && cells.length > 1) {
      const at = head && head.booth >= 0 ? head.booth : cells.findIndex((c) => onlyBooths(c));
      booth = at >= 0 ? onlyBooths(cells[at] ?? "") : "";
      // "A4, A5, Big Al's" under "Booth, Name", without the quotes a spreadsheet puts there.
      while (booth && head?.comma && cells.length > head.wide && onlyBooths(cells[at + 1])) booth += `, ${onlyBooths(cells.splice(at + 1, 1)[0])}`;
      // The shop comes first, whatever the order of the columns: it is what an invitation says. Without one, a person's name stands in brackets, where no invitation reads it.
      const shop = head && head.shop >= 0 ? head.shop : at === 0 || (at < 0 && !cells[0]) ? 1 : 0, rest = cells.filter((c, k) => k !== at && k !== shop && c).map(nameOf).filter(Boolean);
      name = [cells[shop] || (rest.length && at !== shop ? `(${rest.shift()})` : ""), ...rest].filter(Boolean).join(", ");
      if (at < 0 && !booth && !/^[\s"]*[\t;,]/.test(raw)) { const l = leading(flat(name)); if (l) [booth, name] = [l.booth, l.rest]; }
    } else {
      const none = /^\s*"?\s*,/.test(raw), line = raw.replace(/"/g, "").replace(/\s+/g, " ").trim().replace(/^[,•*\s-]+/, ""), dashed = flat(line);
      const first = none ? null : leading(dashed), last = none || first ? null : LAST.exec(dashed);
      if (first) booth = first.booth;
      else if (last && !PHONE.test(last[1])) booth = onlyBooths(last[1]);
      name = first ? line.slice(line.length - first.rest.length) : booth && last ? line.slice(0, last.index) : line;
    }
    name = nameOf(name);
    if (booth || name) lines.push({ booth, name });
  });
  return lines;
}
/** As it stands in the field when it is opened again. readPaper reads it back as the same lines: with a tab, as columns, where a comma would not do ("A4" and "A5 Sports"). */
export const writePaper = (lines: readonly PaperLine[]): string => lines.map((l) => {
  const plain = [l.booth, l.name].filter(Boolean).join(", "), [read] = readPaper(plain);
  return !read || (read.booth === l.booth && read.name === l.name) ? plain : `${l.booth}\t${l.name}`;
}).join("\n");

/** The shop on a line, and nothing of the person, of who has paid or of any other note: all that an invitation may say. */
export function shopOn(l: PaperLine): string {
  const first = l.name.split(/[,;/(]|\s[-–—:]\s/)[0].replace(/\s*\b(?:(?:half|not|un|has|hasn[’']t|part(?:ly)?)[ -]?)*(?:paid|owes|owing|pays|deposit)\b.*$/i, "").trim();
  return first.slice(0, 60).trim();
}
/** A field for a booth number holds this many characters. */
const FIELD = 20;
/** The tables of a line as they fit in there: "A9, A10, A11", or "A9-A13". */
export function shortBooth(booth: string): string {
  if (booth.length <= FIELD) return booth;
  const all = tablesOf(booth), run = all.length ? `${all[0]}-${all[all.length - 1]}` : "";
  if (run && tablesOf(run).join() === all.join()) return run;
  const tight = booth.replace(/\s+/g, "");
  return tight.length <= FIELD ? tight : tight.slice(0, FIELD + 1).replace(/[^\p{L}\d][^,&+/-]*$/u, "");
}
/** Where a line's own invitation leads: the short way in, which reads the booth and the shop from the list by this code. Nothing of the list stands in the address. */
export const inviteTo = (url: string, l: PaperLine): string => (l.code ? `${url}?i=${l.code}` : url);
/** The booth of an older link (`?booth=`), when it is one, for the field. */
export const boothIn = (typed: string): string => { const [l] = readPaper(`${typed}\t`); return l && !l.name ? shortBooth(l.booth) : ""; };
/** "Booth S6, Slab City Hobby. Is that you?" "" when the line says neither. */
export function isThatYou(booth: string, shop: string): string {
  const said = [booth && `${tablesOf(booth).length ? "Booths" : "Booth"} ${booth}`, shop].filter(Boolean).join(", ");
  return said && `${said}${/[.!?]$/.test(said) ? "" : "."} Is that you?`;
}

const plain = (s: string) => ` ${s.normalize("NFKD").replace(/[\u0300-\u036f'’.]/g, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;
/** The field above the list: the words as they stand next to each other, "not paid", or a booth, also one inside "O5-O7". */
export function finds(l: PaperLine, typed: string): boolean {
  const q = plain(typed).trimEnd();
  return !q.trim() || plain(`${l.booth} ${l.name}`).includes(q) || (/\d/.test(q) && sameBooth(l.booth, typed));
}

/** Somebody joined with the invitation of this line under a name that is not on it, and the organizer has not said yet who that is. */
export const asksWho = (l: PaperLine, joinedAs: string): boolean =>
  Boolean(l.used) && !l.ok && shopOn(l) !== "" && ![shopOn(l), l.name, ...l.name.split(/[,/()]/)].some((n) => sameName(n, joinedAs));

/** Words that half the hall has in its name. */
const COMMON = new Set("the and of a an card cards sportscards trading collectibles collectables collectible sports shop store llc inc co".split(" "));
const wordsOf = (s: string) => s.normalize("NFKD").replace(/[\u0300-\u036f'’.]/g, "").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
/** A line may hold the shop and the person: "Dot's Cards, Dot Kowalski". */
const namesOf = (l: PaperLine) => [l.name, ...l.name.split(/[,/()]/)].map((n) => wordsOf(n)).filter((w) => w.length);
const telling = (words: readonly string[]) => words.filter((w) => !COMMON.has(w));
const within = (small: readonly string[], big: readonly string[]) => small.join("").length >= 3 && small.every((w) => big.includes(w));

/** `own`: the keys a booth field is known by. `asks`: every key it can mean, so also each number inside a range. */
interface Spot { own: Set<string>; asks: Set<string> }
function spotOf(booth: string): Spot {
  const asks = new Set<string>();
  if (isNoBooth(booth)) return { own: new Set(), asks };
  matchBooths(booth, { get: (key: string) => void asks.add(key) } as unknown as ReturnType<typeof boothIndex>);
  return { own: new Set(boothIndex([booth, ...tablesOf(booth)]).keys()), asks };
}
const meet = (a: Set<string>, b: Set<string>) => [...a].some((k) => b.has(k));
const sameSpot = (a: Spot, b: Spot) => meet(a.own, b.asks) || meet(b.own, a.asks);
/** The same table, or one of several that both name. */
export const sameBooth = (a: string, b: string): boolean => sameSpot(spotOf(a), spotOf(b));

/** For each line the other lines at its table, or at one of its tables. */
export function twiceOn(lines: readonly PaperLine[]): number[][] {
  const at = lines.map((l) => spotOf(l.booth)), by = new Map<string, number[]>();
  at.forEach((s, i) => { for (const k of s.own) by.set(k, [...(by.get(k) ?? []), i]); });
  const near = lines.map(() => new Set<number>());
  at.forEach((s, i) => { for (const k of s.asks) for (const j of by.get(k) ?? []) if (j !== i) { near[i].add(j); near[j].add(i); } });
  return near.map((s) => [...s].sort((a, b) => a - b));
}
/** Whose line it is, for a sentence. */
export const lineOf = (l: PaperLine): string => shopOn(l) || (l.name ? l.name.slice(0, 60) : l.booth ? `the line ${l.booth}` : "a line without a name");

/**
 * One vendor stands for one line at most. What the organizer said comes first, then booth and name together, then the name alone, when only that
 * vendor and only that line have it. The whole name goes before a part of it ("Dot" and "Dot Kowalski"). A number alone says who it is only on a
 * line without a name: whoever has a number that is somebody else's on the list is no line of it, and `extra` says whose number it is.
 */
export function comparePaper(lines: readonly PaperLine[], vendors: readonly OnSite[]): { lines: Compared[]; extra: Extra[] } {
  const said = lines.map((l) => { const names = namesOf(l); return { whole: new Set(names.map((w) => w.join(""))), parts: names.map(telling).filter((w) => w.length) }; });
  const known = vendors.map((v) => { const words = wordsOf(v.name); return { v, whole: words.join(""), part: telling(words) }; });
  type Known = (typeof known)[number];
  const found = new Map<number, { v: OnSite; by: "said" | "name" | "booth" }>(), used = new Set<number>(), like = new Map<number, number[]>();
  const put = (i: number, v: OnSite, by: "said" | "name" | "booth") => { if (!found.has(i) && !used.has(v.id)) { found.set(i, { v, by }); used.add(v.id); } };
  const whole = (i: number, k: Known) => lines[i].not !== k.v.id && said[i].whole.has(k.whole);
  const part = (i: number, k: Known) => lines[i].not !== k.v.id && said[i].parts.some((w) => within(w, k.part) || (k.part.length > 0 && within(k.part, w)));
  const own = new Map<string, number[]>(), asks = new Map<string, number[]>(), add = (to: Map<string, number[]>, key: string, i: number) => void (to.get(key)?.push(i) ?? to.set(key, [i]));
  lines.forEach((l, i) => { const at = spotOf(l.booth); for (const k of at.own) add(own, k, i); for (const k of at.asks) add(asks, k, i); });
  const near = new Map(known.map((k) => { const at = spotOf(k.v.booth); return [k.v.id, new Set([...[...at.asks].flatMap((x) => own.get(x) ?? []), ...[...at.own].flatMap((x) => asks.get(x) ?? [])].sort((a, b) => a - b))]; }));
  lines.forEach((l, i) => { const v = l.is ? vendors.find((x) => x.id === l.is) : undefined; if (v) put(i, v, "said"); });
  for (const fits of [whole, part]) for (const k of known) for (const i of near.get(k.v.id)!) if (fits(i, k)) put(i, k.v, "name");
  for (const fits of [whole, part]) {
    const free = known.filter((k) => !used.has(k.v.id) && !like.has(k.v.id)), of = free.map((k) => lines.flatMap((_, i) => (!found.has(i) && fits(i, k) ? [i] : [])));
    free.forEach((k, n) => {
      const [i] = of[n];
      if (of[n].length === 1 && of.filter((o) => o.includes(i)).length === 1) put(i, k.v, "name");
      else if (of[n].length) like.set(k.v.id, of[n]);
    });
  }
  for (const k of known) for (const i of near.get(k.v.id)!) if (!lines[i].name && lines[i].not !== k.v.id) put(i, k.v, "booth");
  const out = lines.map((l, i): Compared => { const f = found.get(i); return { ...l, on: f?.v ?? null, by: f?.by ?? "", sameBooth: f !== undefined && near.get(f.v.id)!.has(i) }; });
  return { lines: out, extra: vendors.filter((v) => !used.has(v.id)).map((v) => { const at = [...near.get(v.id)!].find((i) => !found.has(i)); return { ...v, at: at === undefined ? null : lines[at], like: (like.get(v.id) ?? []).filter((i) => !found.has(i)).map((i) => lines[i]) }; }) };
}
export const sameName = (a: string, b: string): boolean => wordsOf(a).join("") === wordsOf(b).join("");
