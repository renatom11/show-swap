// "Take a number": the rules in numbers and what is said. Pure, for the pages, the phone and the server (src/lib/data/line.ts).
import { isNotToday } from "@/lib/away";

/** Numbers one person can have at the same time, at different tables. More would be holding places all over the hall. */
export const MAX_OPEN = 2;
/** At one table in a day, and in the whole hall. */
export const MAX_AT_TABLE = 3, MAX_A_DAY = 10;
/** Whoever let this many calls go by without a word gets one number at a time. */
export const MANY_MISSED = 3;
/** Longer than this nobody would wait, and nobody can be called in time. */
export const MAX_WAITING = 20;
/** No new numbers this close to closing. */
export const LAST_MINUTES = 15;
/** How long a called number keeps its place: these, and the way there when ShowSwap knows where they are. */
export const KEEP_MIN = 5, KEEP_MAX = 10, KEEP_BASE = 4;
/** "I’m on my way" gives at least this much from now, once. */
export const COMING_MIN = 3;
/** A place that was passed over can be had back for this long. */
export const BACK_MIN = 30;
/** Nobody was called for this long: the people waiting hear it, and later the line ends. Sooner where nobody at the table has called anyone yet. */
export const quietAfter = (calls: number) => (calls ? { tell: 20, end: 45 } : { tell: 10, end: 30 });
/** A tap on "I’m free" that waited longer than this for a signal calls nobody: the vendor is talking to somebody else by now. */
export const LATE_FREE_MIN = 3;
/** Somebody called says no this soon after "I’m free": then the next one is called for the same tap. */
export const STILL_FREE_MIN = 4;
/** The table has called somebody this lately: then it uses numbers, and the button stands in sight. */
export const IN_USE_MIN = 30;
/** Undo for "No numbers today", and for a number that was given up. */
export const UNDO_MIN = 5;

export type Told = "coming" | "leave" | "done" | "again" | /** Undo of "leave", within UNDO_MIN. */ "back";

/** One number, for the phone of whoever has it. */
export interface MyNumber {
  id: number;
  table: number;
  number: number;
  state: "waiting" | "called" | "passed" | /** The table ended it. */ "over";
  before: number;
  vendor: string;
  booth: string;
  /** "B10": where the table was earlier today (src/lib/data/moved.ts). */
  was?: string;
  href: string;
  /** Called: the place is kept until then, as the show’s clock has it and in ms. */
  until: string;
  until_ms: number;
  coming: boolean;
  /** Passed over, and there is one way back. */
  back: boolean;
  /** Minutes, roughly. 0: nothing honest to say. */
  about: number;
  /** Minutes since anybody was called, once that is worth knowing. */
  quiet: number;
  /** Nobody at this table has called anybody today. */
  untried: boolean;
  /** The table is empty until about then. */
  away: string;
  card: number;
  /** They said "I can’t hear you call". */
  unheard?: true;
  /** From where they said they are. */
  way: string[];
  map: string;
  /** Ended by the table: why. */
  why: string;
}
export interface MyLine { v: string; /** The same as the phone knows already. */ same?: true; numbers: MyNumber[] }

/** What a page about a table says to a visitor. */
export interface LineHere {
  can: boolean;
  /** The table calls numbers: the button is in sight. */
  used: boolean;
  /** There were numbers here today, or the vendor said "no numbers today", and none are to be had now. Said only where people can walk up. */
  ended?: boolean;
  /** With `ended`: people who have a number are still called, so nobody is asked to walk up. When the table is there again: "Saturday, 10 AM", or "". */
  last?: string;
  /** With `last`: the last one has been served, and they still take nobody new. */
  served?: true;
  /** "2 are waiting", or "". */
  word: string;
  mine: MyNumber | null;
}

