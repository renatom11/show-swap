// "My money and prices": the numbers somebody was told out loud at the tables of a show, in their own words and for their own eyes. Vendors
// never set a price on ShowSwap, and this does not change that: it is the visitor's memory. It lives on the phone (src/components/told/kept.ts)
// and nowhere else. No code sends any of it: told.test.ts goes through the files that may touch it. Pure.
import { clockAt } from "@/lib/clock";
import { agoText } from "@/lib/ago";
import { formatMoney, todayIso } from "@/lib/format";
import { MAX_COPIES } from "@/lib/several";
import { plainText } from "@/lib/plain-text";
import type { CardLocation, ShowCardStatus } from "@/lib/types";

/** What they answered: a number, "make me an offer", or nothing. */
export type Said = "number" | "offer" | "none";

/** One copy at one table: what a number is written down for. Comes from the page, which knows it anyway. */
export interface Asked {
  /** show_card_id */
  id: number;
  /** The same for every copy of this printing, raw apart from slabs (keyOf in src/lib/best/round.ts). See keyFor(). */
  key: string;
  name: string;
  /** Set, number, printing. */
  line: string;
  /** Grade or condition: a PSA 9 and a raw copy are never shown as one thing. */
  label: string;
  /** The vendor's registration at this show. */
  v: number;
  vendor: string;
  booth: string;
  /** It goes together with others: how many in all. */
  lot?: number;
}
/** A copy as it is now, from what the page has loaded. */
export interface Copy { id: number; key: string; label: string; v: number; vendor: string; booth: string; status: ShowCardStatus; location: CardLocation; intent?: string; /** Of the card, to tell it from another one that was given its number. */ name?: string; /** Held for this person. */ yours?: boolean }

export interface Note extends Asked {
  /** Of the note. */
  n: string;
  said: Said;
  cents: number;
  mood: "" | "firm" | "might";
  /** Only when they take more than this one. */
  more: boolean;
  words: string;
  /** When they were told, in ms. */
  at: number;
  /** What the same table said before that. */
  was?: { said: Said; cents: number; at: number };
}
/** What a show knows of a want that is left. here: a table lists one to be had. look: only ones that are not for sale. home: only ones that stayed home. sold: only ones that are gone. none: no table lists one, and that says nothing about what lies there unlisted. */
export type LeftIs = "here" | "look" | "home" | "sold" | "none";
/** A table that lists it. `been`: they were there, or the show is over. */
export interface LeftAt { v: number; booth: string; been?: true }
/** One of their wants that a card is. `note`: for whom. `is`: missing where nobody looked. */
export interface Wanted { id: number; query: string; note: string; copies: number; is?: LeftIs; at?: LeftAt[] }
/** They sold what they had bought: how many in one go, and what for. */
export interface Sale {
  /** 0: not written down. */
  cents: number;
  n: number;
  at: number;
  /** Whose money it went to: "." of the show it was bought at, or the slug of the one that was open then. "": none, it only stands beside the purchase. */
  to: string;
}
/** At another show than this it was bought, and what it brought counts here. */
export interface Into { b: string; name: string; cents: number; n: number }
/** What one table took in one go, with something among it that they had bought: people sell in a stack, and get one amount for it. */
export interface Stack { /** The sale's own name, as in src/lib/sell/plan.ts. */ at: number; cents: number; copied?: number; /** Cards. */ n: number; names: string[]; /** Purchases of this show among them, by their tap. */ b?: string[] }
/** A card they bought. The account knows that they did (src/lib/data/bought.ts); what they paid is written down here and nowhere else. */
export interface Buy extends Asked {
  /** The tap that said so: the account has it under the same one. */
  b: string;
  /** 0: not written down. */
  cents: number;
  /** The amount as it was when they copied the list: it is somewhere else too. */
  copied?: number;
  /** Sold again since. */
  sold?: Sale[];
  copiedGot?: number;
  at: number;
  whom: string;
  /** The want it was for, and whether that is done with it. */
  want?: number;
  ends?: true;
  /** Several of it in one go: how many. The amount is for all of them. */
  n?: number;
  /** Where it is in My cards, once they have added it. */
  card?: number;
  /** The want would take another one just as well ("any Sylveon"), and nobody has said yet whether they still look. */
  any?: true;
}
export interface Book {
  show: string;
  tz: string;
  /** Last day of the show. */
  ends: string;
  notes: Note[];
  /** Of a card: the note whose table they want to go back to. */
  picks: Record<string, string>;
  /** Cards they are done with. */
  done: string[];
  /** The last one first. */
  bought: Buy[];
  /** What they came with, in cents. 0: they did not say. */
  brought: number;
  into: Into[];
  stacks: Stack[];
}

