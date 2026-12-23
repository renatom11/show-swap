// Who stands behind which table and what they bring. The names, booths and words people read are in src/lib/demo/floor.ts.
import type { Item } from "./make";
import { DOLLAR } from "./sports";

export interface Pool { share: number; of: (i: Item) => boolean; from: number; to: number; but?: (i: Item) => boolean; /** No more of what everybody likes than of the rest. */ even?: boolean }
export interface Table {
  user: string; cards: number;
  /** How many of them are slabs, of 1; how many the vendor keeps; how many are open to trade. */
  slabs: number; keeps: number; trades: number;
  raw: Pool[]; graded?: Pool[]; worn?: boolean; many?: number; showcase?: boolean; fillsHoles?: boolean;
  later?: boolean; laterShare?: number; past?: number;
}

const P = (i: Item) => i.game === "Pokemon";
const modern = (i: Item) => P(i) && !i.jp && i.era === "new";
const middle = (i: Item) => P(i) && !i.jp && i.era === "middle";
const vintage = (i: Item) => P(i) && !i.jp && i.era === "old";
const wotc = (i: Item) => vintage(i) && i.year <= 2003 && !/Ruby|Sandstorm|Dragon/.test(i.set);
const cards = (i: Item) => vintage(i) && (/Expedition|Aquapolis|Skyridge/.test(i.set) || i.year >= 2003);
const japanese = (i: Item) => P(i) && i.jp;
const chase = (i: Item) => /illustration|alternate|secret|hyper|gallery|radiant|shiny|ultra rare|special art|mega/i.test(`${i.variant} ${i.rarity} ${i.set}`);
const grail = (i: Item) => /charizard|pikachu|umbreon|espeon|eevee|sylveon|gengar|mewtwo|mew\b|rayquaza|lugia|dragonite|gyarados|blastoise|venusaur|shining|crystal|celebi|suicune|alakazam|ho-oh/i.test(i.name) && !/reverse/i.test(i.variant);
const game = (g: string) => (i: Item) => i.game === g;
const tag = (g: string, t: string) => (i: Item) => i.game === g && i.tags.includes(t);
const pool = (share: number, of: (i: Item) => boolean, from: number, to: number, more: Partial<Pool> = {}): Pool => ({ share, of, from, to, ...more });
const dollar = new Set(DOLLAR.map((d) => `${d.game}|${d.set}|${d.year}|${d.name}|${d.dollars}`));

