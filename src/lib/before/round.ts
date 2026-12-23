// What the round "Before the doors" is made of, for the server, the page and the copy on the phone (src/lib/data/before.ts). Pure.
import type { FloorMap } from "@/lib/floormap";
import type { PriceSource } from "@/lib/pricing/types";
import type { Cell, RoutePlan } from "@/lib/route";

export const BUDGETS = [10, 20, 40] as const;
export const USUAL = 20;
export const MAX_TABLES = 8;
/** Two dealers who both set up talk shorter than a visitor does. */
export const MINUTES_PER_TABLE = 4;
export const MAX_LINE = 80;

/** both: each has what the other looks for. asked: somebody told this vendor. customers: three or more of theirs. they: they buy it.
 *  mine: this vendor looks for it. fits: only a filler. */
export type Reason = "both" | "asked" | "customers" | "they" | "mine" | "fits";
export const LABEL: Record<Reason, string> = {
  both: "You both have what the other looks for", asked: "You were asked for this", customers: "Your customers want this", they: "They buy what you have", mine: "You look for this", fits: "It fits what you sell",
};
export interface BeforeCard {
  /** Of the show card. */
  id: number;
  name: string;
  /** "PSA 9 · Neo Genesis · #17/111" */
  line: string;
  value: { cents: number; source: PriceSource } | null;
  /** What says so: "on your want list", "3 or more of your customers". */
  why: string;
}
export interface BeforeTable {
  id: number;
  name: string;
  booth: string;
  reason: Reason;
  /** What they say to dealers. `welcome` without a line is a yes too. */
  welcome: boolean;
  line: string;
  /** Cards of theirs to look at, and cards of one's own to bring along. */
  get: BeforeCard[];
  bring: BeforeCard[];
}
export interface BeforeRound {
  budget: number;
  /** All of it, talking included, and back at one's own table. */
  minutes: number;
  /** In walking order. */
  stops: { id: number; /** Its label on the map. "": it is not on it. */ label: string; path: Cell[] }[];
}
export interface BeforeView {
  v: 1;
  /** Whose it is. */
  who: number;
  slug: string;
  show: string;
  timezone: string;
  /** Instants. `until`: when the doors open. */
  at: number;
  until: number;
  said: boolean;
  example: boolean;
  booth: string;
  tables: BeforeTable[];
  rounds: BeforeRound[];
  /** Been to since the round began: this table's people share the list. */
  been: { id: number; name: string; booth: string }[];
  /** Others that say dealers are welcome, and are not on the round. */
  welcoming: { id: number; name: string; booth: string; line: string }[];
  map: FloorMap | null;
  start: RoutePlan["start"];
}
/** Said as at least this many, so that one person more or less is no news about anybody. */
export const crowdWords = (people: number) => `${[20, 10, 5].find((n) => people >= n) ?? 3} or more of your customers`;