export const MAX_NOTES = 200, MAX_BUYS = 300;
export const MAX_WORDS = 80;
export const MAX_CENTS = 999_999_999;
export const emptyBook = (show = "", tz = "", ends = ""): Book => ({ show, tz, ends, notes: [], picks: {}, done: [], bought: [], brought: 0, into: [], stacks: [] });
/** A card with too little written on it to know its copies stands for itself. */
export const keyFor = (key: string | null, id: number, name: string): string => key ?? `=${id}:${name.trim().toLowerCase()}`;

// ---- Money ----

/** "1,200", "$1200", "12.50", "1.5k". In cents, or null for anything else. */
export function parseMoney(text: string): number | null {
  const m = /^(\d+|\d{1,3}(?:,\d{3})+)?(?:[.,](\d{1,2}))?\s*(k)?$/i.exec(text.replace(/[$\s]/g, ""));
  if (!m || (!m[1] && !m[2])) return null;
  const cents = Math.round((Number((m[1] ?? "0").replace(/,/g, "")) * 100 + Number((m[2] ?? "").padEnd(2, "0"))) * (m[3] ? 1000 : 1));
  return cents > 0 && cents <= MAX_CENTS ? cents : null;
}
/** What stands on the pad after a key: digits, one point, two places after it. `key`: a digit, "." or "<". */
export function press(typed: string, key: string): string {
  if (key === "<") return typed.slice(0, -1);
  if (key === ".") return typed.includes(".") ? typed : `${typed || "0"}.`;
  const [whole, part] = typed.split(".");
  if (part !== undefined) return part.length < 2 ? typed + key : typed;
  return whole === "0" ? key : whole.length < 7 ? typed + key : typed;
}
/** From a keyboard. */
export const pressAll = (text: string): string => [...text.replace(/[^\d.]/g, "")].reduce(press, "");
/** "1200" -> "1,200", so that a zero too many is seen. */
export function shown(typed: string): string {
  const [whole, part] = typed.split(".");
  return whole.replace(/\B(?=(\d{3})+$)/g, ",") + (part === undefined ? "" : `.${part}`);
}
export const typedFrom = (cents: number): string => (cents % 100 ? (cents / 100).toFixed(2) : String(cents / 100));

// ---- Words ----

export const saidWords = (n: Pick<Note, "said" | "cents">): string => (n.said === "number" ? formatMoney(n.cents) : n.said === "offer" ? "They ask what you would pay" : "They did not say");
/** "will not go lower, only if you buy more than one" */
export const termsOf = (n: Pick<Note, "mood" | "more" | "lot">): string =>
  [n.mood === "firm" ? "will not go lower" : n.mood === "might" ? "maybe lower" : "", n.more ? "only if you buy more than one" : "", n.lot ? `for the lot of ${n.lot}` : ""].filter(Boolean).join(", ");

const dayAt = (at: number, tz: string) => todayIso(new Date(at), tz || "UTC");
/** "3 hours ago" on the same day at the show, then "yesterday, 4:10 PM" and "Dec 21, 4:10 PM". */
export function heard(at: number, now: number, tz: string): string {
  const day = dayAt(at, tz), today = dayAt(now, tz);
  if (now <= at || day === today) return agoText(Math.max(0, now - at));
  const f = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-US", { timeZone: tz || "UTC", ...o }).format(at);
  const time = clockAt(at, tz || "UTC");
  const before = new Date(`${today}T12:00:00Z`);
  before.setUTCDate(before.getUTCDate() - 1);
  if (day === before.toISOString().slice(0, 10)) return `yesterday, ${time}`;
  return `${f({ month: "short", day: "numeric", ...(day.slice(0, 4) !== today.slice(0, 4) && { year: "numeric" }) })}, ${time}`;
}
const OLD_MS = 2 * 3600_000;
/** Told so long ago that it is better asked again. */
export const isOld = (at: number, now: number, tz: string): boolean => now - at > OLD_MS || (now > at && dayAt(at, tz) !== dayAt(now, tz));

// ---- What is written down ----

const plain = (v: unknown, max: number): string => (typeof v === "string" ? plainText(v).replace(/\s+/g, " ").trim().slice(0, max) : "");
export const cleanWords = (v: unknown): string => plain(v, MAX_WORDS);
const whole = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) > 0;
/** The end of time for a Date: past it nothing can be written as a day. */
const MAX_AT = 8.64e15, MAX_KEY = 600;
const moment = (v: unknown): v is number => whole(v) && v <= MAX_AT;
const zone = (v: unknown): string => { const tz = plain(v, 60); try { return tz && new Intl.DateTimeFormat("en-US", { timeZone: tz }) ? tz : ""; } catch { return ""; } };
const SAID: readonly unknown[] = ["number", "offer", "none"];

