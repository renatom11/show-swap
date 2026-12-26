// The sentences of "worth the drive?": what a show has for somebody, said the same way on the list of shows, in the alert and to
// vendors. No database in sight, so every sentence can be tested.
import { showToday, type Clock } from "@/lib/format";

export interface SetHoles { name: string; holes: number }
export interface ShowFacts {
  phase: "live" | "upcoming" | "past";
  /** Vendors signed up, and how many of them have a card in their case. */
  vendors: number;
  posted: number;
  /** Cards in the room that they want, and how many of those are at no other show they would go to. */
  cards: number;
  only: number;
  /** Different things on their want list that something in the room answers. */
  wants: number;
  sets: SetHoles[];
  /** Cards of the kind they said yes to in the warm-up. Only counted for somebody without a want list and sets. */
  liked: { cards: number; things: string } | null;
}

/** Fewer cases than this, or than one in FULL_PART, say nothing about what a show will have. */
export const FEWEST_POSTED = 3;
const FULL_PART = 4;
/** What clearly makes a trip worth it: three wants answered, or six holes, or some of each. */
export const WORTH_IT = 6;

const n = (x: number) => x.toLocaleString("en-US");
const count = (x: number, one: string, many = `${one}s`) => `${n(x)} ${x === 1 ? one : many}`;
export const joined = (words: readonly string[]) => (words.length < 3 ? words.join(" and ") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`);

export const isThin = (f: Pick<ShowFacts, "vendors" | "posted">) => f.posted < FEWEST_POSTED || f.posted * FULL_PART < f.vendors;
const holesIn = (f: Pick<ShowFacts, "sets">) => f.sets.reduce((sum, s) => sum + s.holes, 0);
export const scoreOf = (f: Pick<ShowFacts, "wants" | "sets">) => f.wants * 2 + holesIn(f);
export const isWorthIt = (f: ShowFacts) => !isThin(f) && scoreOf(f) >= WORTH_IT;

/** "Base Set" and "Jungle Set" both read well after "your". */
function holes(sets: readonly SetHoles[]): string {
  if (sets.length > 2) return `${count(sets.reduce((sum, s) => sum + s.holes, 0), "card")} missing from ${sets.length} of your sets`;
  return sets.map((s, i) => `${i ? n(s.holes) : `${count(s.holes, "card")} missing`} from your ${s.name}`).join(" and ");
}

/** "5 cards you want and 6 cards missing from your Base Set": the short form, for comparing. */
export function haul(f: Pick<ShowFacts, "cards" | "sets">): string {
  return [f.cards ? `${count(f.cards, "card")} you want` : "", f.sets.length ? holes(f.sets) : ""].filter(Boolean).join(" and ");
}

const LAST_DAYS = "Vendors usually fill their cases in the last days.";
function postedText(f: ShowFacts): string {
  if (!f.vendors) return "No vendor has signed up yet.";
  if (!f.posted) return "No vendor has posted yet.";
  if (f.posted === f.vendors) return f.vendors === 1 ? "The one vendor has posted." : f.vendors === 2 ? "Both vendors have posted." : `All ${n(f.vendors)} vendors have posted.`;
  return `${n(f.posted)} of ${count(f.vendors, "vendor")} ${f.posted === 1 ? "has" : "have"} posted.`;
}

export interface Verdict { tone: "worth" | "some" | "none" | "early"; text: string; /** How far the picture can be trusted. */ how: string }
/** The answer for one show. `limited`: some shows are marked too far, so "no other show" would claim too much. */
export function verdict(f: ShowFacts, limited = false): Verdict {
  const live = f.phase === "live", thin = isThin(f);
  const found: string[] = [];
  if (f.cards) {
    const only = !f.only ? "" : `, ${f.only === f.cards ? (f.cards === 1 ? "and it is" : f.cards === 2 ? "both of them" : "all of them") : `${n(f.only)} of them`} at no other show${limited ? " near enough for you" : ""}`;
    found.push(`${count(f.cards, "card")} you want ${f.cards === 1 ? "is" : "are"} ${live ? "in cases there now" : "already in cases there"}${only}.`);
  }
  if (f.sets.length) {
    const are = f.sets.reduce((sum, s) => sum + s.holes, 0) === 1 ? "is" : "are";
    found.push(`${holes(f.sets)} ${are} ${f.cards ? "there too" : live ? "in cases there now" : "already in cases there"}.`);
  }
  if (!found.length && f.liked?.cards) found.push(`${n(f.liked.cards)} ${f.liked.things} there, the kind you said yes to.`);
  const how = postedText(f);
  if (found.length) {
    return { tone: isWorthIt(f) ? "worth" : "some", text: found.join(" "), how: thin && !live ? `${how} Too early to say what else is coming.` : how };
  }
  if (thin && !live) return { tone: "early", text: "Too early to say.", how: `${how} ${LAST_DAYS}` };
  return { tone: "none", text: live ? "Nothing for you in the cases there." : "Nothing for you yet.", how: live ? how : `${how} ${LAST_DAYS}` };
}

/** One alert, once per show. */
export function worthAlert(show: { name: string; city: string; when: string }, f: ShowFacts, limited = false): string {
  return `${show.name} looks worth the drive. ${verdict(f, limited).text} ${[show.when, show.city].filter(Boolean).join(", ")}.`;
}

/** After cards for somebody have gone from a show to come: the one line there is about it. `lost` and `left`: cards. `sets`: some were for a set of theirs. `near`: the show is then. `over`: they were told that it is worth the drive, and it is not any more. */
export function goneAlert(show: string, lost: number, left: number, sets: boolean, near: "" | "today" | "tomorrow" = "", over = false): string {
  const cards = lost === 1 ? (sets ? "card for you" : "card you want") : `cards ${sets ? "for you" : "you want"}`, are = (k: number) => (k === 1 ? "is" : "are");
  const what = left ? `${n(lost)} ${cards} ${are(lost)} gone` : lost === 1 ? `The ${cards} is gone` : `All ${n(lost)} ${cards} are gone`;
  return `${near ? `${show} is ${near}. ` : ""}${what}${near ? "" : ` from ${show}`}${left ? `, ${n(left)} ${are(left)} left` : ""}. ${over ? "It no longer looks worth the drive. " : ""}See what changed.`;
}
/** On the page of their alerts, when less than that has gone: why no alert says so yet. */
export const waitsForEve = (show: string, lost: number, left: number): string => `At ${show} ${count(lost, "card")} for you went, and ${n(left)} ${left === 1 ? "is" : "are"} left. A small change like this is an alert on the day before the show.`;
/** On the want list, next to "At Great Lakes: 1", which counts lines of that list. `left`: cards, with those that are only for a set. `lines`: that other number. */
export function stillThere(left: number, sets: number, lines: number): string {
  if (!left) return "nothing for you is left there.";
  const wanted = left - sets, are = (k: number) => (k === 1 ? "is" : "are"), mine = "from My sets";
  if (!wanted) return `${count(sets, "card")} ${mine} ${are(sets)} still there.`;
  const list = lines && lines !== wanted ? `${count(wanted, "card")} for ${lines} of your wants` : `${count(wanted, "card")} ${sets ? "from your want list" : "for you"}`;
  return `${list} ${are(wanted)} still there${sets ? `, and ${sets} ${mine}` : ""}.`;
}
/** What that one says once the cards are there again. `worth`: they were told that it is worth the drive, and it is again. */
export const againAlert = (show: { name: string; city: string; when: string }, now: number, worth = false): string =>
  `${show.name}: ${count(now, "card")} for you there now, no fewer than before. ${worth ? "It looks worth the drive again. " : ""}${[show.when, show.city].filter(Boolean).join(", ")}.`;
/** What the first alert says from then on, where there is no line about cards that went. */
export const noLonger = (name: string): string => `${name} had enough for you to be worth the drive. That is no longer so.`;

/** For a vendor choosing shows. The caller keeps to the minimum of people (demand.ts). */
export const lookingLine = (people: number, inCase: boolean) => `${count(people, "person is", "people are")} looking for cards you own${inCase ? " and have not put in your case" : ""}.`;

// ---------------------------------------------------------------- sightings

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** "October", and "October 2025" once the bare month could be read as the wrong one. */
export function monthOf(day: string, today: string): string {
  const at = (d: string) => Number(d.slice(0, 4)) * 12 + Number(d.slice(5, 7));
  return `${MONTHS[Number(day.slice(5, 7)) - 1]}${Math.abs(at(today) - at(day)) > 10 ? ` ${day.slice(0, 4)}` : ""}`;
}
export interface SightingFacts {
  shows: number;
  /** First day of the earliest of those shows. */
  since: string;
  /** Different physical cards among them. Null when nobody can tell. */
  copies: number | null;
  last: { place: string; on: string; vendor: string; /** Sold or traded since, as its case says. */ gone: boolean };
  /** Who showed one and has signed up for a show to come. */
  next: { vendor: string; show: string; on: string } | null;
}
/** "Seen at 3 shows since October. Last in Novi with Vintage Vault, who will be at Great Lakes in January." */
export function sightingText(f: SightingFacts, at: Clock = new Date()): string {
  const today = showToday(undefined, at);
  const { last, next } = f;
  const where = `in ${last.place}`;
  const coming = next ? `will be at ${next.show} in ${monthOf(next.on, today)}` : "";
  const who = `with ${last.vendor}${next?.vendor === last.vendor ? `, who ${coming}` : ""}.`;
  const first = f.shows === 1 ? `Seen once, ${where} in ${monthOf(last.on, today)} ${who}` : `Seen at ${n(f.shows)} shows since ${monthOf(f.since, today)}. Last ${where} ${who}`;
  const copy = f.copies === 1
    ? [f.shows > 1 ? "It was the same copy each time" : "", last.gone ? (f.shows > 1 ? "and it has gone since" : "That copy has gone since") : ""].filter(Boolean).join(", ")
    : last.gone ? "That copy has gone since" : "";
  const other = next && next.vendor !== last.vendor ? `${next.vendor} has shown one too and ${coming}.` : "";
  return [first, copy && `${copy}.`, other].filter(Boolean).join(" ");
}
