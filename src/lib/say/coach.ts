// "What do I say?": the sentences for one card at one table, in the order they are needed. Pure, and drawn on the phone alone.
//
// RULES, read by say.test.ts:
// - No number but the two made-up amounts, of somebody with a present to buy and of somebody who saw another figure elsewhere, no share of one, and nothing about what a card should cost: ShowSwap tells nobody what to pay or how to get a vendor down.
// - Nothing about the vendor: not a name, not a guess at what they will say.
// - Nothing the card's page contradicts. A card for trade only is not asked a price for, one of a collection is not asked for at all, one on
//   hold is left to whoever has it, and one that goes with others is not asked for alone.
// - One polite question about room on the price, never two, and none after a yes. What to say when one saw another figure elsewhere is a question too, not a claim.
import { a, LEAVE, the } from "./common";
import { emptyWords, isNotToday } from "@/lib/away";
import { lineHasPrice } from "@/lib/tables/line";
import type { SayCard } from "./card";

export interface Line { /** When to say it. */ when: string; say: string; note?: string }
export interface Coach { /** To know before walking over. */ first: string[]; lines: Line[]; words: WordKey[] }

// ---- The words of the trade that come up, one line each ----

export const WORDS = {
  firm: ["firm", "The price won’t move."],
  room: ["room", "“Any room on it?” asks if the price can come down a little."],
  best: ["best on it", "The lowest price somebody would take."],
  comps: ["comps", "What the same card sold for lately."],
  see: ["see it at", "“What do you see it at?” asks what price you have in mind."],
  raw: ["raw", "Just the card, without a grading company’s case."],
  slab: ["slab", "A card that a grading company has graded and sealed in a hard case."],
  lot: ["the lot", "All of the cards together, for one price."],
} as const satisfies Record<string, readonly [word: string, means: string]>;
export type WordKey = keyof typeof WORDS;

// ---- The card, as somebody would say it ----