const cleanAsked = (r: Partial<Asked>): Asked => ({
  id: r.id!, key: r.key!, name: plain(r.name, 200), line: plain(r.line, 300), label: plain(r.label, 80), v: r.v!, vendor: plain(r.vendor, 120), booth: plain(r.booth, 40), ...(whole(r.lot) && { lot: r.lot }),
});
function cleanNote(x: unknown): Note | null {
  const r = x as Partial<Note> | null;
  if (!r || typeof r !== "object" || typeof r.n !== "string" || !r.n || r.n.length > 60 || !whole(r.id) || !whole(r.v) || !moment(r.at) || typeof r.key !== "string" || r.key.length > MAX_KEY || !SAID.includes(r.said)) return null;
  const amount = (o: { said?: unknown; cents?: unknown }) => o.said !== "number" || (whole(o.cents) && (o.cents as number) <= MAX_CENTS);
  if (!amount(r)) return null;
  const was = r.was && SAID.includes(r.was.said) && moment(r.was.at) && amount(r.was) ? { said: r.was.said, cents: Number(r.was.cents) || 0, at: r.was.at } : null;
  return {
    ...cleanAsked(r), n: r.n, said: r.said!, cents: r.said === "number" ? r.cents! : 0, mood: r.mood === "firm" || r.mood === "might" ? r.mood : "", more: r.more === true, words: cleanWords(r.words), at: r.at, ...(was && { was }),
  };
}
const MAX_SALES = 100;
const amountOf = (v: unknown): number => (whole(v) && v <= MAX_CENTS ? v : 0), countOf = (v: unknown): number => (whole(v) ? Math.min(v, MAX_COPIES) : 1);
const cleanSales = (x: unknown): Sale[] =>
  (Array.isArray(x) ? x.slice(0, MAX_SALES) : []).flatMap((s: Partial<Sale> | null) => (s && typeof s === "object" && moment(s.at) ? [{ cents: amountOf(s.cents), n: countOf(s.n), at: s.at, to: typeof s.to === "string" && /^(\.|[a-z0-9-]{1,200})$/.test(s.to) ? s.to : "" }] : []));
const cleanInto = (x: unknown): Into[] =>
  (Array.isArray(x) ? x.slice(0, MAX_BUYS) : []).flatMap((s: Partial<Into> | null) => (s && typeof s === "object" && typeof s.b === "string" && /^[a-z0-9]{12,40}$/.test(s.b) && amountOf(s.cents) ? [{ b: s.b, name: plain(s.name, 200), cents: s.cents!, n: countOf(s.n) }] : []));
const MAX_NAMES = 40;
const cleanStacks = (x: unknown): Stack[] =>
  (Array.isArray(x) ? x.slice(0, MAX_BUYS) : []).flatMap((s: Partial<Stack> | null) => (s && typeof s === "object" && moment(s.at) && Array.isArray(s.names) ? [{ at: s.at, cents: amountOf(s.cents), ...(whole(s.copied) && { copied: s.copied }), n: countOf(s.n), names: s.names.slice(0, MAX_NAMES).map((n) => plain(n, 200)).filter(Boolean), ...(Array.isArray(s.b) && s.b.length && { b: s.b.filter((x) => typeof x === "string" && x.length <= 60).slice(0, MAX_BUYS) }) }] : []));
function cleanBuy(x: unknown): Buy | null {
  const r = x as Partial<Buy> | null;
  if (!r || typeof r !== "object" || typeof r.b !== "string" || !/^[a-z0-9]{12,40}$/.test(r.b) || !whole(r.id) || !whole(r.v) || !moment(r.at) || typeof r.key !== "string" || r.key.length > MAX_KEY) return null;
  const sold = cleanSales(r.sold);
  return { ...cleanAsked(r), b: r.b, ...(sold.length && { sold }), ...(whole(r.copiedGot) && { copiedGot: r.copiedGot }), cents: whole(r.cents) && r.cents <= MAX_CENTS ? r.cents : 0, at: r.at, whom: plain(r.whom, 100), ...(whole(r.want) && { want: r.want }), ...(whole(r.copied) && { copied: r.copied }), ...(r.ends === true && { ends: true }), ...(whole(r.n) && r.n > 1 && { n: Math.min(r.n, MAX_COPIES) }), ...(whole(r.card) && r.card > 0 && { card: r.card }), ...(r.any === true && { any: true }) };
}
/** What the phone has, without anything that is not ours. */
export function cleanBook(x: unknown): Book | null {
  const b = x as Partial<Book> | null;
  if (!b || typeof b !== "object" || !Array.isArray(b.notes)) return null;
  const by = new Map<string, Note>();
  for (const x of b.notes) {
    const n = cleanNote(x);
    if (n && !by.has(n.n)) by.set(n.n, n);
    if (by.size === MAX_NOTES) break;
  }
  const notes = [...by.values()];
  const buys = new Map<string, Buy>();
  for (const x of Array.isArray(b.bought) ? b.bought.slice(0, MAX_BUYS) : []) { const y = cleanBuy(x); if (y && !buys.has(y.b)) buys.set(y.b, y); }
  const picks = Object.fromEntries(Object.entries(b.picks ?? {}).filter(([, n]) => by.has(n)));
  return { show: plain(b.show, 200), tz: zone(b.tz), ends: plain(b.ends, 10), notes, picks, done: Array.isArray(b.done) ? b.done.filter((k) => typeof k === "string" && notes.some((n) => n.key === k)) : [], bought: [...buys.values()], brought: amountOf(b.brought), into: cleanInto(b.into), stacks: cleanStacks(b.stacks) };
}
export type Answer = Pick<Note, "said" | "cents" | "mood" | "more" | "words">;

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
/** Written down for this very copy. The number of a card that has left can be given to another one later, so that alone is not enough. */
export const isFor = (n: Asked, a: Asked): boolean => n.id === a.id && n.v === a.v && (n.key === a.key || sameName(n.name, a.name));

