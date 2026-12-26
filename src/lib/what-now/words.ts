// The facts "What now?" chooses from, and how each one is said: one or two plain sentences with the reason in them. What each
// is worth stands next to its words, so the two can be read together.
import { cardinal } from "./numbers";
import { emptyWords } from "@/lib/away";
import { spanText } from "@/lib/hours";
import { clockText, type TimeWindow } from "@/lib/route";
import { piecesToo } from "@/lib/several";

export interface Place {
  /** The registration, so two things at one booth are known to be at one booth. */
  id: number;
  name: string;
  /** "" when the vendor has not given one. */
  booth: string;
  /** Minutes on foot from where the person said they are. Null: they have not said, or the map cannot tell. */
  walk: number | null;
  steps: number | null;
  /** Nobody is at the table right now: "2:15", when they expect to be back. */
  back?: string;
}
export interface Moment {
  phase: "upcoming" | "live" | "past";
  /** Minutes after midnight at the show. */
  now: number;
  /** Minutes until the doors close. Null when nobody has said, or they are not open. */
  left: number | null;
  /** The booth they said they are at. */
  here: string;
  /** /shows/<slug> */
  base: string;
  slug: string;
}

/** What a card is to this person. */
export type Tie = "saved" | "want" | "set" | "looked";

export type Fact =
  // Things at a booth
  | { kind: "hold"; card: number; name: string; at: Place; confirmed: boolean; eta: string; window: TimeWindow | null; more: number }
  | { kind: "deal"; trade: number; cards: number[]; give: string; get: string; at: Place; eta: string; window: TimeWindow | null; more: number }
  | { kind: "meet"; of: "loop" | "lot"; id: number; card: number; at: Place; who: string; what: string; minute: number; href: string; more: number }
  | { kind: "called"; card: number; name: string; at: Place; tie: Tie; want: string; only: boolean; more: number }
  | { kind: "fresh"; card: number; name: string; at: Place; tie: Tie; minutes: number; more: number; /** They were at this booth before it came: when, and how many cards are new there since. */ back?: { when: string; cards: number } }
  | { kind: "brought"; card: number; name: string; at: Place; more: number }
  | { kind: "look"; request: number; name: string; at: Place; left: number }
  | { kind: "table"; at: Place; left: number }
  | { kind: "stop"; at: Place; turn: number; names: string[]; more: number }
  /** Next, or called, in the line at a table (turnSays in src/lib/line/words.ts). */
  | { kind: "turn"; id: number; called: boolean; there: boolean; table: number; title: string; text: string; href: string }
  // Answers somebody waits for
  | { kind: "loop"; id: number; size: number; yes: number; get: string; give: string; left: number }
  | { kind: "split"; id: number; lot: number; name: string; size: number; yes: number; left: number }
  | { kind: "trade"; id: number; thread: number; who: string; get: string; give: string }
  /** The vendor called the trade done. Is it? */
  | { kind: "done"; id: number; /** 0: a three-way trade. */ thread: number; who: string; get: string; give: string }
  /** They said it first, and the others have not answered: a tap that is easy while they stand together. */
  | { kind: "said"; id: number; /** 0: a three-way trade. */ thread: number; trades: number; who: string[]; /** What each of them is about. */ cards: string[] }
  /** They hear that their trade did not take place, or that somebody misses a card. It only helps while people are there. */
  | { kind: "apart"; /** rowKey of the trade, with `loop:` before it for a three-way one. */ of: string; text: string; href: string }
  | { kind: "seen"; request: number; name: string }
  /** A vendor has their cards in hand (src/lib/data/lent.ts) and nothing goes on without their yes. */
  | { kind: "lent"; id: number; who: string; booth: string; cards: string[] }
  // Before the doors open
  | { kind: "pack"; trade: string; name: string; who: string }
  | { kind: "ask"; card: number; name: string; who: string }
  | { kind: "coming"; card: number; name: string; who: string }
  | { kind: "plan"; booths: number }
  // Nothing in particular
  | { kind: "sets"; cards: number }
  | { kind: "taste" }
  | { kind: "nothing" }
  | { kind: "closed"; again: string }
  | { kind: "warmup"; signedIn: boolean }
  | { kind: "search" }
  // Vendors
  | { kind: "requests"; people: number }
  | { kind: "groups"; lot: number; name: string }
  | { kind: "visitors"; people: number }
  | { kind: "case"; /** Still there. */ cards: number; /** When a card is there twice (CaseCount). */ pieces?: number; /** Sold or traded, when that is all of them. */ gone?: number; /** The table sells no cards. */ none?: true }
  // Organizers
  /** Most of the hall is not here yet: tables with cards, and how many there are (0: not said). */
  | { kind: "invite"; joined: number; tables: number; /** The doors open tomorrow. */ soon?: boolean }
  | { kind: "map" }
  | { kind: "tables"; /** The organizer and a vendor say different things. */ apart: number; reports: number; off_map: number }
  | { kind: "hours" }
  | { kind: "sign"; /** The doors open tomorrow. */ soon?: boolean }
  // Afterwards
  | { kind: "add"; cards: number; from: "reservation" | "trade" }
  | { kind: "stamps"; cards: number }
  /** Their day as a picture (src/lib/day). when: "today", "Saturday", or "" for a show that is over. */
  | { kind: "day"; side: "walk" | "table"; day: string; when: string }
  | { kind: "looked" }
  | { kind: "next"; name: string; slug: string; when: string }
  | { kind: "over"; cards: number };

