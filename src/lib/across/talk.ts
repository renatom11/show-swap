// The questions of the shared screen: who may ask them, which answers fit, and what is worth asking after each answer. Only names of phrases
// (./phrases.ts), so that this can be read as a conversation. talk.test.ts walks every path: none is a dead end or a circle without a way out.
import type { Phrase } from "./phrases";

/** Whoever holds the phone. */
export type Side = "visitor" | "vendor";
export interface Question {
  /** Two to four, and after each the questions that follow, best first. None: the conversation has come to its end. */
  answers: readonly (readonly [answer: Phrase, next: readonly Ask[]])[];
  /** What it says in the list of whoever asks, when that is not the question itself. */
  listed?: Phrase;
  /** It may follow an answer again. In the list every question can be asked again. */
  again?: true;
}
export type Ask =
  | "sale" | "see" | "price" | "write" | "less" | "trade" | "binder" | "first" | "tongue" | "damage" | "have" | "more" | "browse" | "buyCards" | "swap" | "hold" | "take" | "cash" | "photo" | "think" | "thanks" | "holding" | "askedHold"
  | "deaf" | "speak"
  | "looking" | "which" | "whichSet" | "bring" | "leaf" | "back" | "touch" | "out" | "tell" | "buyOrSwap" | "wait" | "else" | "bye";

/** Nothing in particular follows: the list from the start. */
const ANY: readonly Ask[] = [];