/** For the people behind the table: numbers, and nothing about whose they are. */
export interface TableLine {
  waiting: number;
  /** Next to be called. 0: nobody waits. */
  next: number;
  /** What the next one came for, when they said so. */
  card: string;
  called: { n: number; until: string; coming: boolean; card: string; /** Wave, do not call. Said here and at no other time. */ unheard?: true }[];
  missed: { n: number; left: boolean } | null;
  /** Minutes nobody was called, once the people waiting have heard it. */
  quiet: number;
  /** "last": no new numbers, and whoever has one is still called. */
  off: "" | "vendor" | "last" | "quiet";
  /** Of these numbers, the ones that were given at the table: no phone tells them anything. Once it is all off, those who still waited. */
  feet: number[];
  /** They said no a moment ago, and can take it back as if nothing had been. */
  undo: boolean;
  /** The newest number of the day. */
  last?: number;
  /** "No new numbers", and the last one has been served: are they done for today? Until they have answered. */
  asks?: true;
}

const COUNT = ["nobody", "one person", "two people", "three people", "four people", "five people", "six people", "seven people", "eight people", "nine people"];
export const beforeWords = (n: number) => (n === 0 ? "You are next" : `${COUNT[n] ?? `${n} people`} before you`.replace(/^./, (c) => c.toUpperCase()));
export const waitWords = (n: MyNumber) => (n.about ? `About ${n.about} minutes at the pace so far` : "");
/** On the locked screen of a phone as well (src/lib/ring/words.ts). */
export const GO_AND_WAIT = "Go to the table and wait there. When they are free, this phone shows it, and they call your number.";
/** The same for whoever said that they can’t hear them call. On a locked screen, which anybody can read, only its first two sentences. */
const GO_AND_LOOK = "Go to the table and wait there. When they are free, this phone shows it";
export const GO_UNHEARD = `${GO_AND_LOOK}, and they look for your phone.`, GO_QUIETLY = `${GO_AND_LOOK}.`;
/** Nobody has been called there yet, and perhaps nobody looks at the numbers: then waiting for a call may be for nothing. */
const GO_AND_SHOW = "Go to the table and show them your number.";
/** The one thing to do for whoever is next. */
export const nextDoes = (untried: boolean) => (untried ? GO_AND_SHOW : GO_AND_WAIT);
/**
 * What a number says to whoever has it: how it stands, and whether to wait or to go. The same two sentences on every page and at the table;
 * `more` is for where there is room.
 */
export function numberSays(n: MyNumber): { how: string; now: string; more: string } {
  if (n.state === "called") return { how: `Your turn: number ${n.number}`, now: `${n.coming ? "They wait for you" : "Go up now"}: ${atBooth(n)}. Your place is kept until ${n.until}.`, more: "" };
  if (isNotToday({ about: n.away })) return { how: beforeWords(n.before), now: "Wait: nobody is at the table today. You keep your place, in case they come.", more: "" };
  if (n.away) return { how: beforeWords(n.before), now: `Wait: nobody is at the table until about ${n.away}. You keep your place.`, more: "" };
  if (n.quiet) return { how: beforeWords(n.before), now: `Nobody was called for ${n.quiet} minutes: walk over and look.`, more: "They may not be looking at their phone." };
  if (!n.before) return { how: beforeWords(0), now: n.unheard && !n.untried ? GO_UNHEARD : nextDoes(n.untried), more: "" };
  return { how: beforeWords(n.before), now: "Wait, and look around meanwhile.", more: waitWords(n) };
}
/** Gone by, or ended with the line: under the header until it is put away, and said once when it comes. The first part is bold. */
export const endedSays = (n: MyNumber): [string, string] => (n.state === "over" ? [n.why, ""] : [`It was number ${n.number}’s turn`, ` at ${atBooth(n)}. Been there? Then all is well.${n.back ? " Missed it? Your place is not lost." : ""}`]);
/** The table had ended the numbers and took that back. */
export const againSays = (n: MyNumber) => `${n.vendor}${n.booth && ` (booth ${n.booth})`} gives numbers again. You still have number ${n.number}.`;
const SAID = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
/** To say out loud. */
export const outLoud = (n: number) => `“Number ${SAID[n] ?? n}?”`;
/** What whoever stands at the table has to do for the number that is called now, for somebody who does not see it. `foot`: it was given at the table. */
export const callSays = (n: number, { unheard, foot }: { unheard?: boolean; foot?: boolean }) => (unheard ? `Number ${n} can’t hear you call. Look for a phone that shows ${n}. Wave, do not call.` : `Say: Number ${SAID[n] ?? n}?${foot ? " They have no phone, so they only hear you." : ""}`);
/** Taken since the last look, up to `last`. `whose`: at the table of a vendor they help. */
export const waitsNow = (last: number, n = 1, whose = "") => `${n > 1 ? `Numbers ${last - n + 1} ${n > 2 ? "to" : "and"} ${last} are` : `Number ${last} is`} waiting at ${whose ? `${whose}’s` : "your"} table.`;
export const peopleWait = (n: number, next: number) => (n === 1 ? `Number ${next} is waiting` : `${n} people are waiting. Next: number ${next}`);
/** Everybody who waits, in one sentence. */
export const allWait = (n: number, next: number) => (n === 1 ? waitsNow(next) : `${n} people are waiting at your table.`);
/** "Give numbers again" soon after everybody was sent away: whoever has a number still has it. */
export const stillWait = (n: number, next: number) => (n === 1 ? `Number ${next} is still waiting.` : `${n} people are still waiting. Next: number ${next}.`);
/** To whoever comes after "No new numbers, I still call these 2". `back`: LineHere.last. `served`: LineHere.served. */
/** For a vendor who is back at the table while it still takes no numbers. */
export const stillShut = (off: string) => (off === "last" ? "Visitors still read that you take nobody new today." : "Visitors still can’t take a number.");
export const lastWords = (back: string, served = false) => `They ${served ? "" : "call the last numbers now and "}take nobody new today.${back && ` Back ${back}.`}`;
/**
 * How many are in the line by what the screen shows now: what was tapped on this phone counts at once, before the server has answered.
 * `free`: the number that was just called, `came`: those who were just marked as here.
 */