export interface Said {
  key: string;
  /** What it is about: cards, trades, booths. Two facts that share one of these are never both told. */
  about: string[];
  place: Place | null;
  text: string;
  short: string;
  href: string;
  action: string;
  loss: number;
  sure: number;
  care: number;
  /** Minutes until it is lost. Null: no telling, or never. */
  left: number | null;
  /** How much it presses with no time to go by. Left out: hardly. */
  idle?: number;
}

/** Further off than this, what time it is now says nothing. */
const FAR_OFF = 4 * 60;
/** Later than this, nobody may be counting on them any more. */
const VERY_LATE = 45;
const CARE: Record<Tie, number> = { saved: 0.9, want: 0.8, set: 0.7, looked: 0.45 };
const OF_LIST: Record<Tie, string> = { saved: "you saved", want: "on your list", set: "missing from your set", looked: "you looked at" };

const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** "Vintage Vault, booth A12" */
const at = (p: Place) => (p.booth ? `${p.name}, booth ${p.booth}` : p.name);
const spot = (p: Place) => (p.booth ? `booth ${p.booth}` : p.name);
const minutes = (n: number) => count(Math.max(1, Math.round(n)), "minute");
const said = (eta: string) => `You said “${eta}”`;

/** " It is about 120 steps from B07." Only from a booth they told us they are at: nothing here follows anybody around. */
function away(p: Place, m: Moment): string {
  if (p.back) return ` ${emptyWords(p.back)}.`;
  if (!m.here) return "";
  if (p.booth === m.here) return " You are standing there.";
  return p.steps === null ? "" : ` It is about ${p.steps} steps from ${m.here}.`;
}
const rest = (n: number) => (n > 0 ? ` ${cap(count(n, "more thing"))} there for you too.` : "");

/** When they are expected, against the clock. */
function due(eta: string, w: TimeWindow | null, m: Moment): { text: string; left: number | null; late: boolean } {
  const by = w && (w.to ?? w.from);
  if (by === null || by === undefined || m.phase !== "live") return { text: eta ? ` ${said(eta)}.` : "", left: null, late: false };
  const left = by - m.now;
  if (left < -VERY_LATE) return { text: ` ${said(eta)} and it is ${clockText(m.now)}. Go now, or tell them you are late.`, left, late: true };
  return { text: left > FAR_OFF ? ` ${said(eta)}.` : ` ${said(eta)} and it is ${clockText(m.now)}.`, left, late: false };
}
function party(size: number): string {
  return size > 2 ? `${cardinal(size)}-way trade` : "trade";
}