export const TABLES: Table[] = [
  // Tables the demo had before.
  { user: "vintage", cards: 190, slabs: 0.38, keeps: 0.05, trades: 0.35, raw: [pool(8, wotc, 2, 400), pool(2, cards, 3, 250)], graded: [pool(8, wotc, 15, 900), pool(2, cards, 20, 700)], fillsHoles: true, later: true, laterShare: 0.35, past: 0.12 },
  { user: "modern", cards: 380, slabs: 0.2, keeps: 0.04, trades: 0.3, raw: [pool(6, modern, 0.75, 30), pool(4, (i) => modern(i) && chase(i), 2, 220)], graded: [pool(1, (i) => modern(i) && chase(i), 15, 500)], past: 0.1 },
  { user: "hoops", cards: 45, slabs: 0.9, keeps: 0.05, trades: 0.3, raw: [pool(1, game("Basketball"), 8, 400)], later: true, laterShare: 0.4, past: 0.2 },
  { user: "gridiron", cards: 95, slabs: 0.6, keeps: 0.04, trades: 0.3, raw: [pool(5, tag("Football", "rookie"), 3, 160), pool(3, game("Baseball"), 3, 120)], later: true, laterShare: 0.4, past: 0.15 },
  { user: "corner", cards: 95, slabs: 0.42, keeps: 0.06, trades: 0.12, worn: true, raw: [pool(1, (i) => i.game === "Baseball" && i.year < 1980, 6, 420)], graded: [pool(1, (i) => i.game === "Baseball" && i.year < 1980, 40, 1300)] },
  { user: "tolkien", cards: 150, slabs: 0.05, keeps: 0.03, trades: 0.45, raw: [pool(7, (i) => i.game === "Magic" && i.modern, 1, 90), pool(3, (i) => i.game === "Magic" && !i.modern, 2, 160)], later: true, laterShare: 0.35 },
  { user: "millennium", cards: 115, slabs: 0.18, keeps: 0.04, trades: 0.4, raw: [pool(5, (i) => i.game === "Yu-Gi-Oh" && !i.modern, 1, 160), pool(5, (i) => i.game === "Yu-Gi-Oh" && i.modern, 0.75, 80)], graded: [pool(1, (i) => i.game === "Yu-Gi-Oh", 15, 400)] },
  { user: "grandline", cards: 190, slabs: 0.23, keeps: 0.03, trades: 0.35, raw: [pool(1, game("One Piece"), 0.75, 260)], graded: [pool(1, game("One Piece"), 25, 700)], later: true, laterShare: 0.35, past: 0.15 },
  { user: "kickoff", cards: 38, slabs: 0.35, keeps: 0.05, trades: 0.3, raw: [pool(1, game("Soccer"), 1, 90)] },
  { user: "paddock", cards: 26, slabs: 0.35, keeps: 0.06, trades: 0.3, raw: [pool(1, game("Racing"), 1, 90)] },
  { user: "inkwell", cards: 105, slabs: 0.1, keeps: 0.03, trades: 0.45, raw: [pool(7, game("Lorcana"), 0.75, 40), pool(3, game("Lorcana"), 40, 400)], graded: [pool(1, game("Lorcana"), 30, 400)] },
  { user: "squared", cards: 12, slabs: 0.35, keeps: 0.05, trades: 0.3, raw: [pool(1, game("Wrestling"), 1, 40)] },
  { user: "octagon", cards: 14, slabs: 0.35, keeps: 0.05, trades: 0.3, raw: [pool(1, game("UFC"), 1, 40)] },
  { user: "lucille", cards: 15, slabs: 0.3, keeps: 0.1, trades: 0.1, worn: true, raw: [pool(1, game("Non-sport"), 1, 200)] },
  { user: "marvels", cards: 18, slabs: 0.3, keeps: 0.05, trades: 0.2, raw: [pool(1, game("Marvel"), 1, 90)] },
  { user: "courtside", cards: 32, slabs: 0.35, keeps: 0.06, trades: 0.3, raw: [pool(1, (i) => /WNBA/.test(i.set), 1, 260)] },
  { user: "flesh", cards: 38, slabs: 0, keeps: 0.03, trades: 0.5, raw: [pool(1, game("Flesh and Blood"), 0.75, 90)] },
  { user: "holocron", cards: 45, slabs: 0.05, keeps: 0.03, trades: 0.4, raw: [pool(1, game("Star Wars Unlimited"), 0.75, 90)], graded: [pool(1, game("Star Wars Unlimited"), 20, 300)] },
  { user: "tigerstripe", cards: 60, slabs: 0.22, keeps: 0.07, trades: 0.2, raw: [pool(8, (i) => i.game === "Baseball" && /trammell|whitaker|morris|parrish|gibson|cabrera|verlander|clark|mcgonigle|keith|jobe|jung|fidrych|kaline|mclain|torkelson|mize/i.test(i.name) && i.name !== "Bob Gibson", 0.5, 60)], graded: [pool(1, (i) => i.game === "Baseball" && /trammell|cabrera|mcgonigle|kaline|fidrych|kirk gibson/i.test(i.name), 4, 80)], past: 0.1 },
  { user: "dollarbox", cards: 330, slabs: 0, keeps: 0, trades: 0.12, many: 0.55, raw: [pool(5, (i) => modern(i) || middle(i), 0.4, 3, { even: true }), pool(4, (i) => dollar.has(`${i.game}|${i.set}|${i.year}|${i.name}|${i.dollars}`), 0.4, 3, { even: true })] },
  { user: "gridlock", cards: 42, slabs: 0.2, keeps: 0.3, trades: 0.08, worn: true, raw: [pool(1, (i) => i.game === "Football" && !i.modern, 1, 60)] },
  // New ones.
  { user: "slabwall", cards: 82, slabs: 1, keeps: 0.04, trades: 0.25, raw: [pool(5, (i) => modern(i) && chase(i), 30, 1300), pool(2, wotc, 40, 1200), pool(2, (i) => japanese(i) && chase(i), 25, 500), pool(1, game("One Piece"), 60, 900)], later: true, laterShare: 0.5, past: 0.25 },
  { user: "oldrod", cards: 135, slabs: 0.4, keeps: 0.05, trades: 0.25, raw: [pool(6, cards, 2, 300), pool(3, wotc, 3, 160), pool(1, (i) => middle(i) && i.year < 2017, 4, 80)], graded: [pool(7, cards, 20, 900), pool(3, wotc, 20, 500)], later: true, laterShare: 0.3 },
  { user: "tokyo", cards: 205, slabs: 0.29, keeps: 0.04, trades: 0.3, raw: [pool(6, (i) => japanese(i) && chase(i), 1, 180), pool(4, japanese, 0.75, 20)], graded: [pool(1, (i) => japanese(i) && chase(i), 15, 600)], later: true, laterShare: 0.3 },
  { user: "reverse", cards: 400, slabs: 0.07, keeps: 0.03, trades: 0.3, many: 0.35, raw: [pool(7, modern, 0.75, 12), pool(2, (i) => modern(i) && chase(i), 2, 60), pool(1, middle, 1, 25)], graded: [pool(1, (i) => modern(i) && chase(i), 12, 120)], later: true, laterShare: 0.22 },
  { user: "fullart", cards: 170, slabs: 0.38, keeps: 0.04, trades: 0.45, raw: [pool(1, (i) => modern(i) && chase(i), 4, 420)], graded: [pool(1, (i) => modern(i) && chase(i), 20, 700)], past: 0.15 },
  { user: "sleeves", cards: 215, slabs: 0.18, keeps: 0.04, trades: 0.35, many: 0.25, raw: [pool(5, middle, 1, 60), pool(4, modern, 0.75, 25), pool(1, vintage, 1, 20)], graded: [pool(6, middle, 15, 350), pool(4, (i) => modern(i) && chase(i), 15, 160)] },
  { user: "rookies", cards: 155, slabs: 0.5, keeps: 0.03, trades: 0.3, raw: [pool(9, tag("Basketball", "rookie"), 2, 160), pool(1, (i) => i.game === "Basketball" && !i.modern, 2, 60)], graded: [pool(8, tag("Basketball", "rookie"), 6, 260), pool(2, (i) => i.game === "Basketball" && !i.modern, 5, 200)], later: true, laterShare: 0.35, past: 0.12 },
  { user: "honolulu", cards: 145, slabs: 0.45, keeps: 0.05, trades: 0.25, raw: [pool(6, tag("Football", "lions"), 1, 100), pool(4, tag("Football", "rookie"), 2, 120)], graded: [pool(5, tag("Football", "lions"), 5, 100), pool(5, tag("Football", "rookie"), 9, 200)], later: true, laterShare: 0.35, past: 0.12 },
  { user: "zamboni", cards: 42, slabs: 0.4, keeps: 0.05, trades: 0.25, raw: [pool(1, game("Hockey"), 1, 250)] },
  { user: "ortegas", cards: 235, slabs: 0.36, keeps: 0.03, trades: 0.3, raw: [pool(4, modern, 1, 60), pool(1, vintage, 2, 60), pool(1, japanese, 1, 50), pool(1.5, game("Basketball"), 1, 60), pool(1.5, game("Football"), 1, 60), pool(1, game("Baseball"), 1, 60), pool(0.7, game("One Piece"), 1, 60), pool(0.5, game("Yu-Gi-Oh"), 1, 40), pool(0.4, game("Lorcana"), 1, 40), pool(0.4, game("Hockey"), 1, 60)], graded: [pool(5, (i) => modern(i) && chase(i), 15, 250), pool(2, vintage, 15, 200), pool(2, tag("Basketball", "rookie"), 6, 120), pool(2, tag("Football", "rookie"), 6, 120), pool(1, game("Baseball"), 6, 120)] },
  { user: "theo", cards: 46, slabs: 0.04, keeps: 0.12, trades: 0.85, many: 0.1, raw: [pool(1, (i) => modern(i) || (middle(i) && i.dollars < 8), 0.75, 14)], graded: [pool(1, (i) => modern(i) && chase(i), 12, 40)] },
  { user: "keeper", cards: 36, slabs: 0.9, keeps: 0.38, trades: 0.6, showcase: true, raw: [pool(5, (i) => wotc(i) && grail(i), 150, 3000), pool(3, (i) => cards(i) && grail(i), 150, 2500), pool(2, (i) => modern(i) && chase(i) && grail(i), 200, 1500)] },
];