export function inLine(line: TableLine | null, free = 0, came: readonly number[] = []): { waiting: number; called: number } {
  if (!line) return { waiting: 0, called: 0 };
  const calling = free > 0 && free === line.next && !line.called.some((c) => c.n === free);
  return { waiting: line.waiting - (calling ? 1 : 0), called: line.called.filter((c) => !came.includes(c.n)).length + (calling ? 1 : 0) };
}
/** For everybody, before they take one: how many, and never who. */
export const waitingWords = (n: number) => (n ? `${n} ${n === 1 ? "is" : "are"} waiting` : "");
export const atBooth = (n: Pick<MyNumber, "booth" | "was" | "vendor">) => (n.booth ? `booth ${n.booth}${wasThere(n)}` : `${n.vendor}’s table`);
const wasThere = (n: Pick<MyNumber, "was">) => (n.was ? ` (was ${n.was})` : "");
/** Rounded up to five, for a wait. */
export const aboutWait = (seconds: number) => Math.ceil(seconds / 300) * 5;
/** Minutes a called place is kept, by the steps to walk. Null: nobody knows where they are. */
export const keepMinutes = (steps: number | null) => (steps === null ? KEEP_MIN : Math.min(KEEP_MAX, Math.max(KEEP_MIN, KEEP_BASE + Math.ceil(steps / STEPS_A_MINUTE))));
const STEPS_A_MINUTE = 80;
export const NO_HOLD = "A number keeps your place, not a card.";
/** On the walk, before the next stop: a number that is next comes first. */
export function turnSays(n: MyNumber, there: boolean): { title: string; text: string } {
  const at = n.booth ? `${n.booth}${wasThere(n)}` : n.vendor;
  if (n.state === "called") return { title: there ? `It is your turn at ${at}` : `It is your turn at ${at}. Go there first`, text: `Number ${n.number}. Your place is kept until ${n.until}.` };
  return { title: there ? `Your turn is close, and you are at ${at}` : `Your turn is close at ${at}. Go there first`, text: `Number ${n.number}. ${there ? "Wait there. " : ""}When they are free, this phone shows it, and they ${n.unheard ? "look for it" : "call it"}.` };
}