/** A second number within this time is a slip of the thumb put right, not a change of mind. */
const SLIP_MS = 2 * 60_000;
/**
 * They were told something now. A table has one answer for a copy, and one more for "if I take more than one"; a new one takes its place and
 * remembers the last. Over the cap the oldest goes.
 */
export function tell(book: Book, asked: Asked, answer: Answer, n: string, at: number): Book {
  const old = book.notes.find((x) => isFor(x, asked) && x.more === answer.more);
  const changed = old && (old.said !== answer.said || old.cents !== answer.cents) ? (at - old.at > SLIP_MS ? { said: old.said, cents: old.cents, at: old.at } : old.was) : undefined;
  const note: Note = { ...asked, ...answer, words: cleanWords(answer.words), n: old?.n ?? n, at, ...(changed && { was: changed }) };
  const notes = [note, ...book.notes.filter((x) => x !== old)].sort((a, b) => b.at - a.at).slice(0, MAX_NOTES);
  // Somebody who asks again is not done with the card.
  return cleanBook({ ...book, notes, done: book.done.filter((k) => k !== asked.key) })!;
}
/** They wrote it down wrong: when they were told stays. */
export function correct(book: Book, n: string, answer: Answer): Book {
  const it = book.notes.find((x) => x.n === n);
  if (!it) return book;
  const next = { ...it, ...answer, words: cleanWords(answer.words) };
  return cleanBook({ ...book, notes: book.notes.flatMap((x) => (x === it ? [next] : isFor(x, it) && x.more === next.more ? [] : [x])) })!;
}
export const remove = (book: Book, n: string): Book => cleanBook({ ...book, notes: book.notes.filter((x) => x.n !== n) })!;
export const putBack = (book: Book, note: Note): Book => (book.notes.some((x) => x.n === note.n) ? book : cleanBook({ ...book, notes: [...book.notes, note].sort((a, b) => b.at - a.at) })!);
export const pick = (book: Book, key: string, n: string | null): Book => cleanBook({ ...book, picks: { ...book.picks, [key]: n ?? "" } })!;
export const setDone = (book: Book, key: string, on: boolean): Book => ({ ...book, done: on ? [...new Set([...book.done, key])] : book.done.filter((k) => k !== key) });
/** Two books of one show: what was written before signing in, and what the account had here. */
export function merge(a: Book, b: Book): Book {
  const notes = [...a.notes, ...b.notes.filter((x) => !a.notes.some((y) => y.n === x.n || (isFor(x, y) && x.more === y.more && y.at >= x.at)))];
  const newest = notes.filter((x) => !notes.some((y) => y !== x && isFor(x, y) && x.more === y.more && y.at > x.at));
  return cleanBook({ ...a, notes: newest.sort((x, y) => y.at - x.at).slice(0, MAX_NOTES), picks: { ...b.picks, ...a.picks }, done: [...new Set([...a.done, ...b.done])], bought: [...a.bought, ...b.bought.filter((x) => !a.bought.some((y) => y.b === x.b))].sort((x, y) => y.at - x.at), brought: a.brought || b.brought, into: [...a.into, ...b.into.filter((x) => !a.into.some((y) => y.b === x.b))], stacks: [...a.stacks, ...b.stacks.filter((x) => !a.stacks.some((y) => y.at === x.at))] })!;
}

// ---- Bought ----

