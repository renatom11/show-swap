// The hall on the home page: what the page sends, and how a card is looked up in it. Pure and small, because every visitor's
// phone loads it: the lookup runs there, without asking the server. It is built in ./build.ts.
import { cardSearchText } from "@/lib/db/text";
import { type FloorMap, type Landmark } from "@/lib/floormap";
import { meantAmong } from "@/lib/search/correct";
import { matchesNeedles, searchNeedles } from "@/lib/search/match";

/** Drawing units per square of the hall. */
export const UNIT = 20;

export type Point = readonly [x: number, y: number];
export interface SceneTable {
  label: string; x: number; y: number;
  vendor: string;
  /** From the door to the front of the table, in squares, only where it turns. */
  path: Point[];
  /** Squares to walk. The nearest table is the one the line goes to first. */
  far: number;
}
export interface SceneCard {
  /** Index in `tables`. */
  at: number;
  name: string; set_name: string; card_number: string; year: number | null; variant: string; grader: string; grade: string; category: string;
  /** Behind the case or in a box: at the show, and not to be seen from the aisle. */
  hidden: boolean;
  /** Not for sale. */
  pc: boolean;
  /** The card's page at the show. 0 in the example. */
  id: number;
}
export interface Scene {
  /** The show it is, or null for the example hall. */
  show: { slug: string; name: string } | null;
  cols: number; rows: number;
  landmarks: Landmark[];
  /** Tables nobody has posted a case for: x, y, x, y, ... */
  plain: number[];
  tables: SceneTable[];
  cards: SceneCard[];
  /** Every card at the show is in `cards`, so "nobody has it" may be said. */
  complete: boolean;
  /** Cards to tap. The first one is shown when the page opens. */
  picks: string[];
  walk: SceneWalk;
}
export interface SceneWalk {
  stops: { at: number; wants: string[] }[];
  path: Point[];
}

/** One table that has it, and the card to show there. */
export interface Hit { at: number; card: SceneCard; /** Other cards at the same table that match too. */ more: number }

const texts = new WeakMap<Scene, string[]>();
function textsOf(scene: Scene): string[] {
  let t = texts.get(scene);
  if (!t) texts.set(scene, t = scene.cards.map((c) => cardSearchText({ ...c, condition: "", cert_number: "" })));
  return t;
}

/** Out of sight before in sight, and of those what can be bought before what is only there to be seen. */
const rank = (c: SceneCard) => (c.hidden ? 2 : 0) + (c.pc ? 0 : 1);

/**
 * The tables that have it, nearest to the door first, by the same rules as the search at a show. A table is shown with a card you
 * could not have seen from the aisle, if it has one: that is what looking it up is for.
 */
export function find(scene: Scene, q: string): Hit[] {
  const needles = searchNeedles(q);
  if (!needles?.length) return [];
  const text = textsOf(scene);
  const by = new Map<number, Hit>();
  scene.cards.forEach((card, i) => {
    if (!matchesNeedles(text[i], needles)) return;
    const hit = by.get(card.at);
    if (!hit) by.set(card.at, { at: card.at, card, more: 0 });
    else {
      hit.more++;
      if (rank(card) > rank(hit.card)) hit.card = card;
    }
  });
  return [...by.values()].sort((a, b) => scene.tables[a.at].far - scene.tables[b.at].far || a.at - b.at);
}

export interface Asked { hits: Hit[]; meant: string }
/** The same, with a slip of the thumb put right when nothing was found. `meant`: what was looked up instead, or "". */
export function ask(scene: Scene, q: string): Asked {
  const hits = find(scene, q);
  const meant = hits.length ? null : meantAmong(q, scene.cards, textsOf(scene));
  return meant?.found ? { hits: find(scene, meant.q), meant: meant.q } : { hits, meant: "" };
}

const mid = (n: number) => (n + 0.5) * UNIT;
/** An SVG path through the middle of those squares. */
export function pathD(points: readonly Point[]): string {
  return points.map(([x, y], i) => `${i ? "L" : "M"}${mid(x)} ${mid(y)}`).join("");
}
/** Squares to walk, given where the way turns. */
export function pathLength(points: readonly Point[]): number {
  return points.slice(1).reduce((n, [x, y], i) => n + Math.abs(x - points[i][0]) + Math.abs(y - points[i][1]), 0);
}

/** The hall again as the route planner wants it. Tables without a case only have to be in the way. */
export function sceneMap(scene: Pick<Scene, "cols" | "rows" | "landmarks" | "plain" | "tables">): FloorMap {
  const booths = scene.tables.map(({ label, x, y }) => ({ label, x, y }));
  for (let i = 0; i < scene.plain.length; i += 2) booths.push({ label: `-${i}`, x: scene.plain[i], y: scene.plain[i + 1] });
  return { cols: scene.cols, rows: scene.rows, landmarks: scene.landmarks, booths };
}
