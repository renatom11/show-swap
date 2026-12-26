// A long want list, one line for each want: what is at one show, what is there in another condition only, and what is not. For the page of
// somebody with twelve wants and more, where a panel for each would be ten screens. What to say of a want that matches nothing there is decided
// in ./want-answer, as for a short list.
import { showPhase, type Clock } from "@/lib/format";
import { cardGradeLine } from "@/components/format";
import type { Intent, Show, Want } from "@/lib/types";
import type { GlobalCaseEntry } from "./case";
import type { Hall } from "@/lib/tables/hall";
import { hallOf } from "./knock";
import { getShow } from "./shows";
import { wantAnswers, type WantAnswer } from "./want-answer";
import { caseMatcher, setWords } from "./want-match";
import { saysSport, twinsOf } from "./want-twins";
import { openCards, placed } from "./wants";

export interface WantPlace { href: string; booth: string; vendor: string; /** "PSA 9", "LP": said where it is not the one they want. */ label: string }
export interface WantLine { want: Want; /** Tables at this show that have it, or cards in another condition, and the first few of them. */ count: number; places: WantPlace[]; /** What to say when it matches nothing here. */ answer?: WantAnswer; /** The first other show that has one. */ elsewhere: Show | null; /** The card is here, and does not say the set they want. */ unsaid?: string; /** It is on their list twice: the line that counts. */ twin?: string }
export interface WantLines { /** The show it is about. Null: no show has any of it. */ show: Show | null; live: boolean; /** Its tables, and how many have listed a card. */ hall: Hall | null; here: WantLine[]; /** At a table here, and none of them is for sale. */ look: WantLine[]; /** Listed here, and none of them was brought. */ home: WantLine[]; other: WantLine[]; none: WantLine[] }
/** Tables of one want that are named. */
const PLACES = 4;
const place = (e: GlobalCaseEntry): WantPlace => ({ href: `/shows/${e.show_slug}/cards/${e.show_card_id}`, booth: e.booth, vendor: e.vendor_name, label: [cardGradeLine(e), e.intent === "pc" && "not for sale"].filter(Boolean).join(", ") });
const brought = (c: { location: string }) => c.location !== "off_site";
const forSale = (c: { intent: Intent }) => c.intent !== "pc";

/** `slug`: the show somebody chose. Otherwise the one that is on, or else the first that has one of these cards. */
export function wantLines(wants: readonly Want[], at?: Clock, slug = ""): WantLines {
  const cards = openCards(wants, at), find = caseMatcher(cards);
  const hits = wants.map((w) => find(w).filter((c) => w.show_id === null || c.show_id === w.show_id));
  // Soonest first, as openCards gives them. With no match anywhere, the show that has one in another condition.
  const met = new Set(hits.flat().map((c) => c.show_id)), all = [...new Set(cards.map((c) => c.show_id))].filter((id) => met.has(id)).map((id) => getShow(id)!);
  const near = () => { const c = [...wantAnswers(wants, at).values()].flatMap((a) => a.cards)[0]; return c ? getShow(c.show_id) : null; };
  const show = all.find((s) => s.slug === slug) ?? all.find((s) => showPhase(s, at) === "live") ?? all[0] ?? near();
  // One table is one place of it, however many copies lie there. One that is only there to be seen is named where there is no other.
  const some = hits.map((l) => { const all = l.filter((c) => c.show_id === show?.id), there = all.filter(brought), at = there.length ? there : all, sale = at.filter(forSale); return sale.length ? sale : at; });
  const here = some.map((l) => [...new Map(l.reverse().map((c) => [c.owner_id, c])).values()].reverse());
  const answers = wantAnswers(wants.filter((w, i) => !here[i].length).map((w) => (show && w.show_id === null ? { ...w, show_id: show.id } : w)), at);
  const entries = new Map(placed(here.flatMap((l) => l.slice(0, PLACES))).map((e) => [e.show_card_id, e]));
  const out: WantLines = { show, live: show !== null && showPhase(show, at) === "live", hall: show && hallOf(show), here: [], look: [], home: [], other: [], none: [] };
  wants.forEach((want, i) => {
    const answer = answers.get(want.id), other = hits[i].find((c) => c.show_id !== show?.id), elsewhere = all.find((s) => s.id === other?.show_id) ?? null;
    if (!answer) {
      const at = here[i].slice(0, PLACES).flatMap((c) => entries.get(c.show_card_id) ?? []);
      out[!here[i].some(brought) ? "home" : here[i].some(forSale) ? "here" : "look"].push({ want, count: here[i].length, places: at.map(place), elsewhere, unsaid: setWords(want.query, ...at) });
    }
    // A slip put right is another word, not another condition: that is a question for them.
    else out[!answer.count || answer.slip ? "none" : answer.home ? "home" : "other"].push({ want, count: answer.count, places: answer.cards.map(place), answer, elsewhere });
  });
  const twins = twinsOf(wants);
  for (const list of [out.here, out.look, out.home, out.other, out.none]) {
    for (const same of Map.groupBy(list, (l) => twins.get(l.want.id)).values()) {
      const [first, ...more] = [...same].sort((a, b) => Number(saysSport(b.want.query)) - Number(saysSport(a.want.query)));
      for (const l of more) l.twin = first.want.query;
    }
  }
  return out;
}