/** "PSA 10" is no number of a card. */
const ANY = /\d/, GRADES = /\b(psa|bgs|cgc|sgc|tag|graded|grade)\s*\d+(\.5)?\b/gi;
/** `want`: which of theirs it was for. One that asks for several is not done with the first. */
export function buy(book: Book, asked: Asked, o: { cents: number; want?: Wanted; n?: number }, b: string, at: number): Book {
  const { want, n = 1 } = o, ends = want !== undefined && want.copies <= n;
  const it: Buy = { ...asked, b, cents: o.cents, at, whom: want?.note ?? "", ...(n > 1 && { n }), ...(want && { want: want.id }), ...(ends && { ends: true as const, ...(!ANY.test(want.query.replace(GRADES, "")) && { any: true as const }) }) };
  return cleanBook({ ...book, bought: [it, ...book.bought], done: want && !ends ? book.done : [...new Set([...book.done, asked.key])] })!;
}
/** Not bought after all. */
export const unbuy = (book: Book, b: string): Book => { const it = book.bought.find((x) => x.b === b); return it ? { ...book, bought: book.bought.filter((x) => x !== it), done: book.done.filter((k) => k !== it.key) } : book; };
/** "Still looking for another?" */
export const another = (book: Book, b: string, yes: boolean): Book => ({
  ...book, bought: book.bought.map((x) => (x.b === b ? { ...x, any: undefined, ...(yes && { ends: undefined, want: undefined }) } : x)), ...(yes && { done: book.done.filter((k) => k !== book.bought.find((x) => x.b === b)?.key) }),
});
export const paid = (book: Book, b: string, cents: number): Book => ({ ...book, bought: book.bought.map((x) => (x.b === b ? { ...x, cents } : x)) });
/** What they paid for something the account knows and this phone does not, because they signed out or bought it with another phone. The same tap, so it counts once. */
export const writePaid = (book: Book, it: Omit<Buy, "key">, cents: number): Book =>
  book.bought.some((x) => x.b === it.b) ? paid(book, it.b, cents) : cents ? cleanBook({ ...book, bought: [...book.bought, { ...it, key: keyFor(null, it.id, it.name), cents }].sort((a, b) => b.at - a.at) })! : book;
/** They copied the list. */
export const copiedNow = (book: Book): Book => ({ ...book, bought: book.bought.map((x) => ({ ...x, ...(x.cents && { copied: x.cents }), ...(gotFor(x) && { copiedGot: gotFor(x) }) })), stacks: book.stacks.map((x) => (x.cents ? { ...x, copied: x.cents } : x)) });
/** Amounts that are on this phone and nowhere else. */
export const onlyHere = (book: Book): number => book.bought.reduce((n, x) => n + Number(x.cents > 0 && x.copied !== x.cents) + Number(gotFor(x) > 0 && x.copiedGot !== gotFor(x)), 0) + book.stacks.filter((x) => x.cents > 0 && x.copied !== x.cents).length;
export const bring = (book: Book, cents: number): Book => ({ ...book, brought: cents });
/** They added it to My cards. */
export const inMyCards = (book: Book, b: string, card: number): Book => ({ ...book, bought: book.bought.map((x) => (x.b === b ? { ...x, card } : x)) });
/** Cards, not purchases: four in one go are four. */
export const countBought = (rows: readonly Pick<Buy, "n">[]): number => rows.reduce((n, x) => n + (x.n ?? 1), 0);
/** What they were told last for this very copy: most likely what they paid. */
export const lastTold = (book: Book, a: Asked): number => book.notes.find((n) => n.said === "number" && isFor(n, a))?.cents ?? 0;
export const spent = (book: Book): number => book.bought.reduce((n, x) => n + x.cents, 0);

// ---- Sold again ----