export function put(f: Fact, m: Moment): Said {
  const card = (id: number) => ({ about: [`card:${id}`], href: `${m.base}/cards/${id}` });
  const booth = (p: Place) => ({ place: p, sure: 1, left: null });
  const here = (id: number, p: Place) => ({ ...booth(p), about: [`card:${id}`, `booth:${p.id}`], href: `${m.base}/cards/${id}` });
  const quiet = { place: null, about: [] as string[], sure: 1, care: 1, left: null };
  switch (f.kind) {
    case "hold": {
      const d = due(f.eta, f.window, m);
      if (!f.confirmed) {
        return {
          ...here(f.card, f.at), key: `hold:${f.card}`, loss: 0.5, sure: 0.5, care: 0.9, left: d.left, action: "Go and ask",
          text: `${at(f.at)}, has not answered yet about the ${f.name} you asked them to hold.${d.text} Ask at the table.${rest(f.more)}`,
          short: `Ask ${spot(f.at)} about the ${f.name} you want held`,
        };
      }
      return {
        ...here(f.card, f.at), key: `hold:${f.card}`, loss: 0.9, sure: d.late ? 0.8 : 1, care: 1, left: d.left, idle: 0.45, action: `Go to ${spot(f.at)}`,
        text: `${f.at.name} is holding your ${f.name}${f.at.booth ? ` at booth ${f.at.booth}` : ""}.${d.text}${away(f.at, m)}${rest(f.more)}`,
        short: `${f.name} is held for you at ${spot(f.at)}`,
      };
    }
    case "deal": {
      const d = due(f.eta, f.window, m);
      return {
        ...booth(f.at), key: `deal:${f.trade}`, about: [`trade:${f.trade}`, ...f.cards.map((c) => `card:${c}`), `booth:${f.at.id}`], href: `${m.base}/walk`,
        loss: 0.85, sure: d.late ? 0.8 : 0.95, care: 1, left: d.left, idle: 0.45, action: `Go to ${spot(f.at)}`,
        text: `Your trade with ${at(f.at)}, is agreed: your ${f.give} for their ${f.get}.${d.text}${away(f.at, m)}${rest(f.more)}`,
        short: `Agreed trade at ${spot(f.at)}: your ${f.give} for their ${f.get}`,
      };
    }
    case "meet": {
      const left = f.minute - m.now;
      return {
        ...booth(f.at), key: `meet:${f.of}:${f.id}`, about: [`${f.of}:${f.id}`, `card:${f.card}`, `booth:${f.at.id}`], href: f.href,
        loss: 1, sure: left < -VERY_LATE ? 0.7 : 1, care: 1, left, idle: 0.45, action: "See the plan",
        text: `Meet ${f.who} at ${spot(f.at)} at ${clockText(f.minute)}: ${f.what}. It is ${clockText(m.now)}.${away(f.at, m)}${rest(f.more)}`,
        short: `Meet at ${spot(f.at)} at ${clockText(f.minute)}: ${f.what}`,
      };
    }
    case "turn":
      return {
        // They lose their place, which nothing else here can bring back.
        ...quiet, key: `turn:${f.id}${f.called ? ":now" : ""}`, about: [`booth:${f.table}`], loss: 1, idle: 1, text: `${f.title}. ${f.text}`, short: f.title,
        ...(f.there ? { href: `${f.href}#number`, action: "See my number" } : { href: `${m.base}/walk`, action: "Show me the way" }),
      };
    case "called": {
      const tie = f.tie === "want" && f.want ? (f.only ? `The only card here for “${f.want}”` : `The ${f.name} on your list`) : `The ${f.name} ${OF_LIST[f.tie]}`;
      const closing = m.left === null ? "" : ` The doors close in ${spanText(m.left)}.`;
      return {
        ...here(f.card, f.at), key: `called:${f.card}`, loss: f.only ? 0.85 : 0.65, sure: 0.9, care: CARE[f.tie], action: "See the card",
        text: `${tie} is on last call at ${at(f.at)}.${closing || " The vendor would like to talk before closing."}${away(f.at, m)}${rest(f.more)}`,
        short: `Last call at ${spot(f.at)}: the ${f.name} ${OF_LIST[f.tie]}`,
      };
    }
    case "fresh":
      return {
        ...here(f.card, f.at), key: `fresh:${f.card}`, loss: 0.65, sure: 0.8, care: CARE[f.tie], idle: 0.6, action: "See the card",
        ...(f.back ? {
          text: `Since you were at ${at(f.at)}, ${f.back.when}: ${f.back.cards > 1 ? `${count(f.back.cards, "new card")}, and one of them is ` : ""}the ${f.name} ${OF_LIST[f.tie]}${f.back.cards > 1 ? "" : " is new there"}.${away(f.at, m)}${rest(f.more)}`,
          short: `New at ${spot(f.at)} since you were there: the ${f.name} ${OF_LIST[f.tie]}`,
        } : {
          text: `${at(f.at)}, put out the ${f.name} ${OF_LIST[f.tie]} ${minutes(f.minutes)} ago.${away(f.at, m)}${rest(f.more)}`,
          short: `Just put out at ${spot(f.at)}: the ${f.name} ${OF_LIST[f.tie]}`,
        }),
      };
    case "brought":
      return {
        ...here(f.card, f.at), key: `brought:${f.card}`, loss: 0.6, care: 1, idle: 0.45, action: "See the card",
        text: `You asked ${f.at.name} to bring the ${f.name}, and it is here${f.at.booth ? `, at booth ${f.at.booth}` : ""}.${away(f.at, m)}${rest(f.more)}`,
        short: `The ${f.name} you asked for is here, at ${spot(f.at)}`,
      };
    case "look":
      return {
        ...booth(f.at), key: `look:${f.request}`, about: [`eyes:${f.request}`, `booth:${f.at.id}`], href: `/eyes/${f.request}`, loss: 0.7, care: 1, left: f.left, action: "Say what you see",
        text: `You said you would look at the ${f.name} at ${at(f.at)}, for somebody who cannot be there. They are counting on you.${away(f.at, m)}`,
        short: `Look at the ${f.name} at ${spot(f.at)} for somebody`,
      };
    case "table":
      return {
        ...booth(f.at), key: `table:${f.at.id}`, about: [`booth:${f.at.id}`], href: `${m.base}/vendors/${f.at.id}/table`, loss: 0.6, care: 1, left: f.left, action: "Go back to it",
        text: `${at(f.at)}, can see your list for another ${minutes(f.left)}. Go through it together.`,
        short: `${f.at.name} can see your list right now`,
      };
    case "stop": {
      const [first, second] = f.names;
      const what = !second ? `the ${first}` : f.more ? `the ${first} and ${count(f.more + 1, "more thing")}` : `the ${first} and the ${second}`;
      return {
        ...booth(f.at), key: `stop:${f.at.id}`, about: [`booth:${f.at.id}`], href: `${m.base}/walk`,
        // The walk's own order, which knows more about the way round than any single distance does.
        loss: 0.25, care: round2(0.8 * 0.97 ** f.turn), action: "Show me the way",
        text: `Nothing is urgent. ${f.turn ? "Another booth for you" : "Your next booth"} is ${f.at.booth ? `${f.at.booth}, ${f.at.name}` : f.at.name}: ${what}.${away(f.at, m)}`,
        short: `${f.at.booth ? `${f.at.booth}, ${f.at.name}` : f.at.name}: ${what}`,
      };
    }
    case "loop": {
      const last = f.yes === f.size - 1;
      return {
        ...quiet, key: `loop:${f.id}`, about: [`loop:${f.id}`], href: `${m.base}/loops#loop-${f.id}`, loss: 0.85, sure: last ? 0.95 : 0.45 + 0.3 * (f.yes / f.size), care: 0.85, left: f.left, idle: last ? 0.65 : 0.5, action: "See it and answer",
        text: last
          ? `Only your yes is missing on a ${party(f.size)} that gets you ${f.get} for your ${f.give}.`
          : `A ${party(f.size)} would get you ${f.get} for your ${f.give}. It needs your answer.`,
        short: last ? `Only your yes is missing on a trade for ${f.get}` : `A ${party(f.size)} for ${f.get} needs your answer`,
      };
    }
    case "split": {
      const last = f.yes === f.size - 1;
      return {
        ...quiet, key: `split:${f.id}`, about: [`lot:${f.lot}`], href: `${m.base}/lots/${f.lot}`, loss: 0.7, sure: last ? 0.9 : 0.45 + 0.3 * (f.yes / f.size), care: 0.85, left: f.left, idle: last ? 0.65 : 0.5, action: "See it and answer",
        text: last
          ? `Only your yes is missing to share the lot “${f.name}” with ${count(f.size - 1, "other person", "other people")}. Each of you takes the cards you came for.`
          : `${cap(count(f.size - 1, "other person", "other people"))} could share the lot “${f.name}” with you. It needs your answer.`,
        short: last ? `Only your yes is missing to share the lot “${f.name}”` : `Sharing the lot “${f.name}” needs your answer`,
      };
    }
    case "trade":
      return {
        ...quiet, key: `trade:${f.id}`, about: [`trade:${f.id}`], href: `/inbox/${f.thread}#trade-${f.id}`, loss: 0.75, sure: 0.8, care: 0.9, idle: 0.5, action: "See it and answer",
        text: `${f.who} is waiting for your answer: their ${f.get} for your ${f.give}.`,
        short: `Answer ${f.who}: their ${f.get} for your ${f.give}`,
      };
    case "done":
      return {
        ...quiet, key: `done:${f.thread ? "" : "loop:"}${f.id}`, about: [`${f.thread ? "trade" : "loop"}:${f.id}`], href: f.thread ? `/inbox/${f.thread}#trade-${f.id}` : `${m.base}/loops#loop-${f.id}`, loss: 0.8, idle: 0.6, action: "See it and answer",
        text: `${f.who} says your trade is done: ${f.thread ? "their " : ""}${f.get} for your ${f.give}. Is that right?`,
        short: `Is your trade with ${f.who} done, as they say?`,
      };
    case "apart": {
      const text = f.text.replace(/ See what to do now\.$/, ""), id = f.of.replace(/@.*/, "");
      return { ...quiet, key: `apart:${f.of}`, about: [id.startsWith("loop:") ? id : `trade:${id}`], href: f.href, loss: 1, idle: 1, action: "See what to do now", text, short: text.replace(/\.$/, "") };
    }
    case "said": {
      const who = f.who.length < 3 ? f.who.join(" and ") : `${f.who.slice(0, 2).join(", ")} and ${count(f.who.length - 2, "other")}`;
      const what = f.cards.length < 3 ? f.cards.join(" and ") : `${f.cards[0]} and ${count(f.cards.length - 1, "more trade")}`;
      return {
        ...quiet, key: `said:${f.thread ? "" : "loop:"}${f.id}`, about: [`${f.thread ? "trade" : "loop"}:${f.id}`], loss: 0.7, idle: 0.5, action: f.trades > 1 ? "See the trades" : "See the trade",
        href: f.trades > 1 ? "/trades" : f.thread ? `/inbox/${f.thread}#trade-${f.id}` : `${m.base}/loops#loop-${f.id}`,
        text: `Ask ${who} to tap “Yes, we swapped” for ${what} on their own ${f.who.length > 1 ? "phones" : "phone"}. Then your ${f.trades > 1 ? "trades are" : "trade is"} finished.`,
        short: `Ask ${who} to tap “Yes, we swapped” for ${what}`,
      };
    }
    case "lent": {
      const what = f.cards.length === 1 ? f.cards[0] : count(f.cards.length, "card"), who = f.booth ? `${f.who}, booth ${f.booth},` : f.who;
      return {
        // Somebody stands there with the cards and can do nothing: before everything else.
        ...quiet, key: `lent:${f.id}`, about: [`lent:${f.id}`], href: `${m.base}/lent`, loss: 1, idle: 1, action: "See it and answer",
        text: `${who} waits for your yes: they have your ${what} in their hand, for their case.`,
        short: `${f.who} waits for your yes about your ${what}`,
      };
    }
    case "seen":
      return {
        ...quiet, key: `seen:${f.request}`, about: [`eyes:${f.request}`], href: `/eyes/${f.request}`, loss: 0.55, care: 0.9, idle: 0.45, action: "Read what they saw",
        text: `Somebody at the show looked at the ${f.name} for you. Read what they saw before it goes.`,
        short: `Somebody looked at the ${f.name} for you`,
      };
    case "pack":
      return {
        ...quiet, key: `pack:${f.trade}`, about: [f.trade], href: `${m.base}/walk`, loss: 0.9, care: 1, idle: 0.6, action: "See what to bring",
        text: `Pack your ${f.name}. You agreed to trade it to ${f.who} at this show.`, short: `Pack your ${f.name} for ${f.who}`,
      };
    case "ask":
      return {
        ...quiet, ...card(f.card), key: `ask:${f.card}`, loss: 0.7, sure: 0.7, care: 0.8, idle: 0.5, action: "Ask them to bring it",
        text: `${f.who} has the ${f.name} on your list, but is leaving it at home. Ask before the show and it may come along.`,
        short: `Ask ${f.who} to bring the ${f.name}`,
      };
    case "coming":
      return {
        ...quiet, ...card(f.card), key: `coming:${f.card}`, loss: 0.3, care: 0.9, action: "Ask them to hold it",
        text: `${f.who} is bringing the ${f.name} you asked for. Ask them to hold it so it is still there when you arrive.`,
        short: `${f.who} is bringing the ${f.name} you asked for`,
      };
    case "plan":
      return {
        ...quiet, key: "plan", href: `${m.base}/walk`, loss: 0.25, care: 0.8, action: "See my walk",
        text: `${cap(count(f.booths, "booth"))} already ${f.booths === 1 ? "has" : "have"} something for you. Your walk is ready for when the doors open.`,
        short: `Your walk: ${count(f.booths, "booth")} so far`,
      };
    case "sets":
      return {
        ...quiet, key: "sets", href: `/sets?show=${m.slug}`, loss: 0.2, care: 0.7, action: "See which ones",
        text: `${cap(count(f.cards, "card"))} missing from your sets ${f.cards === 1 ? "is" : "are"} ${m.phase === "live" ? "in this room" : "coming to this show"}.`,
        short: `${cap(count(f.cards, "card"))} missing from your sets ${f.cards === 1 ? "is" : "are"} ${m.phase === "live" ? "here" : "coming"}`,
      };
    case "taste":
      return {
        ...quiet, key: "taste", href: `${m.base}/warm-up`, loss: 0.3, care: 0.6, action: "See my booths",
        text: "Going by the cards you said yes to, some booths here are worth starting with.", short: "Booths with cards you would say yes to",
      };
    case "warmup":
      return {
        ...quiet, key: "warmup", href: `${m.base}/warm-up`, loss: 0.35, care: 0.8, action: "Show me some cards",
        text: m.phase === "live" ? "Not looking for one card in particular? Say yes or no to a few, and we will find your booths. It takes a minute." : "Not sure what to look for yet? Say yes or no to a few cards, and we will find your booths. It takes a minute.",
        short: "Say yes or no to a few cards, and get your booths",
      };
    case "search":
      return { ...quiet, key: "search", href: "/wants", loss: 0.12, care: 0.5, action: "Write your list", text: "Write down what you are looking for, and we will tell you which booth has it.", short: "Write down what you are looking for" };
    case "nothing":
      return { ...quiet, key: "nothing", href: "/wants", loss: 0.12, care: 0.5, action: "See your list", text: "Nothing on your list has turned up here yet. We will tell you the minute it does.", short: "Look over your want list" };
    case "closed":
      return {
        ...quiet, key: "closed", href: `${m.base}/walk`, loss: 0.2, care: 0.8, action: "See my walk",
        text: `The doors are closed for today. ${f.again}`, short: "The doors are closed for today",
      };
    case "requests":
      return {
        ...quiet, key: "requests", href: "/reservations?tab=requests", loss: 0.8, sure: 0.9, care: 0.95, idle: 0.6, action: "Answer them",
        text: `${cap(count(f.people, "person is", "people are"))} waiting to hear if you will hold a card. They may buy another one if they do not hear from you.`,
        short: `${cap(count(f.people, "person is", "people are"))} waiting for you to hold a card`,
      };
    case "groups":
      return {
        ...quiet, key: "groups", href: `${m.base}/lots/${f.lot}`, loss: 0.85, sure: 0.95, care: 0.95, idle: 0.6, action: "Hold it for them",
        text: `A group has agreed to buy your lot “${f.name}” together. They are waiting for you to hold it.`,
        short: `A group wants your lot “${f.name}” held`,
      };
    case "visitors":
      return {
        ...quiet, key: "visitors", href: `/my-shows/${m.slug}/table`, loss: 0.9, care: 1, idle: 1, action: "See their list",
        text: `${f.people === 1 ? "Somebody is" : `${f.people} people are`} at your table with their list open. See what you have for them.`,
        short: "Somebody at your table has their list open",
      };
    case "case":
      if (f.none && !f.cards) return { ...quiet, key: "case", href: `/my-shows/${m.slug}`, loss: 0.35, care: 0.9, action: "Go to my table", text: "Nothing is waiting for you. People find you by your name, your booth and your line.", short: "Your table" };
      if (f.gone && !f.cards) return { ...quiet, key: "case", href: `/my-shows/${m.slug}`, loss: 0.35, care: 0.9, action: "Go to your case", text: "Everything in your case is sold or traded. Add more cards if you have them.", short: "Everything in your case is gone" };
      return {
        ...quiet, key: "case", href: m.phase === "upcoming" && f.cards ? `/my-shows/${m.slug}/pack` : `/my-shows/${m.slug}`, loss: f.cards ? 0.35 : 0.6, care: 0.9, action: f.cards ? (m.phase === "upcoming" ? "Open your packing list" : "Go to your case") : "Fill your case",
        text: !f.cards ? "Your case is still empty, so nobody can find you yet. Add your cards."
          : m.phase === "upcoming" ? `You have ${count(f.cards, "card")}${piecesToo(f.cards, f.pieces ?? 0)} for this show. Your packing list says what people are coming for.`
          : `Nothing is waiting for you. Your case has ${count(f.cards, "card")}${piecesToo(f.cards, f.pieces ?? 0)}: mark what sells as it goes.`,
        short: !f.cards ? "Your case is still empty" : m.phase === "upcoming" ? "Your packing list" : "Your case",
      };
    case "invite": {
      const here = f.joined ? cap(count(f.joined, "table")) : "No table", has = f.joined > 1 ? "have" : "has", of = f.tables ? ` of about ${f.tables.toLocaleString("en-US")}` : "";
      // They are setting up: whoever has a table is in the hall, and a message is too late for most.
      if (f.soon) return {
        ...quiet, key: "org:slips", href: `${m.base}/slips`, loss: 0.75, care: 0.8, action: "Print the slips",
        text: `${f.joined && of ? `${f.joined.toLocaleString("en-US")}${of} tables ${has}` : `${here} ${has}`} cards here${f.joined ? " so far" : " yet"}. Hand a slip to the others while they set up: ten cards take three minutes.`, short: "Print slips for the other tables",
      };
      return {
        ...quiet, key: "org:invite", href: `${m.base}#invite`, loss: 0.75, care: 0.8, action: "Invite vendors",
        text: `${f.joined && of ? `${f.joined.toLocaleString("en-US")}${of} tables ${has}` : `${here} ${has}`} cards here${f.joined ? " so far" : " yet"}. The message to ${f.joined ? "the next vendor" : "your vendors"} is written: you only send it.`, short: f.joined ? "Invite the next vendor" : "Invite your vendors",
      };
    }
    case "map":
      return { ...quiet, key: "org:map", href: `${m.base}/edit/map`, loss: 0.6, care: 0.7, action: "Lay out the map", text: "Your show has no floor map yet. With one, everybody gets a route to the right booth.", short: "Lay out the floor map for your show" };
    case "tables": {
      const said = f.apart ? { loss: 1, text: `You and ${count(f.apart, "vendor")} say different things about a table. Settle it there.`, short: "Settle a table with its vendor" }
        : f.reports ? { loss: 0.95, text: "Somebody wants you to know about something at a table.", short: "Read what somebody says about a table" }
        : f.off_map ? { loss: 0.9, text: `${cap(count(f.off_map, "table"))} ${f.off_map === 1 ? "has a number that is" : "have numbers that are"} not on your map, so nobody gets a way there.`, short: "Put a booth number right" }
        : { loss: 0.7, text: "Is everybody at their table? Say who did not come, and nobody walks there for nothing.", short: "See if everybody is at their table" };
      return { ...quiet, key: "org:tables", href: `${m.base}/edit/tables`, care: 0.9, action: "Look after the tables", ...said };
    }
    case "hours":
      return { ...quiet, key: "org:hours", href: `${m.base}/edit`, loss: 0.5, care: 0.7, action: "Add the times", text: "Nobody knows yet when your doors open and close. Add the times, and people can plan around them.", short: "Say when your doors open and close" };
    case "sign":
      return { ...quiet, key: "org:sign", href: `${m.base}/sign`, loss: f.soon ? 0.9 : 0.3, care: 0.7, action: "Print the sign", text: `${f.soon ? "Your doors open tomorrow. " : ""}Put a sign at the entrance, and people can search your show from their phones at the door.`, short: "Print the entrance sign" };
    case "add":
      return {
        ...quiet, key: "add", href: f.from === "trade" ? "/trades" : "/reservations", loss: 0.5, care: 1, action: "Add them",
        text: `You went home with ${count(f.cards, "card")} from this show. Add ${f.cards === 1 ? "it" : "them"} to your collection.`, short: `Add ${count(f.cards, "card")} you went home with`,
      };
    case "stamps":
      return {
        ...quiet, key: "stamps", href: `${m.base}/trail/stamps`, loss: 0.3, care: 0.9, action: "Look back",
        text: `You saw ${count(f.cards, "card")} here that ${f.cards === 1 ? "is" : "are"} not for sale. ${f.cards === 1 ? "The stamp is" : "The stamps are"} yours to keep.`, short: `${cap(count(f.cards, "card"))} you saw here`,
      };
    case "day": {
      const table = f.side === "table" ? " behind the table" : "";
      const which = f.when === "" ? "Your time at this show" : f.when === "today" ? "Your day" : `Your ${f.when}`;
      return {
        ...quiet, key: `day:${f.day.replaceAll("-", "")}`, href: `${m.base}/day?${f.side === "table" ? "side=table&" : ""}day=${f.day || "all"}`, action: "See the picture",
        // While the doors are open again there are better things to do than to look back.
        loss: m.phase === "live" && f.when !== "today" ? 0.15 : 0.45, care: 0.9,
        text: `${which}${table} is a picture now, made from what you did here. Only you can see it, until you say otherwise.`, short: `${which}${table}, as a picture`,
      };
    }
    case "looked":
      return { ...quiet, key: "org:looked", href: `${m.base}/edit/asks`, loss: 0.5, care: 0.8, action: "What they looked for", text: "Your show is over. See what people looked for and did not find, while you still know who to ask for the next one.", short: "What people looked for at your show" };
    case "next":
      return { ...quiet, key: "next", href: `/shows/${f.slug}`, loss: 0.25, care: 0.7, action: "See that show", text: `This show is over. The next one is ${f.name}, ${f.when}.`, short: `Next: ${f.name}, ${f.when}` };
    case "over":
      return { ...quiet, key: "over", href: "/shows", loss: 0.1, care: 0.5, action: "See other shows", text: `This show is over, and nothing here is waiting for you.${f.cards ? " You can still look through what was in the cases." : ""}`, short: "See other shows" };
  }
}
const round2 = (n: number) => Math.round(n * 100) / 100;
