// Every word on "I found a box", in one place, so that found.test.ts can read them all. The person has never bought a card: no word of
// the trade ("slab", "raw", "rookie", "vintage"), and nothing about what the cards may bring: no figure, no promise, no "you may be lucky".
//
// WHAT IS SAID ABOUT CARDS is only what holds for nearly all of them, with "often" or "usually" where it does not hold for all. The
// README has the list of these facts, so that somebody can check them.
import { LEAVE } from "@/lib/say/common";
import { cardinal } from "@/lib/what-now/numbers";
import { isGameYear, isGuess, isJapanese, ticked, type Answers, type FoundHall, type FoundRoute, type FoundStop, type Step, type Tick } from "./box";

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const and = (l: readonly string[]) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} and ${l[l.length - 1]}`);

// ---- The questions ----

const UNSURE = "I’m not sure";
const LABEL: Record<Exclude<Step, "year">, Record<string, [label: string, note?: string]>> = {
  what: {
    baseball: ["Baseball"], football: ["Football"], basketball: ["Basketball"], hockey: ["Hockey"], sport: ["Another sport", "Like soccer, racing or wrestling"],
    pokemon: ["Pokémon", "The word is on the back. On old Japanese ones it is Pocket Monsters"], magic: ["Magic", "Wizards and monsters. The word is on the back"],
    game: ["Another game", "Like Yu-Gi-Oh!, One Piece or Lorcana"], screen: ["Film or TV", "Or comic heroes"], unsure: [UNSURE],
  },
  which: { yugioh: ["Yu-Gi-Oh!"], onepiece: ["One Piece"], lorcana: ["Lorcana"], none: ["No, none of these"], unsure: [UNSURE] },
  cases: { yes: ["Yes, at least one"], no: ["No"], unsure: [UNSURE] },
  many: { few: ["Fewer than 50"], box: ["Up to a full shoebox"], lots: ["More than a shoebox"], unsure: [UNSURE] },
  plan: { sell: ["Yes, if it feels right"], know: ["No, first I want to know what they are"], unsure: [UNSURE] },
};
const YEARS = { game: { old: "2003 or earlier", mid: "2004 to 2016", new: "2017 or later" }, sport: { old: "Before 1980", mid: "1980 to 1999", new: "2000 or later" } };

/** On the one button of the first question, pressed with nothing ticked. */
export const TICK_ONE = `Tick at least one. If you can’t tell, tick “${UNSURE}”.`;

/** Any sport or a film among them: the year is on the back. */
const onBack = (a: Answers) => ticked(a).some((t) => t !== "pokemon" && t !== "magic" && t !== "game");
const hasGame = (a: Answers) => ticked(a).some((t) => t === "pokemon" || t === "magic");
const hasSport = (a: Answers) => ticked(a).some((t) => t === "sport" || t === "baseball" || t === "football" || t === "basketball" || t === "hockey");

export function choiceWords(step: Step, key: string, a: Answers): { label: string; note: string } {
  if (step === "year" && key === "jp") return { label: "Japanese writing", note: "Then the year does not matter here" };
  if (step === "year") return { label: key === "mixed" ? "All sorts of years" : key === "unsure" ? "I can’t find one, or I’m not sure" : YEARS[isGameYear(a) ? "game" : "sport"][key as "old"], note: "" };
  const [label, note = ""] = LABEL[step][key];
  return { label, note };
}
export function question(step: Step, a: Answers): { ask: string; /** Where to look, in a sentence or two. */ look: string[] } {
  switch (step) {
    case "what": return { ask: "What is on the cards? Tick all you see", look: ["Take a few out, from different places in the box."] };
    case "which": return { ask: ticked(a).length > 1 ? "The other game: is one of these names on it?" : "Is one of these names on the cards?", look: ["Look at the front and the back. The name is often in large letters on the back."] };
    case "year": return {
      ask: "Is there a year in tiny print?",
      look: [
        ...(isGameYear(a) ? ["Look at the front, along the bottom edge.", `If there are several years, take the last one.${ticked(a).includes("magic") ? " Some of the oldest cards have no year." : ""}`]
          : onBack(a) ? ["Turn a card over. It is usually near the bottom edge of the back, often next to a © sign.", ...(hasSport(a) ? ["Old cards often have none. If the back has a list of seasons, the card is usually from the year after the last one."] : []), ...(hasGame(a) ? [`On ${and(ticked(a).filter((t) => t === "pokemon" || t === "magic").map((t) => NAME[t]))} it is on the front.`] : [])]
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
const NAME: Record<string, string> = { baseball: "baseball", football: "football", basketball: "basketball", hockey: "hockey", pokemon: "Pokémon", magic: "Magic", yugioh: "Yu-Gi-Oh!", onepiece: "One Piece", lorcana: "Lorcana" };
/** "baseball, football and other sports cards, and film and TV cards", without the kinds that nobody could name. */
function ticksWord(a: Answers, of: readonly Tick[]): string {
  if (of.length === 1 && of[0] === "screen") return "film, TV and comic cards";
  const all = ticked(a), main = all.some((t) => t !== "sport" && hasSport({ what: t }));
  const short = of.filter((t) => t !== "screen").map((t) => (t === "sport" ? (main ? "other sports" : "sports") : t === "game" ? NAME[a.which ?? ""] ?? (hasGame(a) ? "other game" : "game") : NAME[t]));
  return [...(short.length ? [`${and(short)} cards`] : []), ...(of.includes("screen") ? ["film and TV cards"] : [])].join(short.length > 1 ? ", and " : " and ");
}
/** More of them than somebody says in one breath. */
const BREATH = 4;
/** "old baseball cards", as somebody would say it at a table. */
export function boxWord(a: Answers): string {
  const t = ticked(a), name = isGuess(a) ? "cards" : t.length > BREATH ? "cards of many kinds" : `${isJapanese(a) ? "Japanese " : ""}${ticksWord(a, t)}`;
  // The years were those of sports: they say nothing about the games beside them.
  return a.year === "old" && (isGameYear(a) || !hasGame(a)) ? `old ${name}` : name;
}

/** What to say at one table. It never says "I know nothing": it says that other tables are asked too. */
export function sayAt(stop: FoundStop, a: Answers): string {
  const cased = stop.table.says?.form === "slab", some = `${a.many === "few" ? "a few" : "a box of"} ${boxWord(a)}`;
  const have = `Hello. I found ${some}${cased ? ", and some are in hard cases with a label" : ""}.${ticked(a).length > BREATH && stop.bring.length ? ` Some are ${ticksWord(a, stop.bring.slice(0, 3))}.` : ""}`;
  if (a.plan === "know" || isGuess(a)) return `${have} ${a.plan === "know" ? "I am not selling today. " : "I am asking at a few tables. "}Could you tell me what these are${isGuess(a) ? ", or who here would know" : ""}?`;
  if (a.plan !== "sell") return `${have} I am asking at a few tables before I decide anything. Would you look at some of them?`;
  return `${have} I am asking at a few tables today. Do you buy cards like these?`;
}
const ROUGHLY: Record<string, string> = { few: ", fewer than 50", box: ", up to a full shoebox", lots: ", more than a shoebox" };
/** The same as a message before they go: the whole box and the rough number. It is on the phone until they send it. */
export function askAhead(a: Answers, show: string): string {
  const t = ticked(a), have = `Hello. I found ${t.length > BREATH ? ticksWord(a, t) : boxWord(a)}${ROUGHLY[a.many ?? ""] ?? ""}.${a.cases === "yes" ? " Some are in a hard case with a label." : ""}`;
  return `${have} ${a.plan === "know" || isGuess(a) ? "Could you tell me what they are" : "Would you look at them"} if I bring them to your table at ${show}?${a.plan === "know" ? " I am not selling yet." : ""}`;
}

/** Somebody who has never bought a card meets these words only in a sentence of a table. */
const MEANS: [RegExp, string][] = [[/\braw\b/i, "“Raw” means loose, not in a hard case."], [/\bslab(s|bed)?\b/i, "“Slabbed” means in a hard case with a label."], [/\brookies?\b/i, "“Rookie” means from the first year of a player."]];
const inTheirWords = (line: string) => { const means = MEANS.flatMap(([re, says]) => (re.test(line) ? [says] : [])); return ` In their words: “${line}”${means.length ? ` (${means.join(" ")})` : ""}`; };
/** Why this table, from what they say or from what they have out, and which of the two it is. */
export function whyAt(stop: FoundStop, a: Answers): string {
  return [reasonAt(stop, a), partFor(stop, a), onlyHere(stop, a)].filter(Boolean).join(" ");
}
/** Which part of the box is for this table. "" with only one kind in it. */
function partFor({ bring, table }: FoundStop, a: Answers): string {
  if (!bring.length) return "";
  if (bring.length === ticked(a).length && bring.length > 2) return table.says && table.says.form !== "any" ? "" : "Show them all your cards.";
  return `Show them your ${ticksWord(a, bring)}.`;
}
/** One table for a kind, where the page tells everybody to ask at two. */
function onlyHere({ only, says }: FoundStop, a: Answers): string {
  const here = (today: boolean) => only.filter((o) => o.today === today).map((o) => o.tick), all = here(false), left = here(true);
  return [
    ...(all.length ? [says ? `Only one table here says that it buys ${ticksWord(a, all)}.` : `No other table here shows more than a few ${ticksWord(a, all)}.`] : []),
    ...(left.length ? [`No other table here takes ${ticksWord(a, left)} any more today.`] : []),
    ...(only.length ? [`Do not sell ${only.length === ticked(a).length ? "them" : "those"} at the first number.`] : []),
  ].join(" ");
}
function reasonAt({ table, says, kinds, has, narrow }: FoundStop, a: Answers): string {
  if (says) {
    const big = (a.many === "box" || a.many === "lots") && table.says!.bulk;
    return `They say that they buy ${kinds.length ? kindsWord(kinds.slice(0, 3)) : "cards by the box"}.${table.says!.form === "slab" ? " Only the ones in a hard case with a label, so show those." : a.cases === "no" ? "" : table.says!.form === "raw" ? " Only loose cards: keep the ones in a hard case for another table." : a.cases === "yes" ? " Loose, or in a hard case." : ""}${big && kinds.length ? " They take whole boxes too." : ""}${table.line && (isJapanese(a) || narrow) ? inTheirWords(table.line) : ""}${isJapanese(a) ? " Ask if they take old ones." : ""}`;
  }
  const top = has.slice(0, 2), all = `${table.total.toLocaleString("en-US")} cards they have listed here`;
  return `${top[0][1] === table.total ? `All ${all} are ${kindWord(top[0][0])}` : `Of the ${all}, ${and(top.map(([k, n]) => `${n.toLocaleString("en-US")} are ${kindWord(k)}`))}`}. They have not said if they buy, so ask that first.`;
}

// ---- The page with the tables ----

/** The kinds in the box that no table here asks for. */
export function noneFor(none: FoundRoute["none"], a: Answers): string[] {
  const of = (full: boolean) => none.filter((n) => n.full === full).map((n) => n.tick), no = of(false), later = of(true);
  return [
    ...(no.length ? [`No table on ShowSwap here says that it buys ${ticksWord(a, no)}. Ask at any table that has some.`] : []),
    ...(later.length ? [`A table here buys ${ticksWord(a, later)}, but not any more today.`] : []),
  ];
}
/** Before the name of a table there was no room for. */
export const moreFor = (ticks: readonly Tick[], a: Answers, second = false) => `${second ? "For a second opinion on" : "For"} your ${ticksWord(a, ticks)}, ask at`;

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
      ...(ticked(a).includes("pokemon") ? ["any with a shiny picture"] : []), ...(hasSport(a) ? ["players whose name you know"] : []),
      "the ones with sharp corners and no creases",
    ])}.`,
    "Hold them by the edges. Carry them flat, in soft sleeves or between two pieces of stiff card. No rubber bands and no tape.",
    CLEAN,
  ];
}
/** For whoever has one in a hard case. It leads to "What is a card worth?". */
export const CASED = "Cards in a hard case: look up what the same card with the same number sold for.";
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
      ...(isGuess(a) ? [["What they are", "Not known yet"] as [string, string]] : ticked(a).length > BREATH ? [["What is on them", cap(ticksWord(a, ticked(a)).replace(/ cards/g, ""))] as [string, string]] : []),
      ...(isJapanese(a) ? [["Writing", "Japanese"] as [string, string]] : a.year ? [["Year in the small print", open("year") ? "None found" : said("year")] as [string, string]] : []),
      ["In a hard case with a label", a.cases === "yes" ? "At least one" : open("cases") ? "Not sure" : "None"],
      ["How many", open("many") ? "Not counted" : said("many")],
    ],
    wish: a.plan === "sell" ? "Open to selling. Asking at several tables first." : a.plan === "know" ? "Not selling today. Would like to know what these are." : "Asking at several tables before deciding anything.",
    ask: "Please say which cards you would keep apart, and why.",
  };
}