/** What they got for a card they had bought, in all. */
export const gotFor = (x: Pick<Buy, "sold">): number => (x.sold ?? []).reduce((n, s) => n + s.cents, 0);
export const setSales = (book: Book, b: string, sold: readonly Sale[]): Book => ({ ...book, bought: book.bought.map((x) => (x.b === b ? { ...x, sold: sold.length ? [...sold] : undefined } : x)) });
/** At the show that was open: what came in for a card out of another one's notebook. */
export function setInto(book: Book, b: string, name: string, sold: readonly Sale[]): Book {
  const cents = sold.reduce((n, s) => n + s.cents, 0), rest = book.into.filter((x) => x.b !== b);
  return { ...book, into: cents ? [...rest, { b, name, cents, n: sold.reduce((n, s) => n + (s.cents ? s.n : 0), 0) }] : rest };
}
export const addStack = (book: Book, s: Omit<Stack, "cents">): Book => cleanBook({ ...book, stacks: [{ ...s, cents: 0 }, ...book.stacks.filter((x) => x.at !== s.at)] })!;
/** Null: not sold after all. */
export const setStack = (book: Book, at: number, cents: number | null): Book => ({ ...book, stacks: book.stacks.flatMap((x) => (x.at !== at ? [x] : cents === null ? [] : [{ ...x, cents }])) });
/** "Umbreon, Gengar and 2 more" */
/** They sold it, alone or with others for one amount. */
export const isSold = (book: Book, b: string): boolean => Boolean(book.bought.find((x) => x.b === b)?.sold?.length) || book.stacks.some((s) => s.b?.includes(b));
export const stackName = (s: Pick<Stack, "names">, most = 3): string => `${s.names.slice(0, most).join(", ")}${s.names.length > most ? ` and ${s.names.length - most} more` : ""}`;
/** The last `n` copies did not go after all, and what was written down for them goes too. */
export function lessSold(sold: readonly Sale[], n: number): Sale[] {
  const out = [...sold];
  for (let left = n; left > 0 && out.length; ) {
    const last = out.pop()!;
    // Some of several sold in one go: the amount was for all of them.
    if (last.n > left) out.push({ ...last, n: last.n - left, cents: 0, to: "" });
    left -= last.n;
  }
  return out;
}
/** Sales with an amount that count at this show, and what they came to. */
export function soldHere(book: Book): { n: number; cents: number } {
  const all = [...book.bought.flatMap((x) => (x.sold ?? []).filter((s) => s.cents && s.to === ".")), ...book.into, ...book.stacks.filter((s) => s.cents)];
  return { n: all.reduce((n, s) => n + s.n, 0), cents: all.reduce((n, s) => n + s.cents, 0) };
}
/** What is in their pocket now. Below 0: more went than they brought. */
export const inHand = (book: Book): number => book.brought - spent(book) + soldHere(book).cents;
/** Cards of `n` that have no amount on this phone: cleared, or bought with another one, or never written down. */
export const unpriced = (book: Book, n = countBought(book.bought)): number => Math.max(0, n - countBought(book.bought.filter((x) => x.cents)));
/** With one of those nobody knows what is left, only what it cannot be more than. */
function money(book: Book, n: number): string {
  if (!book.brought) return "";
  const cents = inHand(book), some = unpriced(book, n) > 0;
  return cents < 0 ? `${some ? "at least " : ""}${formatMoney(-cents)} more than you brought` : `${some ? "at most " : ""}${formatMoney(cents)} left`;
}
const without = (book: Book, n: number): string => { const some = book.brought ? unpriced(book, n) : 0; return some ? `${some} without an amount` : ""; };
/** On the pad after "I bought it": what they have, or by how much the sum is more than that. It never stops anybody. `n`: cards they bought before, on any phone. "" when they wrote down no money. */
export function pocketSays(book: Book, cents: number, n = countBought(book.bought)): string {
  if (!book.brought) return "";
  const have = Math.max(0, inHand(book)), some = unpriced(book, n) > 0;
  return cents > have ? `That is ${some ? "at least " : ""}${formatMoney(cents - have)} more than you have left.` : `You have ${some ? "at most " : ""}${formatMoney(have)} left.`;
}
/** What somebody buys goes off all their wants that the card answers (src/lib/data/want-also.ts), so all that is asked is for whom it is: the one that needs most of it stands for the others. */
export const onePerNote = (wants: readonly Wanted[]): Wanted[] =>
  wants.filter((w, i) => wants.every((x, k) => k === i || x.note.toLowerCase() !== w.note.toLowerCase() || x.copies < w.copies || (x.copies === w.copies && k > i)));
