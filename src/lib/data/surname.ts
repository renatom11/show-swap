// "1955 Topps Clemente rc": anybody behind the table knows who that is, and a visitor who types "roberto clemente" does not find it. So a sports
// card that says one word of a name is asked about, with a tap: "Roberto Clemente?". Nothing is changed without that tap, and nobody is
// guessed: the names are those on the cards of this show and the few in src/lib/taste/towns.ts. Whoever is in neither gets no question.
import { isSport } from "@/lib/boxes/sets";
import { norm } from "@/lib/pricing/cardtext";
import { playersCalled } from "@/lib/taste/towns";
import { whoOf } from "@/lib/taste/traits";
import { openCases } from "./sheets";

/** With more to choose from, writing the name is quicker. */
export const MOST_NAMES = 4;
const AS_WRITTEN: Record<string, string> = { tj: "TJ", cj: "CJ", oneal: "O’Neal", jamarr: "Ja’Marr", lamelo: "LaMelo", lebron: "LeBron", dak: "Dak", de: "De", la: "La" };
const written = (key: string) => key.split(" ").map((w) => (AS_WRITTEN[w] ?? w[0].toUpperCase() + w.slice(1)).replace(/^Mc([a-z])(?=[a-z]{2})/, (_, c: string) => `Mc${c.toUpperCase()}`)).join(" ");

/** The people somebody can mean by a name of one word, those called that by surname first. Empty when the name says enough, or nobody fits. */
export function whoIsMeant(showId: number, card: { name: string; category: string; set_name: string }): string[] {
  const said = whoOf(card.name, true)?.key ?? "";
  // A maker of sports cards, or a sport: "Pikachu" is a whole name.
  if (!/^[a-z]{3,}$/.test(said) || !(card.category ? isSport(card.category) : card.set_name)) return [];
  const found = new Map<string, { label: string; n: number }>();
  for (const c of openCases(showId)) for (const l of c.cards) {
    if (!l.name.toLowerCase().includes(said) || !isSport(l.category)) continue;
    const who = whoOf(l.name, true)!, words = who.key.split(" ");
    // "Jordan and Pippen" and "Jordan Checklist" are no people.
    if (!words.includes(said) || words.length < 2 || words.length > 3 || /\b(and|vs|lot|team|checklist|box|pack|set|rookies?|cards?|auto|patch|refractor|leaders|all|topps|fleer|bowman|donruss|prizm)\b/.test(who.key)) continue;
    const had = found.get(who.key);
    if (had) had.n++; else found.set(who.key, { label: who.label, n: 1 });
  }
  for (const key of playersCalled(said)) if (!found.has(key)) found.set(key, { label: written(key), n: 0 });
  // Cards of the vendor that say no more than this one are no answer, and "L. Clemente" none that somebody could tap.
  const all = [...found].map(([key, v]) => ({ ...v, last: Number(norm(key).split(" ").at(-1) === said) }));
  return all.sort((a, b) => b.last - a.last || b.n - a.n || a.label.localeCompare(b.label)).slice(0, MOST_NAMES).map((x) => x.label);
}
