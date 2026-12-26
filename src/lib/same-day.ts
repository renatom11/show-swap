// A card that is in two cases of one vendor, at shows that share a date (src/lib/data/same-day.ts): the question and the words. Pure.
import { dateParts } from "@/components/format";

/** One of the vendor's other cases with some of these cards in it. `n`: how many of them. */
export interface SameCase { show_id: number; slug: string; name: string; starts_on: string; ends_on: string; n: number; /** Whom the vendor is holding one for there, and how many only asked. */ held: { who: string; card: string }[]; asked: number }
export interface SameAsk {
  to: string;
  /** How many cards are on their way in, and how many of those are in another case. */
  of: number; n: number;
  /** Is it one, its name: a line that was typed stands nowhere else. */
  name?: string;
  cases: SameCase[];
  /** The ones with more than one copy. */
  several: { id: number; name: string; copies: number }[];
}
/** `here`: they go into this case, and out of the others. `there`: they are not added. `later`: both, until the vendor decides. */
export type SameDo = "here" | "there" | "later";
/** `along`: of several copies, how many go into this case. `each`: the same for every card that is not named. Not said: all of them. */
export interface SameAnswer { do: SameDo; along?: Record<number, number>; each?: number }
/** So many cards with several copies get a field each. More get one for all. */
export const MOST_FIELDS = 6;

/** "Jan 18–19": the year is the one that comes. */
export function daysWords(from: string, to: string): string {
  const a = dateParts(from), b = dateParts(to);
  return from === to ? `${a.month} ${a.day}` : a.month === b.month ? `${a.month} ${a.day}–${b.day}` : `${a.month} ${a.day} – ${b.month} ${b.day}`;
}
const and = (l: readonly string[]) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} and ${l[l.length - 1]}`);
const caseOf = (c: SameCase) => `your ${c.name} case`;

export function sameSays(a: SameAsk): string {
  const one = a.n === 1, [c] = a.cases;
  const who = one ? (a.name ? `${a.name} is` : a.of === 1 ? "This card is" : "1 of these is") : a.n === a.of ? `These ${a.n.toLocaleString("en-US")} cards are` : `${a.n.toLocaleString("en-US")} of these are`;
  const where = a.cases.length === 1 ? `in ${caseOf(c)} too, ${daysWords(c.starts_on, c.ends_on)}` : `in other cases of yours too: ${and(a.cases.map((x) => `${one ? "" : `${x.n} in `}${caseOf(x)}, ${daysWords(x.starts_on, x.ends_on)}`))}`;
  return `${who} ${where}. ${one ? "It" : "They"} can’t be at ${a.cases.length === 1 ? "both" : "all of them"} on the same day.`;
}
/** Who is waiting there, before anything is taken away from them. */
export const sameWaits = (a: SameAsk): string[] => a.cases.flatMap((c) => [
  ...c.held.slice(0, 5).map((h) => `You are holding ${a.of === 1 ? "it" : h.card} for ${h.who} at ${c.name}.`),
  ...(c.held.length > 5 ? [`And ${c.held.length - 5} more are on hold there.`] : []),
  ...(c.asked ? [`${c.asked === 1 ? "1 person has" : `${c.asked} people have`} asked for ${a.of === 1 ? "it" : "one"} at ${c.name}.`] : []),
]);
export const sameLabels = (a: SameAsk): Record<SameDo, string> => ({
  here: `Take ${a.n === 1 ? "it" : "them"} to ${a.to}`,
  there: `Leave ${a.n === 1 ? "it" : "them"} at ${a.cases.length === 1 ? a.cases[0].name : "the other shows"}`,
  later: "Decide later",
});

/** Cards that came one by one, and are still one question. */
export function together(asks: readonly SameAsk[]): SameAsk | null {
  if (asks.length < 2) return asks[0] ?? null;
  const cases = new Map<number, SameCase>();
  for (const c of asks.flatMap((a) => a.cases)) { const h = cases.get(c.show_id); cases.set(c.show_id, h ? { ...h, n: h.n + c.n, held: [...h.held, ...c.held], asked: h.asked + c.asked } : c); }
  return { to: asks[0].to, of: asks.reduce((n, a) => n + a.of, 0), n: asks.reduce((n, a) => n + a.n, 0), cases: [...cases.values()], several: asks.flatMap((a) => a.several) };
}

const whole = (v: unknown): number | undefined => { const n = typeof v === "string" && /^\d{1,4}$/.test(v) ? Number(v) : v; return typeof n === "number" && Number.isInteger(n) && n >= 0 && n < 10_000 ? n : undefined; };
/** What a phone sent. Undefined: they were not asked yet. */
export function sameAnswer(v: unknown): SameAnswer | undefined {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  if (o.do !== "here" && o.do !== "there" && o.do !== "later") return undefined;
  const along = Object.entries((o.along ?? {}) as Record<string, unknown>).slice(0, 200).flatMap(([id, n]) => (Number(id) > 0 && whole(n) !== undefined ? [[Number(id), whole(n)!] as const] : []));
  return { do: o.do, ...(along.length && { along: Object.fromEntries(along) }), ...(whole(o.each) !== undefined && { each: whole(o.each) }) };
}
/** The same from a form (src/components/SameDay.tsx). */
export function sameOf(form: FormData): SameAnswer | undefined {
  const along: Record<string, unknown> = {};
  for (const [k, v] of form.entries()) if (k.startsWith("along-")) along[k.slice(6)] = v;
  return sameAnswer({ do: form.get("same"), along, each: form.get("each") });
}
/** What stands on both cases while nobody has decided. */
export const undecidedSays = (n: number, c: { name: string; from: string; to: string }) => `${n === 1 ? "1 card is" : `${n.toLocaleString("en-US")} cards are`} also in your ${c.name} case on ${daysWords(c.from, c.to)}.`;
/** What a visitor reads meanwhile. */
export const alsoSays = (also: readonly { name: string; from: string; to: string }[]) => `Also listed at ${and(also.map((a) => `${a.name} on ${daysWords(a.from, a.to)}`))}. Ask the vendor where it will be.`;