/** "$30 to spend": before anything was bought or sold. */
const toSpend = (book: Book): string => (book.brought ? `${formatMoney(book.brought)} to spend` : "");
/** "1 bought, 59 still to find, $1,300 left", or "2 bought, 2 without an amount, at most $30 left". `wants`: what is still on their list, as far as the page knows. None: nothing is said of them, since "0 left" reads as no money. */
export function boughtWords(book: Book, wants: number | null, n = countBought(book.bought)): string {
  const sold = soldHere(book).n;
  if (!n && !sold) return toSpend(book);
  return [n ? `${n} bought` : `${sold} sold`, without(book, n), wants ? `${wants} still to find` : "", money(book, n)].filter(Boolean).join(", ");
}
/** "3 bought, $410 paid, $1,090 left", and once something was sold again "3 bought, $410 paid · 1 sold, $350 got · $1,440 left". */
export function paidWords(book: Book, n = countBought(book.bought)): string {
  const sold = soldHere(book), left = money(book, n), paid = [n ? `${n} bought` : "", spent(book) ? `${formatMoney(spent(book))} paid` : "", without(book, n)].filter(Boolean).join(", ");
  if (!sold.n) return n ? [paid, left].filter(Boolean).join(", ") : toSpend(book);
  return [paid, `${sold.n} sold, ${formatMoney(sold.cents)} got`, left].filter(Boolean).join(" · ");
}
/** What the purchases for one person came to, "$400 in all": what each of them owes. "" where there is no amount, or only one, which stands beside its card. */
export function sumOf(rows: readonly { cents: number }[]): string {
  const priced = rows.filter((r) => r.cents);
  return priced.length > 1 ? `${formatMoney(priced.reduce((n, r) => n + r.cents, 0))} in all` : "";
}
/** The wants that are left once the account has heard of every purchase. `heard`: the ones it knows of. */
export function stillWanted(wants: readonly Wanted[], book: Book, heard: readonly string[]): Wanted[] {
  const news = book.bought.filter((x) => x.want && !heard.includes(x.b));
  return wants.flatMap((w) => { const n = w.copies - countBought(news.filter((x) => x.want === w.id)); return n > 0 ? [{ ...w, copies: n }] : []; });
}
const cell = (s: string) => { const t = s.replace(/\s+/g, " ").trim(); return /^[=+\-@]/.test(t) ? `'${t}` : t; };
/** In this order on the page. */
export const LEFT_WORDS = ["Here, table not visited yet", "Here, not bought", "Here, not for sale", "Listed, but left at home", "Was here, sold", "Not listed here", "Not bought"] as const;
const MOST_BOOTHS = 4;
/** What to say of a want that is left, and at which tables: those they have not been to come first. `been`: tables this phone knows they were at. Never that a card was not at the show. */
export function leftSays(w: Wanted, been: ReadonlySet<number>): { say: (typeof LEFT_WORDS)[number]; booths: string } {
  const [yet, seen, look, home, sold, none, open] = LEFT_WORDS, at = w.at ?? [], ahead = at.filter((t) => !t.been && !been.has(t.v)), names = [...new Set((ahead.length ? ahead : at).map((t) => t.booth))];
  const say = !w.is ? (ahead.length ? yet : open) : w.is === "here" ? (ahead.length ? yet : seen) : { look, home, sold, none }[w.is];
  return { say, booths: `${names.slice(0, MOST_BOOTHS).join(", ")}${names.length > MOST_BOOTHS ? ` and ${names.length - MOST_BOOTHS} more` : ""}` };
}
/** Tables where they were told something or bought something. */
export const beenAt = (book: Book, bought: readonly Pick<Buy, "v">[] = []): Set<number> => new Set([...book.notes, ...book.bought, ...bought].map((x) => x.v));
/** For a spreadsheet: seven columns with a tab between them, by customer, and under each what is left, with what is known of it. */
export function listText(bought: readonly Omit<Buy, "key">[], wants: readonly Wanted[], been: ReadonlySet<number> = new Set(), stacks: readonly Stack[] = []): string {
  const whoms = [...new Set([...bought.map((x) => x.whom), ...wants.map((w) => w.note)])].sort((a, b) => Number(!a) - Number(!b) || a.localeCompare(b));
  const rows = whoms.flatMap((who) => [
    ...bought.filter((x) => x.whom === who).map((x) => [[x.n && `${x.n} x`, x.name, x.line.replace(/ · /g, " ")].filter(Boolean).join(" "), x.label, x.vendor, x.booth, x.cents ? (x.cents / 100).toFixed(2) : "", who, gotFor(x) ? (gotFor(x) / 100).toFixed(2) : ""]),
    ...wants.filter((w) => w.note === who).map((w) => { const { say, booths } = leftSays(w, been); return [w.copies > 1 ? `${w.query} (${w.copies})` : w.query, "", say, booths, "", who, ""]; }),
  ]);
  // One amount for several cards belongs to none of them.
  for (const s of stacks) if (s.cents) rows.push([`Sold: ${stackName(s, MAX_NAMES)}`, "", "", "", "", "", (s.cents / 100).toFixed(2)]);
  return [["Card", "Condition", "Seller", "Booth", "Paid", "Customer", "Sold for"], ...rows].map((r) => r.map(cell).join("\t")).join("\n");
}

// ---- Next to each other ----

/** there: still in the case. held: on hold for somebody. yours: for this person. home: not at the show. left: not in the case any more. "": not known here. */
export type Now = "there" | "held" | "yours" | "home" | "sold" | "traded" | "left" | "";
export const NOW_WORDS: Record<Now, string> = { there: "Still in the case", held: "On hold", yours: "Held for you", home: "Not at the show now", sold: "Sold", traded: "Traded", left: "No longer in the case", "": "" };
export interface Row { note: Note; now: Now; /** Where the vendor is now, when they have moved. */ booth: string }

