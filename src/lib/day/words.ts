// What the picture says, by rules: the same facts always give the same words, and every sentence is one that the facts prove. The rules
// stand in order of how rarely such a thing happens, so the line on top is the one that could not be about anybody else's day.
// Never written here: that somebody bought, paid, saved or spent, how many cards they did NOT take home (we only know of those that
// went through ShowSwap), or how anybody felt.
import { cardinal } from "@/lib/what-now/numbers";
import type { DayCard, DayFacts, TableFacts, WalkFacts } from "./facts";

export interface DayWords {
  headline: string;
  /** The next best things, strongest first. Never what the headline has said. */
  lines: string[];
}

const Cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const list = (names: readonly string[]) => (names.length < 3 ? names.join(" and ") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);
const one = (n: number, what: string, many = `${what}s`) => `${cardinal(n)} ${n === 1 ? what : many}`;
export function ordinal(n: number): string {
  const tens = n % 100;
  return `${n}${tens > 10 && tens < 14 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
}
/** "the Lugia". Names that bring their own article keep it. */
const the = (name: string) => (/^the\s/i.test(name) ? name : `the ${name}`);
/** Card names, each once. */
const names = (cards: readonly { name: string }[]) => [...new Set(cards.map((c) => c.name))];

/** Two named, the rest counted: "the Lugia, the Gengar and three more". */
function some(cards: readonly { name: string }[], most = 2): string {
  const all = names(cards);
  const shown = all.slice(0, most).map(the);
  // Two copies of one card are two cards.
  const rest = cards.length - shown.length;
  return rest ? `${shown.join(", ")} and ${cardinal(rest)} more` : list(shown);
}

/** Under the headline, what the picture cannot show by itself comes first: the cards and stamps are lying there with their stories on. */
const RANK = ["set", "looks", "searched", "went", "people"];

/** Keeps what was said, in order, and never says a thing twice: a sentence about something that was told already is left out. */
class Telling {
  private readonly said: { text: string; about: string }[] = [];
  private readonly told = new Set<string>();
  new(about: string): boolean { return !this.told.has(about); }
  say(text: string, ...about: string[]): void {
    if (about.some((a) => this.told.has(a))) return;
    for (const a of about) this.told.add(a);
    this.said.push({ text, about: about[0] });
  }
  words(otherwise: string): DayWords {
    const rank = (x: { about: string }) => (RANK.indexOf(x.about.split(":")[0]) + RANK.length + 1) % (RANK.length + 1);
    const [first, ...rest] = this.said;
    return { headline: first?.text ?? otherwise, lines: rest.map((x) => ({ x, n: rank(x) })).sort((a, b) => a.n - b.n).map(({ x }) => x.text) };
  }
}

function walkRules(f: WalkFacts): DayWords {
  const t = new Telling();
  const { stamps, sets, looks } = f;
  const id = (c: DayCard) => `card:${c.id}`;
  /** Cards nothing has been said about yet. */
  const left = () => f.cards.filter((c) => t.new(id(c)));
  const stops = f.walks.flatMap((w) => w.stops);

  for (const s of sets) if (s.total !== null && s.to === s.total) t.say(`${s.name} is complete. All ${s.total}.`, `set:${s.id}`);
  for (const c of left().filter((x) => x.via === "loop" && x.people > 2)) t.say(`It took ${cardinal(c.people)} people to bring ${the(c.name)} home.`, id(c));
  const lot = left().filter((c) => c.via === "lot" && c.people > 1);
  if (lot.length) t.say(`${Cap(cardinal(lot[0].people))} people shared one lot. ${Cap(some(lot))} came home.`, ...lot.map(id));
  for (const c of left().filter((x) => x.gave && x.gave !== x.name)) t.say(`Walked in with ${the(c.gave)}. Walked out with ${the(c.name)}.`, id(c));
  const wanted = left().filter((c) => c.came_for);
  if (wanted.length === 1) t.say(`Came for ${the(wanted[0].name)}. Went home with it.`, id(wanted[0]));
  else if (wanted.length > 1) t.say(`Came for ${some(wanted)}. Went home with ${wanted.length === 2 ? "both" : "them all"}.`, ...wanted.map(id));
  // The quiet day: one card, one booth, and that was the plan.
  if (stamps.length === 1 && stamps[0].came_for && !f.cards.length && stops.length <= 1) t.say("Came for one card and stood in front of it.", `stamp:${stamps[0].id}`, "stops");
  for (const s of sets) t.say(`${s.name}: ${s.from} before the doors opened, ${s.to} after.`, `set:${s.id}`);
  const rest = left();
  if (rest.length) t.say(`${Cap(some(rest, rest.length > 3 ? 1 : 3))} came home${rest.length < f.cards.length ? " too" : ""}.`, ...rest.map(id));
  if (looks.length) t.say(`Looked at ${the(looks[0].name)} for somebody who couldn’t be there.`, "looks");
  if (stamps.length === 1) t.say(`Stood in front of ${the(stamps[0].name)}. It isn’t for sale. That’s the point.`, `stamp:${stamps[0].id}`);
  else if (stamps.length > 1) t.say(`Stood in front of ${some(stamps)}. None of them for sale.`, ...stamps.map((s) => `stamp:${s.id}`));
  const booths = [...new Set(stops.map((s) => s.booth).filter(Boolean))];
  const first = booths[0], last = booths[booths.length - 1];
  if (booths.length > 2) t.say(`${Cap(cardinal(booths.length))} booths, from ${first} to ${last}.`, "stops");
  else if (booths.length === 2) t.say(`From booth ${first} to booth ${last}.`, "stops");
  else if (booths.length === 1) t.say(`One stop, at booth ${first}.`, "stops");
  return t.words("Through the doors, and into the hall.");
}

function tableRules(f: TableFacts): DayWords {
  const t = new Telling();
  const at = f.booth ? ` at booth ${f.booth}` : "";
  if (f.top) t.say(`${f.top.people} people came to see ${the(f.top.name)}.`, "top");
  if (f.searched) t.say(`${Cap(the(f.searched.name))} was the answer to ${f.searched.people} people’s searches.`, "searched");
  if (f.went_count === 1 && f.went[0]) t.say(`${Cap(the(f.went[0].name))} went home with somebody new.`, "went");
  else if (f.went_count > 1 && f.went[0]) t.say(`${Cap(the(f.went[0].name))} went home with somebody new. So did ${cardinal(f.went_count - 1)} more.`, "went");
  if (f.people && f.people !== f.top?.people) t.say(`${f.people} people stopped at the table.`, "people");
  if (f.cards) t.say(`${f.cards} ${f.cards === 1 ? "card" : "cards"} on the table${at}.`, "cards");
  return t.words("One table at the show.");
}

export const dayWords = (f: DayFacts): DayWords => (f.side === "walk" ? walkRules(f) : tableRules(f));

/** "5th show on ShowSwap". We cannot know of others, so it does not say more than that. "" when they left it off. */
export function nthLine(f: Pick<DayFacts, "nth">): string {
  return f.nth < 1 ? "" : f.nth === 1 ? "First show on ShowSwap" : `${ordinal(f.nth)} show on ShowSwap`;
}

/** Under a card on the picture, one or two short lines: "Trade" and "B07, Paldea Pulls". */
export function whence(c: Pick<DayCard, "via" | "from" | "booth" | "people">): string[] {
  const how = { table: "Handed over", hold: "Held for me", trade: "Trade", loop: `${Cap(cardinal(c.people))}-way trade`, lot: "Shared lot" }[c.via];
  const at = [c.booth, c.from].filter(Boolean).join(", ");
  return at ? [how, at] : [how];
}
/** The same in full, for the page. */
export function provenance(c: DayCard): string {
  const at = [c.from, c.booth && `booth ${c.booth}`].filter(Boolean).join(", ");
  switch (c.via) {
    case "table": return at ? `Handed over by ${at}` : "Handed over at the show";
    case "hold": return at ? `Held for you by ${at}` : "Held for you at the show";
    case "trade": return `${c.gave ? `Traded for your ${c.gave}` : "Traded"}${at ? ` with ${at}` : ""}`;
    case "loop": return `${Cap(cardinal(c.people))}-way trade${at ? `, at ${at}` : ""}`;
    case "lot": return `Your part of a lot ${one(c.people, "person", "people")} shared${at ? `, from ${at}` : ""}`;
  }
}
