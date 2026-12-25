// Every word on "I found a box", in one place, so that found.test.ts can read them all. The person has never bought a card: no word of
// the trade ("slab", "raw", "rookie", "vintage"), and nothing about what the cards may bring: no figure, no promise, no "you may be lucky".
//
// WHAT IS SAID ABOUT CARDS is only what holds for nearly all of them, with "often" or "usually" where it does not hold for all. The
// README has the list of these facts, so that somebody can check them.
import { LEAVE } from "@/lib/say/common";
import { cardinal } from "@/lib/what-now/numbers";
import { isGameYear, isGuess, isJapanese, type Answers, type FoundHall, type FoundStop, type Step } from "./box";

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const and = (l: readonly string[]) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} and ${l[l.length - 1]}`);

// ---- The questions ----

const UNSURE = "I’m not sure";
const LABEL: Record<Exclude<Step, "year">, Record<string, [label: string, note?: string]>> = {
  what: {
    sports: ["Sports players"], pokemon: ["Pokémon", "The word Pokémon is on the back. On old Japanese ones it is Pocket Monsters"], magic: ["Magic", "Wizards, monsters and lands. The word Magic is on the back"],
    other: ["Something else", "Another game, or film and TV stars"], mix: ["Several of these"], unsure: [UNSURE],
  },
  which: {
    baseball: ["Baseball"], football: ["Football"], basketball: ["Basketball"], hockey: ["Hockey"], several: ["Several, or another sport"],
    yugioh: ["Yu-Gi-Oh!"], onepiece: ["One Piece"], lorcana: ["Lorcana"], screen: ["No, they show film, TV or comic characters"], none: ["No, none of these"], unsure: [UNSURE],
  },
  cases: { yes: ["Yes, at least one"], no: ["No"], unsure: [UNSURE] },
  many: { few: ["Fewer than 50"], box: ["Up to a full shoebox"], lots: ["More than a shoebox"], unsure: [UNSURE] },
  plan: { sell: ["Yes, if it feels right"], know: ["No, first I want to know what they are"], unsure: [UNSURE] },
};
const YEARS = { game: { old: "2003 or earlier", mid: "2004 to 2016", new: "2017 or later" }, sport: { old: "Before 1980", mid: "1980 to 1999", new: "2000 or later" } };

export function choiceWords(step: Step, key: string, a: Answers): { label: string; note: string } {
  if (step === "year" && key === "jp") return { label: "Japanese writing", note: "Then the year does not matter here" };
  if (step === "year") return { label: key === "mixed" ? "All sorts of years" : key === "unsure" ? "I can’t find one, or I’m not sure" : YEARS[isGameYear(a) ? "game" : "sport"][key as "old"], note: "" };
  const [label, note = ""] = LABEL[step][key];
  return { label, note };
}
export function question(step: Step, a: Answers): { ask: string; /** Where to look, in a sentence or two. */ look: string[] } {
  switch (step) {
    case "what": return { ask: "What is on the cards?", look: ["Take a few out, from different places in the box."] };
    case "which": return a.what === "sports" ? { ask: "Which sport?", look: [] } : { ask: "Is one of these names on the cards?", look: ["Look at the front and the back. The name is often in large letters on the back."] };
    case "year": return {
      ask: "Is there a year in tiny print?",
      look: [
        ...(a.what === "pokemon" || a.what === "magic" ? ["Look at the front, along the bottom edge.", `If there are several years, take the last one.${a.what === "magic" ? " Some of the oldest cards have no year." : ""}`]
          : a.what === "sports" || a.which === "screen" ? ["Turn a card over. It is usually near the bottom edge of the back, often next to a © sign.", ...(a.what === "sports" ? ["Old cards often have none. If the back has a list of seasons, the card is usually from the year after the last one."] : [])]
          : ["Look along the bottom edge, on the back and on the front, often next to a © sign.", "If there are several years, take the last one."]),
        "Try three or four cards. What do most of them say?",
      ],
    };
    case "cases": return { ask: "Are any in a hard plastic case with a printed label?", look: ["The case is closed all round. The label is inside it, often with a number from 1 to 10.", "A soft sleeve, or a holder that is open at the top, does not count."] };
    case "many": return { ask: "About how many cards?", look: ["A guess is fine."] };
    case "plan": return { ask: "Would you like to sell them today?", look: ["You can change your mind at any time."] };
  }
}

// ---- What they have, in words ----

const PLAIN: Record<string, string> = {
  "pokemon:old": "old Pokémon cards", "pokemon:mid": "Pokémon cards from 2003 to 2016", "pokemon:new": "newer Pokémon cards", "pokemon:jp": "Japanese Pokémon cards", pokemon: "Pokémon cards", "one piece": "One Piece cards", magic: "Magic cards",
  "yu gi oh": "Yu-Gi-Oh! cards", lorcana: "Lorcana cards", "sport:old": "sports cards from before 1980", "non sport": "film, TV and comic cards", marvel: "Marvel cards", "star wars": "Star Wars cards", ufc: "UFC cards",
};
const kindWord = (k: string) => PLAIN[k] ?? `${k} cards`;
/** "baseball, football and Magic cards, and sports cards from before 1980" */
export function kindsWord(kinds: readonly string[]): string {
  const words = kinds.map(kindWord), short = words.filter((w) => w.endsWith(" cards")).map((w) => w.slice(0, -6)), long = words.filter((w) => !w.endsWith(" cards"));
  return [...(short.length ? [`${and(short)} cards`] : []), ...(long.length ? [and(long)] : [])].join(", and ");
}
const NAME: Record<string, string> = { baseball: "baseball cards", football: "football cards", basketball: "basketball cards", hockey: "hockey cards", yugioh: "Yu-Gi-Oh! cards", onepiece: "One Piece cards", lorcana: "Lorcana cards", screen: "film, TV and comic cards" };
/** "old baseball cards", as somebody would say it at a table. */
export function boxWord(a: Answers): string {
  const name = a.what === "pokemon" ? `${isJapanese(a) ? "Japanese " : ""}Pokémon cards` : a.what === "magic" ? "Magic cards" : NAME[a.which ?? ""] ?? (a.what === "sports" ? "sports cards" : a.what === "mix" ? "cards of different kinds" : "cards");
  return a.year === "old" ? `old ${name}` : name;
}

/** What to say at one table. It never says "I know nothing": it says that other tables are asked too. */
export function sayAt(stop: FoundStop, a: Answers): string {
  const cased = stop.table.says?.form === "slab", some = `${a.many === "few" ? "a few" : "a box of"} ${boxWord(a)}`;
  const have = `Hello. I found ${some}${cased ? ", and some are in hard cases with a label" : ""}.`;
  if (a.plan === "know" || isGuess(a)) return `${have} ${a.plan === "know" ? "I am not selling today. " : "I am asking at a few tables. "}Could you tell me what these are${isGuess(a) ? ", or who here would know" : ""}?`;
  if (a.plan !== "sell") return `${have} I am asking at a few tables before I decide anything. Would you look at some of them?`;
  return `${have} I am asking at a few tables today. Do you buy cards like these?`;
}
/** Somebody who has never bought a card meets the word only in a sentence of a table. */
const LOOSE = /\braw\b/i;
/** Why this table, from what they say or from what they have out, and which of the two it is. */
export function whyAt({ table, says, kinds, has }: FoundStop, a: Answers): string {
  if (says) {
    const big = (a.many === "box" || a.many === "lots") && table.says!.bulk;
    return `They say that they buy ${kinds.length ? kindsWord(kinds.slice(0, 3)) : "cards by the box"}.${table.says!.form === "slab" ? " Only the ones in a hard case with a label, so show those." : a.cases === "no" ? "" : table.says!.form === "raw" ? " Only loose cards: keep the ones in a hard case for another table." : a.cases === "yes" ? " Loose, or in a hard case." : ""}${big && kinds.length ? " They take whole boxes too." : ""}${isJapanese(a) ? `${table.line ? ` In their words: “${table.line}”${LOOSE.test(table.line) ? " (“Raw” means loose, not in a hard case.)" : ""}` : ""} Ask if they take old ones.` : ""}`;
  }
  const top = has.slice(0, 2), all = `${table.total.toLocaleString("en-US")} cards they have listed here`;
  return `${top[0][1] === table.total ? `All ${all} are ${kindWord(top[0][0])}` : `Of the ${all}, ${and(top.map(([k, n]) => `${n.toLocaleString("en-US")} are ${kindWord(k)}`))}`}. They have not said if they buy, so ask that first.`;
}

// ---- The page with the tables ----

export function headline(stops: number): string {
  return stops ? `${cap(cardinal(stops))} ${stops === 1 ? "table" : "tables"} to go to` : "No table here stands out";
}
/** How many of the tables in the hall this can know about. */
export function hallWord({ joined, hall }: Pick<FoundHall, "joined" | "hall">): string {
  if (!hall || joined >= hall) return "Not every table says what it buys, so you can still ask at others that have cards like yours.";
  return `ShowSwap knows ${joined.toLocaleString("en-US")} of about ${hall.toLocaleString("en-US")} tables here. If you see cards like yours at another one, ask there too.`;
}
export function intro(stops: number, a: Answers, full: boolean): string {
  if (!stops) return full ? "A table here does buy cards like these, but not any more today." : `No table on ShowSwap says that it buys ${isGuess(a) ? "cards like these" : boxWord(a)}, or has enough of them out.`;
  if (isGuess(a)) return `${stops === 1 ? "This table knows" : "Each of these tables knows"} certain kinds of cards. If yours are something else, ask there who would know.`;
  return stops === 1 ? "This is the one that fits what you have." : "These fit what you have, in the order to walk. No table can pay to be here.";
}

const CLEAN = "Do not clean, wipe or press a card. That can harm it for good. Leave closed packs closed too.";
/** Which few to have on top, and how to carry them. */
export function takeOut(a: Answers): string[] {
  const few = a.many === "few";
  return [
    `${few ? "Put" : "Pick about ten cards and put"} these on top: ${and([
      ...(a.cases === "yes" ? ["the ones in a hard case with a label"] : []),
      ...(a.year === "new" ? [] : ["the oldest ones"]),
      ...(a.what === "pokemon" ? ["any with a shiny picture"] : a.what === "sports" ? ["players whose name you know"] : []),
      "the ones with sharp corners and no creases",
    ])}.`,
    "Hold them by the edges. Carry them flat, in soft sleeves or between two pieces of stiff card. No rubber bands and no tape.",
    CLEAN,
  ];
}
export const GOOD_TO_KNOW = [
  ["Nobody has to sell today.", `“${LEAVE.slice(0, -1)}” is a full answer.`],
  ["Ask at two tables before you sell anything.", "Ask each one why. If they differ, ask at a third."],
  ["Keep the box with you.", "Stay with your cards while somebody looks through them."],
  ["A no is an ordinary answer.", "Most tables only take certain cards."],
] as const;
/** The same for these tables: nobody is told to ask at two where there is one. `second`: a table outside the round to ask as well. */
export function goodToKnow(stops: readonly Pick<FoundStop, "says">[], second: boolean): readonly (readonly [string, string])[] {
  if (stops.length !== 1) return GOOD_TO_KNOW;
  const one = second ? ["Do not sell at the first number.", "Ask the second table too, and ask each one why."] as const
    : [stops[0].says ? "Only one table here asks for these." : "Only one table here has cards like these.", "Do not sell at the first number."] as const;
  return GOOD_TO_KNOW.map((g, i) => (i === 1 ? one : g));
}
/** Before the name of one more table (alsoAsk). */
export const ALSO = { jp: "If yours have Japanese writing:", second: "For a second opinion, ask" };
/** With no table to go to. */
export const ELSEWHERE = [
  ["Ask at the entrance.", "The people who run the show know who has which cards."],
  ["Take pictures.", "Front and back of the oldest five or ten. Show them at a card shop, or at another show."],
  ["There is no hurry.", "Keep the box dry, flat and out of the sun."],
  ["Leave the cards as they are.", CLEAN],
] as const;

// ---- The page to turn round ----

export function slip(a: Answers): { title: string; rows: [string, string][]; wish: string; ask: string } {
  const said = (step: Step) => (a[step] ? choiceWords(step, a[step]!, a).label : "");
  const open = (step: Step) => a[step] === "unsure";
  return {
    // Somebody who found a year in the small print has perhaps not seen that the writing is Japanese. The vendor should look for it.
    title: `${cap(boxWord(a))}${a.what === "pokemon" && a.year === "old" ? ", maybe Japanese" : ""}`,
    rows: [
      ...(isGuess(a) ? [["What they are", "Not known yet"] as [string, string]] : a.which === "several" || (a.what === "sports" && open("which")) ? [["Sport", a.which === "several" ? "Several, or another one" : "Not known yet"] as [string, string]] : []),
      ...(isJapanese(a) ? [["Writing", "Japanese"] as [string, string]] : a.year ? [["Year in the small print", open("year") ? "None found" : said("year")] as [string, string]] : []),
      ["In a hard case with a label", a.cases === "yes" ? "At least one" : open("cases") ? "Not sure" : "None"],
      ["How many", open("many") ? "Not counted" : said("many")],
    ],
    wish: a.plan === "sell" ? "Open to selling. Asking at several tables first." : a.plan === "know" ? "Not selling today. Would like to know what these are." : "Asking at several tables before deciding anything.",
    ask: "Please say which cards you would keep apart, and why.",
  };
}