export const TALK: Record<Ask, Question> = {
  // ---- A visitor, to the vendor ----
  sale: { answers: [["yesSale", ["see", "price", "damage"]], ["onlyTrade", ["binder", "see", "think"]], ["notSale", ["trade", "binder", "more"]]] },
  see: { answers: [["ofCourse", ["first", "tongue", "damage", "price"]], ["moment", ["price", "damage", "think"]], ["glass", ["damage", "price", "photo"]]] },
  // It is said, or whoever is asked writes it on their side (WRITES).
  price: { answers: [["tellYou", ["write", "take", "think"]], ["writeHere", ["less", "take", "think"]], ["offer", ["less", "binder", "think"]], ["notSale", ["trade", "binder", "more"]]] },
  write: { answers: [["writeHere", ["less", "take", "think"]], ["ofCourse", ["take", "cash", "think"]], ["moment", ["cash", "think"]]] },
  // With a number that the visitor writes. As often as they like: only the last number of each stands on the screen, and "Yes" sells nothing.
  less: { listed: "lessMine", again: true, answers: [["agree", ["take", "less", "think"]], ["refuse", ["take", "less", "think"]], ["writeNumber", ["take", "less", "think"]], ["moment", ["take", "less", "think"]]] },
  trade: { answers: [["yesTrade", ["binder", "see", "damage"]], ["maybe", ["binder", "think"]], ["noTrade", ["price", "more", "think"]]] },
  binder: { answers: [["showMe", ["see", "price", "thanks"]], ["later", ["hold", "thanks"]], ["noThanks", ["price", "think"]]] },
  first: { answers: [["yes", ["damage", "price", "take"]], ["no", ["damage", "price", "think"]], ["dontKnow", ["see", "damage", "price"]]] },
  tongue: { answers: [["inEnglish", ["damage", "first", "price"]], ["inJapanese", ["damage", "first", "price"]], ["inOther", ["see", "damage", "price"]]] },
  damage: { answers: [["noDamage", ["price", "take", "think"]], ["someDamage", ["price", "photo", "think"]], ["lookYourself", ["price", "take", "think"]]] },
  have: { answers: [["haveIt", ["price", "see", "trade"]], ["notToday", ["more", "browse", "thanks"]], ["noHave", ["more", "browse", "thanks"]]] },
  more: { answers: [["haveIt", ["price", "photo", "think"]], ["noHave", ["buyCards", "swap", "thanks"]]] },
  browse: { answers: [["ofCourse", ["photo", "swap", "thanks"]], ["moment", ["swap", "buyCards", "thanks"]], ["noHave", ["swap", "thanks"]]] },
  buyCards: { answers: [["showMe", ["swap", "thanks"]], ["later", ["browse", "thanks"]], ["noBuy", ["swap", "browse", "thanks"]]] },
  swap: { answers: [["showMe", ["browse", "thanks"]], ["later", ["browse", "thanks"]], ["noTrade", ["buyCards", "browse", "thanks"]]] },
  hold: { answers: [["ofCourse", ["thanks"]], ["cannot", ["take", "think"]]] },
  // What the table said yes to, and what was only asked for. Neither is a question whether it is for sale.
  holding: { answers: [["hereItIs", ["take", "see", "price"]], ["moment", ["take", "price", "cash"]], ["notHeld", ["see", "price", "think"]]] },
  askedHold: { answers: [["hereItIs", ["take", "see", "price"]], ["moment", ["take", "price", "cash"]], ["notHeld", ["see", "price", "think"]]] },
  take: { answers: [["thankYou", ["cash", "thanks"]], ["moment", ["cash", "thanks"]], ["notSale", ["trade", "more", "think"]]] },
  cash: { answers: [["onlyCash", ["take", "thanks", "think"]], ["otherPay", ["take", "thanks", "think"]]] },
  photo: { answers: [["ofCourse", ["price", "thanks"]], ["cannot", ["price", "thanks"]]] },
  think: { answers: [["thankYou", ANY]] },
  thanks: { answers: [["thankYou", ANY]] },
  // ---- Either of them ----
  deaf: { listed: "deafMine", answers: [["ofCourse", ANY], ["moment", ANY]] },
  speak: { listed: "speakMine", answers: [["ofCourse", ANY], ["moment", ANY]] },
  // ---- A vendor, to a customer ----
  looking: { answers: [["certain", ["which", "whichSet", "wait"]], ["aSet", ["whichSet", "which", "wait"]], ["sellTrade", ["leaf", "back", "wait"]], ["justLooking", ["bye", "bring", "touch"]]] },
  which: { answers: [["thatOne", ["out", "tell", "buyOrSwap"]], ["onPhone", ["out", "tell", "back"]], ["writeIt", ["out", "tell", "back"]]] },
  whichSet: { answers: [["oldOnes", ["out", "which", "bring"]], ["newOnes", ["out", "which", "bring"]], ["onPhone", ["out", "which", "back"]]] },
  bring: { answers: [["bringYes", ["leaf", "back"]], ["bringNo", ["looking", "bye"]]] },
  leaf: { answers: [["ofCourse", ["buyOrSwap", "wait", "back"]], ["later", ["back", "bye"]], ["noThanks", ["looking", "bye"]]] },
  back: { again: true, answers: [["willCome", ["bye"]], ["bitLater", ["back", "bye"]], ["cannot", ["wait", "bye"]]] },
  touch: { answers: [["sorry", ["out", "looking"]], ["seeOne", ["which", "out", "wait"]]] },
  out: { answers: [["yesPlease", ["tell", "buyOrSwap", "else"]], ["thatOne", ["tell", "buyOrSwap", "else"]], ["noThanks", ["else", "bye"]]] },
  tell: { answers: [["yesPlease", ["buyOrSwap", "else", "bye"]], ["onPaper", ["buyOrSwap", "else", "bye"]], ["noThanks", ["else", "bye"]]] },
  buyOrSwap: { answers: [["buy", ["tell", "else", "bye"]], ["swapIt", ["leaf", "tell", "back"]], ["justLooking", ["else", "bye"]]] },
  wait: { answers: [["noHurry", ["looking", "tell", "bye"]], ["comeLater", ["back", "bye"]]] },
  else: { answers: [["yesElse", ["which", "whichSet", "leaf"]], ["nothingElse", ["bye"]]] },
  bye: { answers: [["thankYou", ANY]] },
};
/** The answer that is written: it stands large on the side of whoever asked, and is gone with the next question. */
export const WRITES: Phrase = "writeHere";
/** Every answer that is written. */
export const WRITTEN: readonly Phrase[] = [WRITES, "writeNumber"];
/** Said with the voice: no answer to somebody who does not hear. */
const VOICE: readonly Phrase[] = ["tellYou"];
/** What the person opposite can tap. `deaf`: whoever asks said today that they do not hear well. Then writing comes first. */
export function answersTo(ask: Ask, deaf: boolean): Phrase[] {
  const all = TALK[ask].answers.map(([a]) => a);
  return deaf ? all.filter((a) => !VOICE.includes(a)).sort((x, y) => Number(y === WRITES) - Number(x === WRITES)) : all;
}
/** The ones that say goodbye. */
export const ENDS: readonly Ask[] = ["think", "thanks", "bye"];
/** Under words somebody typed, whatever they are. */
export const TO_WORDS: readonly Phrase[] = ["yes", "no", "moment", "notClear"];

