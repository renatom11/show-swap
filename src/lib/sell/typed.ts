// A card that was written down in one go, "gengar vmax alt fusion strike lp" or "charizard ex 199/165", read as the search reads it:
// nicknames, set abbreviations, names in other languages and slips of the thumb. For cards in My cards that have a name and nothing else,
// and for lines on a selling list. Server only: the tables of names are big.
import { isSport } from "@/lib/boxes/sets";
import { norm } from "@/lib/pricing/cardtext";
import { edits } from "@/lib/search/edits";
import { properWords } from "@/lib/search/meaning";
import { speciesNames, standing } from "@/lib/search/names";
import { MISSPELLED } from "@/lib/search/words";
import { MAKERS, readLine } from "@/lib/tables/line";
import { townsOf } from "@/lib/taste/towns";
import { whichSport } from "./limits";
import { BIG_ERA, kindsOf, thingOfLine, type KindOf, type Thing } from "./kinds";

/** "199/165": sets since Sun & Moon by the number they count to. A name is one set; "sv" is an era; "new" is several eras. */
const COUNTS: Record<string, string> = {
  145: "Guardians Rising", 156: "Ultra Prism", 168: "Celestial Storm", 70: "Dragon Majesty", 214: "sm", 181: "Team Up", 236: "sm", 68: "Hidden Fates", 73: "new", 131: "new",
  202: "Sword & Shield", 192: "Rebel Clash", 189: "swsh", 185: "Vivid Voltage", 72: "Shining Fates", 163: "Battle Styles", 198: "new", 203: "Evolving Skies", 264: "Fusion Strike", 172: "Brilliant Stars", 78: "Pokemon GO", 196: "Lost Origin", 195: "Silver Tempest", 159: "new",
  193: "Paldea Evolved", 197: "Obsidian Flames", 165: "151", 182: "sv", 91: "Paldean Fates", 167: "Twilight Masquerade", 64: "Shrouded Fable", 142: "Stellar Crown", 191: "Surging Sparks", 86: "sv", 132: "Mega Evolution", 94: "Phantasmal Flames",
};
/** What is only printed on cards of one era. The first that fits counts. */
const MARKS: [RegExp, string][] = [
  [/\bmega\b.*\b(ex|sir|ir)\b/, "me"], [/\b(sir|sar|special illustration|illustration rare)\b/, "sv"], [/\b(vmax|vstar|v union|(trainer|galarian) gallery)\b/, "swsh"], [/\bgx\b|\btag team\b/, "sm"], [/\b\w{3,} v\b/, "swsh"],
  [/\bgold star\b/, "ex"], [/\blv ?x\b/, "dp"], [/\b(1st edition|first edition|shadowless)\b/, "wotc"],
];
/** Sets whose names are ordinary words: only next to a Pokémon. */
const ORDINARY = /\b(jungle|emerald|platinum|triumphant|undaunted|unleashed|generations|celebrations|evolutions)\b/;
const TRAINERS = /\b(iono|lillie|marnie|erika|misty|cynthia|acerola|giovanni|mew|pokemon|pkmn)\b/;
const NOT_THE_CARD = /\b(nm|lp|mp|hp|dmg|mint|near mint|raw|psa|bgs|cgc|sgc|\d{1,2}(?: 5)?(?= *$))\b/g;
let names: Set<string> | null = null;
const species = () => (names ??= new Set(speciesNames()));
const slips = new Map(Object.entries(MISSPELLED));

/** "grenninja" is Greninja. Only a word that is none, and one letter away from one name. */
function spelled(w: string): string {
  if (slips.has(w)) return slips.get(w)!;
  if (w.length < 5 || !/^[a-z]+$/.test(w) || species().has(w) || standing(w) !== "none") return w;
  const near = [...species()].filter((s) => s[0] === w[0] && Math.abs(s.length - w.length) < 2 && edits(w, s, 1) <= 1);
  return near.length === 1 ? near[0] : w;
}
/** Without what a search would not find on the card: its condition and its grade, as they are read on the quick table. */
export function cardWords(said: string): string {
  const r = readLine(said, 300);
  if (r.condition || r.grade) said = [r.year, r.name, r.card_number].filter(Boolean).join(" ");
  return properWords(norm(said).replace(NOT_THE_CARD, " ").split(" ").filter(Boolean).map(spelled)).join(" ");
}

