// "Every dealer writes Koufax, and every customer types Sandy Koufax." After the cards with the whole name come those whose whole name is the
// surname, by themselves and never counted with the others: nobody has said that it is him. Sports only: "Mew" is no surname.
import { gameKey, isSport } from "@/lib/boxes/sets";
import { EITHER, tokenize } from "./match";
import { spansOf } from "./meaning";
import { standing } from "./names";
import { BRANDS } from "./words";

/** Stand before a surname in a search and are no first name. */
const NO_NAME = new Set(`${BRANDS} vintage graded slabbed raw near mint excellent very good fair poor off center slab signed psa bgs cgc sgc mint rookie rookies auto patch jersey refractor silver gold red blue green black white orange purple pink young the and vs card cards base set lot no number chrome mosaic optic update traded`.split(" "));
const JUNIOR = /^(?:jr|sr|junior|senior|ii|iii|iv)$/;
const LETTERS = /^[a-z]{2,}$/;
type Named = { name: string; category: string; set_name?: string };
const MAKERS = new Set(BRANDS.split(" ").filter((w) => !/^(?:score|select|stadium|star|sp|ud|leaf|finest)$/.test(w)).concat("opc", "chee"));
/** A pasted list says no sport: "1960 Topps Yastrzemski rookie #148". Then the maker does. */
const sport = (c: Named) => (c.category.trim() ? isSport(c.category) && gameKey(c.category) !== "non sport" : tokenize(c.set_name).some((w) => MAKERS.has(w)));
const nameOf = (c: Named) => { const t = tokenize(c.name); while (t.length > 1 && JUNIOR.test(t[t.length - 1])) t.pop(); return t; };

/**
 * The surname in a search, and the search without the names before it. `found`: cards that have all of it, which show where the name ends. One that
 * says more than the name, "Robin Yount (creased)", or that somebody filed under no sport, shows only that these two words are a name.
 * `own`: somebody looks among their own cards. There any word before the surname is taken for a first name: a "Puig" in the case is worth a look
 * for "yasiel puig", and a phone without signal has no list of names.
 */
export function surnameIn(q: string, found: readonly Named[], own = false): { surname: string; rest: string } | null {
  const said = q.includes(EITHER) ? [] : tokenize(q);
  if (said.length < 2 || said.length > 8) return null;
  const who = found.filter(sport).map(nameOf).find((n) => n.length > 1 && n.every((w) => said.includes(w)));
  // Nobody here has the whole name: a word that is a first name, or a player's, and the next one.
  const begins = new Set(who ? [] : found.map((c) => nameOf(c).slice(0, 2).join(" ")));
  const at = who ? said.indexOf(who[who.length - 1]) : said.findIndex((w, i) => i > 0 && LETTERS.test(w) && !NO_NAME.has(w) && LETTERS.test(said[i - 1]) && !NO_NAME.has(said[i - 1]) && (found.length ? begins.has(`${said[i - 1]} ${w}`) : own || standing(said[i - 1]) === "known") && !JUNIOR.test(w) && spansOf(said.slice(i - 1, i + 1)).every((s) => !s.ways.length));
  if (at < 1 || said[at].length < 3) return null;
  const first = new Set(who ? who.slice(0, -1) : [said[at - 1]]);
  return { surname: said[at], rest: said.filter((w) => !first.has(w) && !JUNIOR.test(w)).join(" ") };
}
/** Shown on one page; the rest behind "See all". */
export const MOST_ONLY = 4;
export interface SurnameCard { show_card_id: number; name: string; set_name: string; year: number | null; card_number: string; variant: string; grader: string; grade: string; /** Of a raw card. */ condition?: string; vendor_name: string; booth: string }
/** "Gretzky (creased)", "Cash - pinhole": what somebody noted beside the name is no part of it. */
const noRemark = (name: string) => name.replace(/[([][^)\]]*[)\]]?/g, " ").replace(/\s[-–—]\s.*$/, "");
/** The card says that name and no more. */
export const isOnly = (c: Named, surname: string): boolean => sport(c) && nameOf({ ...c, name: noRemark(c.name) }).join(" ") === surname;
