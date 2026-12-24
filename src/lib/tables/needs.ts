// When a show has something behind a page, by what lies on its tables. One rule for every place that offers one (the list of ways into a
// show, "What now?", the invitation), so that a show with three tables looks small and not abandoned. Pure and light.
import { isFull, type Hall } from "./hall";

/** What there is to work with. */
export interface Floor {
  hall: Hall;
  /** Cards at the tables that are open to a trade. */
  trade: number;
  /** Tables that say what they buy, or have a want list. */
  looking: number;
  /** Tables with two cards or more lying open. */
  open: number;
}
/** With fewer tables than this there is nothing to choose between, or to split among friends. */
export const ENOUGH_TABLES = 4;
/** From so many tables on, a show stands on its own. */
const STANDS = 10;
export const isSmall = (h: Hall): boolean => h.joined < ENOUGH_TABLES && !isFull(h);
/** Small, and it is known that most of the hall is missing. */
export const knownSmall = (h: Hall): boolean => isSmall(h) && h.tables > 0;
/** The organizer's next step is one more vendor. */
export const needsVendors = (h: Hall): boolean => (h.tables ? h.joined * 2 < h.tables && h.joined < STANDS : isSmall(h));

export type Feature = "walk" | "sell" | "loops" | "tradeUp" | "together" | "kids" | "post";
const NEEDS: Record<Feature, (f: Floor) => boolean> = {
  walk: (f) => f.hall.joined > 0,
  sell: (f) => f.hall.joined > 0,
  loops: (f) => f.trade > 0 && f.hall.joined > 1,
  tradeUp: (f) => f.trade > 0 && f.looking > 0,
  together: (f) => !isSmall(f.hall),
  kids: (f) => f.open > 1,
  post: (f) => f.hall.joined > 0,
};
/** Whether opening the page can give anybody anything today. Whoever has something in it already is offered it all the same. */
export const works = (what: Feature, floor: Floor): boolean => NEEDS[what](floor);