const VENDOR: readonly Ask[] = ["looking", "bring", "back", "touch", "which", "whichSet", "leaf", "out", "tell", "buyOrSwap", "wait", "deaf", "speak", "else", "bye"];
const VISITOR: readonly Ask[] = ["browse", "swap", "buyCards", "deaf", "speak", "photo", "price", "less", "see", "cash", "thanks"];
const WITH_CARD: readonly Ask[] = ["holding", "askedHold", "sale", "see", "price", "trade", "damage", "less", "first", "tongue", "binder", "have", "more", "hold", "photo", "take", "cash", "deaf", "speak", "browse", "buyCards", "swap", "think", "thanks"];

/** What this app knows about the card that is open. */
export interface Known { intent?: "for_sale" | "for_trade" | "sale_or_trade" | "pc"; /** Its language is written on the listing. */ tongue?: boolean; first?: boolean; /** A sports card: neither has a meaning. */ sports?: boolean; /** On hold for whoever holds the phone, or only asked for. */ hold?: "yes" | "asked" }
export interface Moment { side: Side; card: Known | null; /** Both read the same language. */ same: boolean; asked: readonly Ask[]; /** "I do not hear well" is on: it is on their side already. */ deaf?: boolean }

/** What a card on hold says by itself. */
export const opening = (card: Known | null): Ask | null => (card?.hold ? card.hold === "yes" ? "holding" : "askedHold" : null);
/** A question whose answer is on the screen already is not worth a stranger's time. */
function pointless(ask: Ask, { card, same }: Moment): boolean {
  if (ask === "speak") return same;
  // There is a card to point at on the screen, or there is not.
  if (ask === "have") return !card;
  if (ask === "holding" || ask === "askedHold") return ask !== opening(card);
  if (ask === "hold" && card?.hold) return true;
  if (!card) return false;
  if (ask === "tongue") return Boolean(card.tongue || card.sports);
  if (ask === "first") return Boolean(card.first || card.sports);
  if (ask === "sale") return card.intent !== undefined;
  if (ask === "trade") return card.intent === "for_trade" || card.intent === "sale_or_trade";
  if (ask === "less") return card.intent === "pc" || card.intent === "for_trade";
  if (ask === "price" || ask === "take" || ask === "hold") return card.intent === "pc" || (ask === "price" && card.intent === "for_trade");
  return false;
}
/** Every question they can ask, the likely ones first. */
export function questions(at: Moment): Ask[] {
  const all = at.side === "vendor" ? VENDOR : at.card ? WITH_CARD : VISITOR;
  const trades = at.card?.intent === "for_trade" || at.card?.intent === "sale_or_trade";
  const order = trades && at.side === "visitor" ? [...all.slice(0, 2), "see", "binder", ...all.slice(2).filter((a) => a !== "see" && a !== "binder")] as Ask[] : all;
  return order.filter((a) => !pointless(a, at));
}
/** The ones to begin or go on with: not what was asked already. */
export const fresh = (at: Moment): Ask[] => questions(at).filter((a) => !at.asked.includes(a) || TALK[a].again);
/** Before anything is asked: four, and one of them for whoever does not hear, so that nobody has to look for it. */
export const START = 4;
export function starts(at: Moment): Ask[] {
  const all = fresh(at).filter((a) => a !== "deaf");
  return at.deaf || at.asked.includes("deaf") ? all.slice(0, START) : [...all.slice(0, START - 1), "deaf"];
}
/** What to ask after an answer: at most three. */
export function follow(ask: Ask, answer: Phrase, at: Moment): Ask[] {
  const next = TALK[ask].answers.find(([a]) => a === answer)?.[1] ?? ANY;
  const left = next.filter((a) => !pointless(a, at) && (!at.asked.includes(a) || TALK[a].again));
  if (left.length || ENDS.includes(ask)) return left.slice(0, 3);
  return fresh(at).filter((a) => !ENDS.includes(a) && !(at.deaf && a === "deaf")).slice(0, 3);
}

/** The next eight half hours, for "come back at". */
export function times(now: Date): Date[] {
  const half = 1_800_000, first = Math.ceil((now.getTime() + 600_000) / half) * half;
  return Array.from({ length: 8 }, (_, i) => new Date(first + i * half));
}