const unclear = (k: Pick<KindOf, "kinds">) => !k.kinds.length || k.kinds[0] === "pokemon";
/** A thing that does not say enough, with what its words mean. `hall`: what cards at the show with those words are, when they are all one kind. */
export function readTyped(t: Thing, said: string, hall: (words: string) => KindOf | null = () => null): Thing {
  if (!t.slab && /\b(psa|bgs|cgc|sgc) ?\d/.test(norm(said))) t = { ...t, slab: true };
  if (!unclear(t)) return t;
  const words = cardWords(said), line = thingOfLine("", words), took = (k: KindOf): Thing => ({ ...t, kinds: k.kinds, era: k.era, set: k.set || t.set, setName: k.setName || t.setName, year: k.year ?? t.year, words: `${t.words} ${words} ${norm(k.setName)}`.trim(), towns: t.towns.length ? t.towns : line.towns });
  if (!unclear(line)) return took(line);
  if (t.kinds.length || line.kinds.length || TRAINERS.test(words) || words.split(" ").some((w) => species().has(w)) || MARKS.slice(0, 4).some(([re]) => re.test(words))) {
    const [, no, of] = /\b[a-z]{0,3}0*(\d{1,3}) ?\/ ?[a-z]{0,3}0*(\d{1,3})\b/i.exec(said) ?? [], mark = MARKS.find(([re]) => re.test(words))?.[1] ?? "";
    // Old sets count to the same numbers. Past the count, past 170, or with a mark of a new card, it is the new one.
    const count = of && (Number(no) > Number(of) || Number(of) > 170 || BIG_ERA[mark] === "new") ? COUNTS[of] ?? "" : /\b151\b/.test(words) && !no ? "151" : ORDINARY.exec(words)?.[0] ?? "";
    const era = BIG_ERA[count] ? count : mark, set = count && count !== "new" && !BIG_ERA[count] ? count : "";
    const k = kindsOf({ name: said, category: "Pokemon", set_name: set, year: null });
    if (!unclear(k) || k.kinds[0] === "pokemon:jp") return took(k);
    if (era || count === "new") return took({ ...k, kinds: [`pokemon:${BIG_ERA[era] ?? "new"}`], era });
    const year = Number(/\b(199\d|20[0-4]\d)\b/.exec(words)?.[0] ?? 0) || t.year;
    if (year && year !== 2003) return took({ ...k, kinds: [`pokemon:${year < 2003 ? "old" : year < 2017 ? "mid" : "new"}`], year });
    return took(hall(words) ?? k);
  }
  const k = hall(words), found = k ? took(k) : t;
  // "1957 Topps Unitas": whatever the sport is, it is old, and "Vintage sports, before 1980" is for it.
  return found.year && found.year < 1980 && !found.kinds.includes("sport:old") && MAKERS.test(said) && (!k || isSport(k.kinds[0])) ? { ...found, kinds: [...found.kinds, "sport:old"], era: "old" } : found;
}
/** Who is on most cards from before 1980, for a hall that has none of them. Nobody who is not listed is guessed at. */
const PLAYED: Record<string, string> = {
  baseball: "al kaline|johnny bench|mickey mantle|willie mays|hank aaron|roberto clemente|sandy koufax|bob gibson|pete rose|nolan ryan|reggie jackson|tom seaver|ernie banks|frank robinson|brooks robinson|jackie robinson|ted williams|stan musial|yogi berra|whitey ford|warren spahn|harmon killebrew|carl yastrzemski|willie mccovey|willie stargell|joe morgan|rod carew|thurman munson|steve carlton|juan marichal|lou brock|duke snider|roger maris|babe ruth|lou gehrig|ty cobb|satchel paige|george brett|robin yount|mike schmidt",
  football: "johnny unitas|jim brown|bart starr|joe namath|roger staubach|terry bradshaw|walter payton|gale sayers|dick butkus|fran tarkenton|oj simpson|franco harris|tony dorsett|ken stabler|don meredith|len dawson",
  basketball: "wilt chamberlain|bill russell|jerry west|oscar robertson|elgin baylor|julius erving|kareem abdul jabbar|lew alcindor|pete maravich|walt frazier|john havlicek|willis reed|bill walton|rick barry|george mikan|bob cousy",
  hockey: "gordie howe|bobby orr|bobby hull|jean beliveau|maurice richard|guy lafleur|phil esposito|bobby clarke|stan mikita|ken dryden|terry sawchuk|jacques plante|tony esposito|gilbert perreault|marcel dionne",
};
const playedBy = (name: string): string => Object.keys(PLAYED).find((s) => PLAYED[s].split("|").some((p) => ` ${name} `.includes(` ${p} `))) ?? "";
/** "1965 Topps Al Kaline", tapped as vintage sports: the cards of that name in the hall say which sport, or the list above. Unknown stays unknown. */
export function withSport(t: Thing, said: string, hall: (words: string) => KindOf | null): Thing {
  if (!t.key.startsWith("l") || !isSport(t.kinds[0] ?? "")) return t;
  const name = cardWords(readLine(said, 300).name).replace(MAKERS, " ").replace(/\b(?:rookie|rc|(?:18|19|20)\d\ds?|[2-9]0s)\b/g, " ").replace(/\s+/g, " ").trim();
  // A card in My cards knows where its player is from, and so does a line: "Detroit baseball" is for Kaline.
  if (name && !t.towns.length) t = { ...t, towns: townsOf(name) };
  if (!whichSport(t)) return t;
  const sport = playedBy(name) || (name && hall(name)?.kinds[0]);
  return sport && isSport(sport) && sport !== "sport:old" ? { ...t, kinds: [sport, "sport:old"] } : t;
}
/** Somebody has to say what it is, or at least from which years. */
export const isUnclear = (t: Thing) => unclear(t);
