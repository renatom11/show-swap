// "Ring my phone": which things may ring a phone that is in a pocket, and the words on its locked screen. Pure.
//
// The lock screen is public. So these words never have the name of a person or of a card in them, no message and no value: only what
// happened, a number, a time, the booth to walk to, and once the name of the show. ./words.test.ts reads every one of them.
import { isNoBooth } from "@/lib/floormap";
import { GO_QUIETLY, nextDoes } from "@/lib/line/words";

export type RingKind =
  /** A number at a busy table: next, called, ended by the table. */ | "line"
  /** Vendor: the first number of the day at their table. */ | "table"
  /** Vendor: somebody asks for a hold. */ | "ask"
  /** The answer to a hold, or its end. */ | "hold"
  /** A message they have not read. */ | "msg"
  /** The doors close and a card is still kept for them, or a card of theirs is in somebody else's case. */ | "close"
  /** Friends who hunt together: where they meet was set, changed or called off. */ | "meet"
  /** The organizer wrote to everybody. Only on a phone whose owner ticked that. */ | "word"
  /** They asked to hear it once. */ | "try"
  /** What it was about is not in the database any more, so the words were written when it happened. */ | "said"
  /** Nothing to say: the line at a table where somebody with such a phone waits moves on by the clock. */ | "due";

/** Same thing again sooner than this: it waits, and then says how it is by then. */
export const GAP_MS = 3 * 60_000;
/** A message rings after this long, unless it was read by then on another screen. */
export const MESSAGE_WAIT_MS = 6000;
/** One phone in one day. A turn does not count: there are only so many numbers in a day. */
export const MOST_A_DAY = 30;
/** By the show's own clock: from here to there nothing rings, unless the doors are open. */
export const NIGHT = { from: 22 * 60, to: 7 * 60 };
/** Minutes before the doors close that a card on hold is mentioned, and the last moment that is any use. */
export const CLOSING_MIN = 45, CLOSING_LAST = 5;
/** The phone that asks to be tried has this long to be locked. */
export const TRY_MS = 10_000;

/** Minutes that a phone without a signal is worth finding. A turn: until the place is gone. Doors: until they close. */
export const WORTH_MIN: Record<Exclude<RingKind, "due">, number> = { line: 10, table: 30, ask: 60, hold: 120, msg: 120, close: CLOSING_MIN, meet: 60, word: 60, try: 2, said: 60 };

/** What a phone is sent. Short names: it is encrypted, but every byte of it is somebody's data plan. */
export interface Ring {
  /** Whose phone this was when it said yes (a random word of its own). Another one: nothing is shown. */
  m: string;
  /** What it replaces on the screen. */
  k: string;
  t: string; b: string;
  /** The page a tap opens: a path on this site. */
  u: string;
  /** Not true any more after this, in ms, and what is said then. */
  e: number; l: string;
}
export type Words = Pick<Ring, "t" | "b" | "u" | "l">;

const at = (booth: string) => (isNoBooth(booth) ? "" : `Booth ${booth}. `);
const near = (booth: string) => (isNoBooth(booth) ? "at the table" : `at booth ${booth}`);
const LATE = "That was a while ago. Open ShowSwap to see how it is now.";

export const SAID = {
  turn: (n: number, booth: string, until: string) => ({ t: `Your turn: number ${n}`, b: `${at(booth)}Your place is kept until ${until}.`, l: `It was number ${n}’s turn ${near(booth)}. Open ShowSwap to see if you can get back in line.` }),
  next: (n: number, booth: string) => ({ t: `You are next: number ${n}`, b: `${at(booth)}${nextDoes(false)}`, l: LATE }),
  /** The same for whoever can’t hear a call: that they said so is not for a locked screen, and nor is a call that will not come. */
  nextUnheard: (n: number, booth: string) => ({ t: `You are next: number ${n}`, b: `${at(booth)}${GO_QUIETLY}`, l: LATE }),
  /** The same where nobody has been called yet. */
  nextFirst: (n: number, booth: string) => ({ t: `You are next: number ${n}`, b: `${at(booth)}${nextDoes(true)}`, l: LATE }),
  lineOver: (n: number, booth: string) => ({ t: `No more waiting with number ${n}`, b: `${at(booth)}The numbers there have ended. Open ShowSwap to see why.`, l: LATE }),
  lineBack: (n: number, booth: string) => ({ t: `You still have number ${n}`, b: `${at(booth)}The table gives numbers again.`, l: LATE }),
  table: () => ({ t: "Somebody took a number at your table", b: "Tap “I’m free” on My case when you are.", l: LATE }),
  asksMany: (n: number) => ({ t: `Somebody asks you to hold ${n} cards`, b: "Open to say yes or no.", l: LATE }),
  asks: (n: number) => ({ t: n === 1 ? "Somebody asks you to hold a card" : `${n} requests to hold a card`, b: "Open to say yes or no.", l: LATE }),
  yes: (booth: string) => ({ t: "Your hold is confirmed", b: `${at(booth)}The card is kept for you.`, l: LATE }),
  no: (booth: string) => ({ t: "The table can’t hold that card", b: `${at(booth)}Open to see which one.`, l: LATE }),
  ended: (booth: string) => ({ t: "Your hold has ended", b: `${at(booth)}The card is not kept for you any more.`, l: LATE }),
  gone: (booth: string) => ({ t: "A card you asked for is gone", b: `${at(booth)}It is not there any more. Open to see which one.`, l: LATE }),
  lentSold: (booth: string) => ({ t: "A card of yours was sold", b: `${at(booth)}See the table there. Open to see which one.`, l: LATE }),
  moved: (booth: string) => ({ t: "The table you are going to has moved", b: `${at(booth)}Open to see where it was.`, l: LATE }),
  message: (card: boolean) => ({ t: card ? "New message about a card" : "New message", b: "Open ShowSwap to read it.", l: LATE }),
  closing: (time: string, booth: string, n: number) => ({ t: `The doors close at ${time}`, b: n === 1 ? `${at(booth)}A card is still kept for you there.` : `${n} cards are still kept for you.`, l: LATE }),
  collect: (time: string, booth: string, n: number) => ({ t: `The doors close at ${time}`, b: n === 1 ? `${at(booth)}A card of yours is still in the case there. Pick it up before you go.` : `${n} cards of yours are still in the cases of other tables. Pick them up before you go.`, l: LATE }),
  meet: (time: string) => ({ t: `Your group meets at ${time}`, b: "Open ShowSwap to see where.", l: LATE }),
  meetLater: () => ({ t: "Your group has set where you meet", b: "Not today. Open ShowSwap to see when and where.", l: LATE }),
  meetOff: () => ({ t: "Your group does not meet after all", b: "Somebody called the meeting off.", l: LATE }),
  /** The one name on a locked screen: the show's own, which hangs over its door. Never what the organizer wrote. */
  word: (show: string) => ({ t: "ShowSwap", b: `The organizer of ${show.length > 60 ? `${show.slice(0, 59).trimEnd()}…` : show} wrote something. Tap to read.`, l: LATE }),
  trying: () => ({ t: "This is how ShowSwap rings", b: "Your phone can stay locked in your pocket.", l: LATE }),
} satisfies Record<string, (...a: never[]) => Omit<Words, "u">>;
/** Added to the last one of the day. */
export const LAST_TODAY = " No more of these today. The rest waits in ShowSwap.";

/** Minutes until morning when it is night there, else 0. `now`: minutes after midnight at the show. */
export const untilMorning = (now: number) => (now >= NIGHT.from ? 1440 - now + NIGHT.to : now < NIGHT.to ? NIGHT.to - now : 0);