const nowOf = (c: Copy): Now => (c.status === "sold" || c.status === "traded" ? c.status : c.status === "reserved" ? (c.yours ? "yours" : "held") : c.location === "off_site" ? "home" : "there");
/** What became of the copies. A vendor who took a card out and listed it again has it under another number: the only one like it at that table. */
export function rowsOf(notes: readonly Note[], copies: readonly Copy[] | null): Row[] {
  return notes.map((note): Row => {
    if (!copies) return { note, now: "", booth: note.booth };
    const at = copies.filter((c) => c.v === note.v), again = at.filter((c) => c.key === note.key && c.label === note.label && !notes.some((n) => n.id === c.id));
    const c = at.find((x) => x.id === note.id && (x.key === note.key || x.name === undefined || sameName(x.name, note.name))) ?? (again.length === 1 ? again[0] : undefined);
    return { note, now: c ? nowOf(c) : "left", booth: at[0]?.booth || note.booth };
  });
}
const family = (key: string) => (key.startsWith("=") ? key : key.slice(0, key.lastIndexOf("#")));
/** Numbers for this card, newest first, and apart from them those for the same card the other way: slabs when this one is raw. */
export function forCard(book: Book, key: string): { same: Note[]; other: Note[] } {
  return { same: book.notes.filter((n) => n.key === key), other: book.notes.filter((n) => n.key !== key && family(n.key) === family(key)) };
}
/** The cards of a book, the one asked about last first. */
export function cardsOf(book: Book): { key: string; notes: Note[] }[] {
  const by = new Map<string, Note[]>();
  for (const n of book.notes) by.set(n.key, [...(by.get(n.key) ?? []), n]);
  return [...by].map(([key, notes]) => ({ key, notes }));
}
/** The tables where nobody was asked yet, one copy each. */
export function notAsked(notes: readonly Note[], copies: readonly Copy[] | null, key: string, not: readonly number[] = []): Copy[] {
  const asked = new Set([...notes.map((n) => n.v), ...not]);
  return (copies ?? []).filter((c) => c.key === key && nowOf(c) === "there" && c.intent !== "pc" && !asked.has(c.v) && Boolean(asked.add(c.v)));
}

// ---- Before you decide ----

/** Under this many minutes nobody is sent to one more table. */
export const CLOSING_MIN = 30;
export type Step =
  /** To the table they chose, or the only one left. `again`: it was a while ago. */
  | { kind: "back"; row: Row; again: boolean; /** Not chosen: no other table has it. */ only?: true }
  /** What they chose cannot be had now, and there is nothing else to go to. */
  | { kind: "lost"; row: Row }
  | { kind: "ask"; copies: Copy[]; lost: Row | null }
  | { kind: "choose"; rows: Row[]; closing: boolean };
/** The one thing to do about one card. Null: nothing here can be had any more. */
export function stepFor(book: Book, key: string, copies: readonly Copy[] | null, o: { now: number; left: number | null; not?: readonly number[] }): Step | null {
  if (book.done.includes(key)) return null;
  const notes = book.notes.filter((n) => n.key === key), rows = rowsOf(notes, copies);
  const open = rows.filter((r) => r.now === "there" || r.now === "held" || r.now === "yours" || r.now === "");
  const chosen = rows.find((r) => r.note.n === book.picks[key]);
  if (chosen && open.includes(chosen)) return { kind: "back", row: chosen, again: isOld(chosen.note.at, o.now, book.tz) };
  const closing = o.left !== null && o.left <= CLOSING_MIN;
  const more = notAsked(notes, copies, key, o.not);
  if (more.length && !(closing && open.length)) return { kind: "ask", copies: more, lost: chosen ?? null };
  if (open.length === 1) return { kind: "back", row: open[0], again: isOld(open[0].note.at, o.now, book.tz), only: true };
  if (open.length) return { kind: "choose", rows: open, closing };
  return chosen ? { kind: "lost", row: chosen } : null;
}
const RANK: Record<Step["kind"], number> = { ask: 1, choose: 2, back: 3, lost: 4 };
/** One step for the whole notebook: first a table they chose, then one they have not asked, then a choice. Of two alike, the card asked about last. */
export function nextStep(book: Book, copies: (key: string) => readonly Copy[] | null, o: Parameters<typeof stepFor>[3]): { key: string; step: Step } | null {
  const all = cardsOf(book).flatMap(({ key }) => { const step = stepFor(book, key, copies(key), o); return step ? [{ key, step, rank: step.kind === "back" && book.picks[key] ? 0 : RANK[step.kind] }] : []; });
  const [first] = all.sort((a, b) => a.rank - b.rank);
  return first ? { key: first.key, step: first.step } : null;
}