const LONG = 34;
/** "Charizard", without what is only there to tell printings apart. "": too long, or nothing that can be said. */
export function spoken(name: string): string {
// What a vendor hid in the name is nobody's sentence. Words in letters that the reader of an English page may not know are pointed at.
  if (lineHasPrice(name)) return "";
  const all = name.replace(/^\s*[([{（「『【][^)\]}）」』】]*[)\]}）」』】]/, "").replace(/\s*[([{（「『【].*$/, "").replace(/\s+(?:#\S|(?:no\. ?)?\d+\/\S).*$/i, "").replace(/'/g, "’")
    .split(/\s+/).filter((w) => !/(?!\p{Script=Latin})\p{L}/u.test(w)).join(" ")
    .replace(/[^\p{Script=Latin}\p{N}\p{M} .,:;!?&’/+-]/gu, "").replace(/\s+/g, " ").replace(/^[\s,.:;&-]+|[\s,:;&-]+$/g, "");
  // "Captain Hook, Thinking a Happy Thought": at a table that is Captain Hook.
  const short = all.length <= LONG ? all : all.split(/, | - /)[0];
  return /\p{Script=Latin}/u.test(short) && short.length <= LONG ? short : "";
}
/** "PSA 9 Charizard". A grade in words stays off: nobody says "PSA Authentic Altered". */
function called(c: SayCard): string {
  const name = spoken(c.name);
  return name && /^[A-Z]{2,4}$/.test(c.grader) && /^\d+(\.5)?$/.test(c.grade) && !/^(the|a|an)\s/i.test(name) ? `${c.grader} ${c.grade} ${name}` : name;
}
/** Boxes and packs that nobody has opened: no edges to hold them by, and not raw. */
const SEALED = /\b(?:booster|trainer|starter|structure|commander|theme|hobby|blaster|mega|jumbo|cello|rack|hanger|wax|fat|value|play|draft|set|collector|gift)\s+(?:box|boxes|pack|packs|deck|decks|bundle|display|case)\b|\b(?:etb|upc|sealed|unopened|blister|tins?|premium collection)\b/i;
/** More than one, by the last word: "Topps commons". Other names that end in s are one card's. */
const MANY = /\b(?:cards|commons|uncommons|singles|rares|holos|foils|slabs|packs|boxes|decks|tins|tokens|energies|inserts|parallels|rookies|staples)$/i;
/** Letters said one by one: "an SGC 10", "an N’s Zoroark". */
const one = (name: string) => MANY.test(name) ? name : /^[EFHILMNORSX](?:’s)?\s/.test(name) ? `an ${name}` : (/^[A-Z]{2,4} \d/.test(name) && !/^TAG /.test(name) ? `${/^[AEFHILMNORSX]/.test(name) ? "an" : "a"} ${name}` : a(name));

// ---- The sentences ----

const HELLO = "Say hello";
const SHOW_IT = "Show them the card on this page.";
const leave = (note = "You never have to buy, and you don’t have to say why."): Line => ({ when: "To leave", say: `${LEAVE} Have a good show!`, note });
const room = (lot: boolean, it = "it"): Line => ({ when: "If it’s more than you’d like", say: `Thanks. That’s more than I planned to spend. Is there any room on ${lot ? "the lot" : it}?`, note: "Asking once is fine. If they say it’s firm, that’s the price." });
const elsewhere = (many: boolean): Line => ({ when: "If you saw another number", say: many ? "I saw they go for about $5 elsewhere. Are yours different?" : "I saw it goes for about $5 elsewhere. Is yours different?", note: "Say the number you saw. A better corner or a rarer version can be the reason." });
const take = (it: string): Line => ({ when: "If you’re happy with it", say: `I’ll take ${it}, thanks! Do you want cash, or is an app okay?`, note: "Once you’ve both said yes, that’s the price." });

const real = (many = false): Line => ({ when: "If you’re not sure about it", say: many ? "Are these real? How can I tell?" : "Is this a real one? How can I tell?", note: "People ask that all day, and most are glad to show you." });
const present = (ask: string): Line => ({ when: "If it’s a present", say: `It’s a present, and I have $40. ${ask}`, note: "Say your own amount. They know what is on their table for it." });

/** Null: nothing to say, because the card has changed hands. `live`: the show is on. */
export function coach(c: SayCard | null, live = true): Coach | null {
  if (!c) return general(live);
  if (c.status === "sold" || c.status === "traded") return null;
  const name = called(c), plain = spoken(c.name), lot = (c.lot ?? 0) > 1, slab = Boolean(c.grader), sealed = !slab && SEALED.test(c.name), many = !lot && MANY.test(plain), them = lot || many ? "them" : "it", away = c.location === "off_site", back = c.location === "behind_case";
  // A name nobody could say: point at the phone.
  const it = !name ? (lot ? "a lot I saw on ShowSwap" : "a card I saw on ShowSwap") : lot ? `the lot with ${the(name)} in it` : the(name);
  const have = !name ? (lot ? "this lot" : "this card") : lot ? `a lot with ${one(name)} in it` : one(name);
  const first = [
    ...(live ? [] : ["The show isn’t open yet. This is for when you’re at the table."]),
    ...(live && c.away && !away ? [isNotToday({ about: c.away }) ? `${emptyWords(c.away)}.` : `Nobody may be at the table until about ${c.away}.`] : []),
  ];
  const watch: Line[] = live && c.away && !isNotToday({ about: c.away }) && !away ? [{ when: "If somebody is watching the table", say: `Hi! I’ll come back when they’re here. Around ${c.away}, right?` }] : [];
  const kind: WordKey[] = slab ? ["slab"] : sealed ? [] : ["raw"];
  const touch = slab || lot || many ? "Wait for a yes before you pick anything up." : sealed ? "Wait for a yes before you pick it up." : "Wait for a yes before you pick it up. Hold it by the edges.";
  const hidden = many ? "They aren’t on display, so they have to get them out." : "It isn’t on display, so they have to get it out.";
  const note = (n: string) => (name ? n : `${SHOW_IT} ${n}`);
  const done = (lines: Line[], words: WordKey[] = []): Coach => ({ first, lines: [...watch, ...lines], words: [...words, ...(lot ? ["lot" as const] : [])] });

  if (c.intent === "pc") return done(away ? [
    { when: HELLO, say: `Hi! I saw ${plain ? `your ${plain.replace(/^(the|a|an)\s/i, "")}` : "one of your cards"} on ShowSwap. I know ${many ? "they aren’t" : "it isn’t"} for sale. Do you ever bring ${them} to shows?`, ...(!name && { note: SHOW_IT }) },
    { when: "If you’re curious", say: `How did you end up with ${them}?` },
    { when: "To leave", say: `Thanks for telling me about ${them}. Have a good show!` },
  ] : [
    { when: HELLO, say: `Hi! I know ${name ? the(name) : "this one"} ${many ? "aren’t" : "isn’t"} for sale. Could I just take a look?`, note: note(back ? hidden : touch) },
    { when: "If you’re curious", say: `How did you end up with ${them}?`, note: `They’re keeping ${many ? "these" : "this one"}, so don’t ask for a price.` },
    { when: "To leave", say: "Thanks for showing me! Have a good show!" },
  ]);

  if (c.status === "reserved" && c.hold !== "yes") return done([
    { when: HELLO, say: `Hi! I’m here about ${it}. I know ${many ? "they’re" : "it’s"} on hold for somebody.`, note: note("A hold is a promise, so don’t ask them to break it.") },
    ...(away ? [] : [{ when: "If you’d like to see it", say: "Could I still take a quick look?" }]),
    c.hold === "asked" ? { when: "To stay in line", say: `I asked on ShowSwap to be next in line, if they don’t come for ${them}.` } : { when: "If you’d still want it", say: `If they don’t come for ${them}, could you let me know?` },
    { when: "To leave", say: "Thanks! I’ll check back later." },
  ]);

  const hello: Line = c.hold === "yes" ? { when: HELLO, say: `Hi! You’re holding ${name ? it : lot ? "a lot" : "a card"} for me on ShowSwap. ${away ? `When could I see ${them}?` : `Could I see ${them}, please?`}`, note: note("Tell them your name, so they know it’s you.") }
    : away ? { when: HELLO, say: `Hi! ShowSwap says you have ${have}, but not at this show. Could I see ${them} another time?`, ...(!name && { note: SHOW_IT }) }
    : c.hold === "asked" ? { when: HELLO, say: `Hi! I asked on ShowSwap if you could hold ${name ? it : lot ? "a lot" : "a card"} for me. ${many ? "Are they" : "Is it"} still here?`, note: note(touch) }
    : back ? { when: HELLO, say: `Hi! ShowSwap says you have ${have} behind the case. Could I see ${them}, please?`, note: note(hidden) }
    : { when: HELLO, say: `Hi! Could I take a look at ${it}, please?`, note: note(touch) };
  if (away) return done([hello, { when: "If they say yes", say: "Great! How should we stay in touch?", note: "You can also write to them from this page." }, { when: "To leave", say: "Thanks anyway. Have a good show!" }]);

  if (c.intent === "for_trade") return done([
    hello, real(lot || many),
    { when: "Ask what they’d like", say: `I saw ${lot || many ? "they’re" : "it’s"} up for trade. What are you looking for?`, note: "They want cards for this one, not cash." },
    { when: "Show your cards", say: "I have a few cards with me. Want to take a look?" },
    { when: "If you’re happy with it", say: "That works for me. Let’s trade!", note: "Look both cards over before you shake on it." },
    { when: "If they want more than you’d give", say: "I’d rather hang on to that one. Is there anything else you like?" },
    leave("You never have to trade, and you don’t have to say why."),
  ], ["comps", ...kind]);

  return done([
    hello, real(lot || many),
    { when: "Ask the price", say: lot ? "What are you asking for the whole lot?" : `What are you asking for ${them}?`, note: `${lot ? "These cards go together. " : ""}The price is theirs to name.` },
    take(them),
    ...(lot ? [] : [elsewhere(many)]),
    room(lot, them),
    present(`Is there something like ${them} for that?`),
    // Ten lines are the most: with nobody at the table yet, two of something can wait.
    ...(lot || (watch.length && c.intent === "sale_or_trade") ? [] : [{ when: "If you’d like two", say: `If I took ${c.other && spoken(c.other) && spoken(c.other) !== plain ? `${the(spoken(c.other))}, too` : `another one with ${them}`}, what would they be together?` }]),
    ...(c.intent === "sale_or_trade" ? [{ when: "If you’d rather trade", say: `I saw you’d trade for ${them}, too. Want to see what I have?` }] : []),
    leave(),
  ], ["room", "firm", "best", "comps", ...kind]);
}

/** At any table, about nothing in particular. */
function general(live: boolean): Coach {
  return {
    first: live ? [] : ["The show isn’t open yet. This is for when you’re at a table."],
    lines: [
      { when: HELLO, say: "Hi! Is it okay if I look through these?", note: "Ask before you touch, at every table." },
      { when: "If you’re only looking", say: "I’m just looking around, thanks. You have great cards!" },
      { when: "If you like one", say: "Could I see that one, please? What are you asking for it?", note: "The price is theirs to name. At a table that only trades, ask what they’re looking for." },
      real(),
      take("it"),
      elsewhere(false),
      room(false),
      present("What would you pick?"),
      { when: "If you brought cards", say: "I have a few cards with me. Do you buy or trade?" },
      leave(),
    ],
    words: ["room", "firm", "best", "comps", "raw", "slab"],
  };
}
export const MANNERS = "Somebody else waiting to buy? Step aside and let them go first.";
