// Writes src/lib/demo/floor-data.ts: what thirty-odd tables bring to the demo shows. See README, "The demo's cards".
//   npx tsx scripts/demo-floor/make.ts <folder for what is fetched>
// The same folder gives the same file. Once a version of the file is on a live site, databases that have it do not read it again.
import fs from "node:fs";
import { normalizeText } from "@/lib/db/text";
import { tokenize } from "@/lib/search/match";
import { BASEBALL, BASEBALL_OLD, BASKETBALL, FOOTBALL, FOOTBALL_OLD, HOCKEY, ODD, SOCCER, TIGERS, WNBA, type Item as Sport } from "./sports";
import { cacheIn, dexSet, groups, OTHERS, POKEMON, prices, products } from "./sources";
import { TABLES, type Pool, type Table } from "./tables";

export interface Item extends Sport {
  jp: boolean; era: "old" | "middle" | "new"; rarity: string; group: string;
  /** TCGdex: made from the set's folder and the number. A number: TCGplayer's product. */
  picture: string; dexFolder: string;
}
const NOTHING = { jp: false, era: "new" as const, rarity: "", picture: "", dexFolder: "" };

let state = 20_261_223;
const roll = () => { state = (Math.imul(state, 1_103_515_245) + 12_345) >>> 0; return ((state >>> 8) % 1_000_000) / 1_000_000; };

// ---- What there is ----

/** Where the published date is not the year on the cards. 0: promos of several years, so none is given. */
const YEARS: Record<number, number> = { 22881: 0, 255: 2002, 1819: 2002, 249: 2002, 259: 2002, 241: 2003, 243: 2003, 165: 2003, 237: 2004, 294: 2002, 298: 2002, 1423: 0, 2576: 0, 22872: 0, 24451: 0, 1418: 0, 2545: 0, 1861: 0, 17675: 0 };
const setName = (name: string) =>
  name.replace(/^Universes Beyond: (The Lord of the Rings: )?/, "").replace(/^(?!TAG)[A-Za-z]{0,5}\d{0,3}[A-Za-z+.]{0,3}(-[A-Z]{1,3}\d{0,2})?: /, "").replace(/^High Class Pack: /, "").replace(/ \((Worldwide English|25th Anniversary Edition)\)$/, "");
const SPECIAL = /illustration|art rare|hyper|futuristic|pikachu rare|mega attack|shiny|amazing|radiant|ace spec|double rare|triple|black white|classic|character/i;
const same = (a: string, b: string) => { const x = normalizeText(a).split(" ")[0], y = normalizeText(b).split(" ")[0]; return x === y || normalizeText(a).startsWith(y); };
const bare = (n: string) => n.split("/")[0].replace(/^([A-Za-z]*)0+(?=\d)/, "$1").toLowerCase();

async function listed(category: number, game: string, id: number, dexId = ""): Promise<Item[]> {
  const group = (await groups(category)).find((g) => g.groupId === id)!;
  const dex = dexId ? await dexSet(dexId) : null;
  const year = YEARS[id] ?? Number((dex?.releaseDate ?? group.publishedOn).slice(0, 4));
  const jp = category === 85;
  const byNumber = new Map(dex?.cards.map((c) => [bare(c.localId), c]));
  const worth = new Map<number, [string, number][]>();
  for (const p of await prices(category, id)) if (p.marketPrice) worth.set(p.productId, [...(worth.get(p.productId) ?? []), [p.subTypeName, p.marketPrice]]);
  const era = category !== 3 ? (year && year < 2005 ? "old" : "new") : year ? (year <= 2007 ? "old" : year < 2020 ? "middle" : "new") : [1423, 1418].includes(id) ? "old" : id === 1861 ? "middle" : "new";
  const out: Item[] = [];
  for (const p of await products(category, id)) {
    const more = Object.fromEntries((p.extendedData ?? []).map((e) => [e.name, e.value]));
    if (!more.Rarity || /code card|^(None|T|S|P)$|don!!/i.test(more.Rarity) || (!more.Number && game !== "Magic")) continue;
    if (/jumbo|oversize|staff|pre-?release|code card|puzzle insert|token|art series|energy$|\[|set of|world championships|serial/i.test(p.name)) continue;
    if (game === "Magic" && more.Rarity === "L") continue;
    if (/\.jpg|\([A-Z]\)$/.test(p.name)) continue;
    // Prizes and gifts have names that only their collectors know.
    if (game === "One Piece" && /pack|collection|event|\bCS\b|playmat|cup|anniversary|\bset\b|magazine|vol\.|contest|day |deck/i.test(p.name)) continue;
    const extra: string[] = [];
    let name = p.name.replace(/\s*\(([^)]*)\)/g, (_, t: string) => { if (!/^(#?[A-Z]?\d+|\d+[ab]|F|M|H\d+|[A-Z]{2,3}-\d+|SR|UR|C|R)$/.test(t.trim())) extra.push(t.trim()); return ""; });
    name = name.replace(/ - [A-Z]{0,5}-?\d+[A-Za-z]?(-\d+)?(\/[\w-]+)?\s*$/i, "").replace(/\s+/g, " ").trim();
    let number = (more.Number ?? "").trim();
    if (game === "Pokemon" && era !== "new" && !jp) number = number.replace(/^0+(?=\d)/, "").replace(/\/0+(?=\d)/, "/");
    const card = byNumber.get(bare(number));
    const known = card && same(name, card.name);
    if (known && normalizeText(card.name).length && !/ star$/i.test(name)) name = card.name;
    if (/ Star$/.test(name) && era === "old") { name = name.replace(/ Star$/, ""); extra.push("Gold Star"); }
    if (game === "Lorcana") name = name.replace(" - ", ", ");
    for (const [printing, dollars] of worth.get(p.productId) ?? []) {
      const first = /^1st/.test(printing), foil = /foil/i.test(printing), reverse = /reverse/i.test(printing);
      const words = extra.map((e) => e.replace(/Alternate Full Art/, "Alternate Art").replace(/^Secret$/, "Secret Rare").replace(/ Pattern$/, "").replace(/^(.* Ball|Energy Symbol)$/, "$1 Reverse Holo").replace(/^[A-Z] (?=Alternate)/, "").replace(/^(OP|EB|ST|P|PRB)\d*-\d+ ?/, "").replace(/^PCR$/, "Prismatic Collector's Rare").replace(/^PUR$/, "Prismatic Ultimate Rare"));
      if (game === "Pokemon") {
        if (jp) words.unshift("Japanese");
        if (SPECIAL.test(more.Rarity) && !extra.length) words.push(more.Rarity);
        else if (/^(Ultra|Super|Hyper) Rare$/.test(more.Rarity) && !extra.length && (jp ? year >= 2020 : era === "new" && !(year && year < 2023))) words.push(more.Rarity);
        else if (reverse && !/Reverse/.test(words.join())) words.push("Reverse Holo");
        else if (foil && !extra.length) words.push("Holo");
        if (first) words.push("1st Edition");
        else if (id !== 1663 && (/^Unlimited/.test(printing) || id === 604)) words.push("Unlimited");
        if (id === 1663) words.push("Shadowless");
      } else if (game === "Yu-Gi-Oh") {
        if (!extra.some((e) => /rare|PCR|PUR/i.test(e)) && more.Rarity !== "Common") words.push(more.Rarity);
        if (/^1st/.test(printing) && year < 2010) words.push("1st Edition");
      } else if (game === "One Piece") { if (!extra.length && /^(SR|SEC|L)$/.test(more.Rarity)) words.push({ SR: "Super Rare", SEC: "Secret Rare", L: "Leader" }[more.Rarity]!); }
      else if (foil && !extra.some((e) => /foil|enchanted|iconic|epic/i.test(e))) words.push(/cold/i.test(printing) && game !== "Lorcana" ? printing : "Foil");
      const variant = words.filter(Boolean).join(" ");
      const dexFolder = known && card.image ? card.image.replace(/\/[^/]+$/, "") : "";
      out.push({
        game, set: setName(dex?.name ?? group.name), group: `${category}/${id}`, year, name, number, variant, dollars, jp, era, rarity: more.Rarity, modern: era === "new",
        tags: "", dexFolder, picture: dexFolder ? card!.localId : String(p.productId),
      });
    }
  }
  return out;
}

// ---- What a table may not have: the examples of other features say that nobody at the show has it, or that few do ----

/** At most this many more of what somebody in the demo is after at the live show. */
const FEW: [query: string, most: number][] = [
  ["lugia aquapolis", 0], ["mcdavid", 0], ["bedard", 0], ["yzerman", 0], ["luffy manga", 0], ["pikachu illustrator", 0], ["rayquaza gold star", 0], ["tarik skubal", 0], ["skubal", 0],
  ["espeon vmax alternate", 0], ["snorlax jungle", 0], ["black lotus", 0], ["dark magician girl", 0], ["pikachu red cheeks", 0], ["michael jordan fleer", 0], ["cade cunningham", 0],
  ["shining gyarados", 1], ["charizard base set", 3], ["typhlosion neo genesis", 1], ["ho oh alternate art", 0], ["barry sanders score", 0], ["mewtwo base set", 0],
  ["ken griffey upper deck", 0], ["erika gym heroes", 0], ["misty gym heroes", 0], ["jolteon jungle", 1], ["vaporeon jungle", 1], ["feraligatr neo genesis", 1], ["ampharos neo genesis", 1],
  ["elsa spirit of winter enchanted", 0], ["command and conquer", 0],
];
/** What the crowd of the later show wants and no case there has. */
const NOT_LATER = [
  "umbreon", "giratina", "skenes", "lugia", "kobe", "rayquaza vmax", "erikas invitation", "iono", "magikarp paldea", "gengar fusion", "bedard", "typhlosion", "charizard base", "pikachu red", "michael jordan",
  "ken griffey", "erika gym", "misty gym", "charizard", "mewtwo base", "barry sanders", "aquapolis", "suicune",
];
/** Casey needs these numbers of Base Set: the vendors who have them are part of that example. */
const HOLES = new Set([1, 2, 4, 6, 8, 9, 10, 12, 14, 15, 16, 18, 20, 21, 23, 24, 25, 26, 30, 32, 36, 38, 39, 42, 44, 46, 58, 63, 66, 71, 73, 74, 77, 78, 79, 85, 88, 89, 90, 92, 96]);
const words = (i: Item) => ` ${normalizeText([i.name, i.set, i.number, i.variant, i.game, i.year].join(" "))} `;
const says = (text: string, query: string) => tokenize(query).every((t) => text.includes(/^\d+$/.test(t) ? ` ${t} ` : ` ${t}`));

// ---- Filling the tables ----

const FAVORITES = /charizard|pikachu|umbreon|espeon|eevee|sylveon|gengar|mewtwo|\bmew\b|rayquaza|lugia|greninja|dragonite|gyarados|blastoise|venusaur|snorlax|lucario|gardevoir|giratina|luffy|zoro|\bace\b|shanks|\bnami\b|blue-eyes|dark magician|red-eyes|exodia|elsa|stitch|mickey|luka|wembanyama|lebron|curry|flagg|hutchinson|st\. brown/i;
const pick = <T>(list: T[], weight: (x: T) => number): T => {
  let r = roll() * list.reduce((a, x) => a + weight(x), 0);
  return list.find((x) => (r -= weight(x)) < 0) ?? list[list.length - 1];
};
const tidy = (d: number) => (d >= 1000 ? Math.round(d / 50) * 50 : d >= 200 ? Math.round(d / 10) * 10 : d >= 50 ? Math.round(d / 5) * 5 : Math.round(d));
/** Grade and value of a slab: times what an ungraded copy goes for, and what the grading adds. */
const NEW_GRADES: [string, number, number, number][] = [["PSA 10", 52, 2.3, 18], ["PSA 9", 26, 1.15, 10], ["CGC 10", 7, 1.7, 14], ["CGC 9.5", 4, 1.2, 10], ["BGS 9.5", 6, 1.5, 14], ["PSA 8", 3, 0.95, 5], ["SGC 10", 2, 1.7, 12]];
const OLD_GRADES: [string, number, number, number][] = [["PSA 4", 12, 0.6, 6], ["PSA 5", 18, 0.75, 8], ["PSA 6", 22, 1, 10], ["PSA 7", 21, 1.4, 12], ["PSA 8", 14, 2.3, 18], ["PSA 9", 3, 5, 30], ["SGC 6", 3, 0.9, 6], ["CGC 7", 5, 1.2, 8], ["BGS 7", 2, 1.2, 8]];
const VERY_OLD: [string, number, number, number][] = [["PSA 2", 10, 0.35, 0], ["PSA 3", 18, 0.5, 0], ["PSA 4", 22, 0.7, 0], ["PSA 5", 20, 1, 0], ["PSA 6", 14, 1.5, 0], ["PSA 7", 7, 2.6, 0], ["SGC 3", 5, 0.45, 0], ["SGC 5", 4, 0.9, 0]];

interface Stock { item: Item; code: number; quantity: number; slab: string; value: number; sold: boolean; later: boolean; past: boolean }

function fill(table: Table, all: Item[], left: Map<string, number>, texts: Map<Item, string>): Stock[] {
  const out = new Map<string, Stock>();
  const wanted = (graded: boolean, n: number, pools: Pool[]) => {
    const lists = pools.map((p) => all.filter((i) => p.of(i) && i.dollars >= p.from && i.dollars <= p.to && !(p.but?.(i) ?? false)));
    lists.forEach((l, k) => { if (!l.length) throw new Error(`${table.user}: nothing for its pool ${k}`); });
    for (let tries = 0, done = 0; done < n && tries < n * 60; tries++) {
      const k = pools.indexOf(pick(pools, (p) => p.share));
      const p = pools[k];
      const item = pick(lists[k], (i) => (p.even ? 1 : (FAVORITES.test(i.name) ? 4 : 1) * (i.dollars < 0.75 ? 0.4 : i.dollars <= 25 ? 1 : i.dollars <= 80 ? 0.6 : i.dollars <= 400 ? 0.3 : 0.12)));
      const key = `${item.group}|${item.name}|${item.number}|${item.variant}|${graded}`;
      if (out.has(key)) continue;
      const text = texts.get(item)!;
      // Nobody sends an ordinary common to be graded.
      if (graded && item.era === "old" && !FAVORITES.test(item.name) && /^(Common|Uncommon|U|C)$/.test(item.rarity)) continue;
      if (!graded && item.set === "Base Set" && HOLES.has(parseInt(item.number)) && !(table.fillsHoles)) continue;
      if (item.game === "Football" && item.year === 1989 && item.set === "Score") continue;
      const scarce = FEW.filter(([q]) => says(text, q));
      if (scarce.some(([q]) => left.get(q)! <= 0)) continue;
      scarce.forEach(([q]) => left.set(q, left.get(q)! - 1));
      const old = item.game === "Pokemon" ? item.era === "old" : !item.modern;
      const r = roll();
      let condition = table.worn ? (r < 0.3 ? 0 : r < 0.68 ? 1 : r < 0.88 ? 2 : r < 0.96 ? 3 : 4) : old ? (r < 0.42 ? 0 : r < 0.78 ? 1 : r < 0.93 ? 2 : r < 0.98 ? 3 : 4) : r < 0.88 ? 0 : r < 0.97 ? 1 : r < 0.99 ? 2 : r < 0.997 ? 3 : 4;
      let slab = "", value = 0;
      if (graded) {
        const [grade, , times, plus] = pick(item.game === "Baseball" && item.year < 1980 ? VERY_OLD : old ? OLD_GRADES : NEW_GRADES, (g) => g[1]);
        slab = grade; value = Math.max(8, tidy(item.dollars * times + plus)); condition = 0;
      }
      const dear = graded ? value : item.dollars;
      const mine = roll() < table.keeps * (dear > 100 ? 2 : 0.7);
      const t = roll();
      const intent = mine ? 3 : t < table.trades ? 2 : t < table.trades * 1.25 ? 1 : 0;
      const l = roll();
      const location = table.showcase ? (l < 0.85 ? 0 : 1) : l < 0.06 ? 2 : l < 0.06 + (dear > 150 ? 0.4 : dear > 40 ? 0.14 : 0.05) ? 1 : 0;
      const quantity = graded || dear > 6 || old || mine ? 1 : roll() < (table.many ?? 0.18) ? 2 + Math.floor(roll() * roll() * (dear < 1 ? 14 : 5)) : 1;
      const sold = !mine && quantity === 1 && location === 0 && roll() < 0.035;
      const laterOk = !sold && !NOT_LATER.some((q) => says(text, q)) && !(item.set === "Base Set");
      const past = !sold && !laterOk ? false : !sold && roll() < (table.past ?? 0);
      out.set(key, { item, code: condition + 5 * intent + 20 * location, quantity, slab, value, sold, later: laterOk && Boolean(table.later) && roll() < table.laterShare!, past: past && item.set !== "Base Set" });
      done++;
    }
  };
  const slabs = Math.round(table.cards * table.slabs);
  wanted(true, slabs, table.graded ?? table.raw);
  wanted(false, table.cards - slabs, table.raw);
  return [...out.values()];
}

async function main(): Promise<void> {
  const folder = process.argv[2];
  if (!folder) throw new Error("Which folder may this keep what it fetches in?");
  cacheIn(folder);
  const all: Item[] = [];
  for (const [g, dex] of POKEMON) all.push(...await listed(3, "Pokemon", g, dex));
  for (const [c, { game, groups: ids }] of Object.entries(OTHERS)) for (const g of ids) all.push(...await listed(Number(c), game, g));
  const sports = [...BASKETBALL, ...WNBA, ...FOOTBALL, ...FOOTBALL_OLD, ...BASEBALL, ...BASEBALL_OLD, ...TIGERS, ...HOCKEY, ...SOCCER, ...Object.values(ODD).flat()];
  // Michigan people search for the team. Stafford went to Los Angeles in 2021.
  const lion = (s: Sport) => s.game === "Football" && s.tags.includes("lions") && s.name !== "Sam Darnold" && !(s.name === "Matthew Stafford" && s.year >= 2021);
  all.push(...sports.map((s): Item => ({ ...NOTHING, ...s, variant: lion(s) ? `${s.variant} Detroit Lions`.trim() : s.variant, group: `x/${s.game}/${s.set}/${s.year}` })));
  const texts = new Map(all.map((i) => [i, words(i)]));
  const left = new Map(FEW);
  const stock = TABLES.map((t) => ({ table: t, cards: fill(t, all, left, texts) }));

  // Each card once, by group and number; the tables say which.
  const used = [...new Set(stock.flatMap((s) => s.cards.map((c) => c.item)))].sort((a, b) => (a.group < b.group ? -1 : a.group > b.group ? 1 : 0) || a.number.localeCompare(b.number, "en", { numeric: true }) || a.name.localeCompare(b.name) || a.variant.localeCompare(b.variant));
  const at = new Map(used.map((i, n) => [i, n]));
  const variants = [...new Set(used.map((i) => i.variant))].sort();
  const b36 = (n: number) => n.toString(36);
  const sets: string[] = [];
  let last = "", from = 0;
  used.forEach((i, n) => {
    const key = `${i.game}|${i.set}|${i.year}|${i.dexFolder.replace("https://assets.tcgdex.net/en/", "")}`;
    if (key !== last) { if (last) sets.push(`${last}|${n - from}`); last = key; from = n; }
  });
  sets.push(`${last}|${used.length - from}`);
  const tables = stock.map(({ table, cards }) => {
    let was = 0;
    const rows = cards.sort((a, b) => at.get(a.item)! - at.get(b.item)!).map((c) => {
      const n = at.get(c.item)!, step = n - was;
      was = n;
      return `${step ? b36(step) : ""}${String.fromCharCode(65 + (c.code % 26))}${["", "'", "^"][Math.floor(c.code / 26)]}${c.quantity > 1 ? c.quantity : ""}${c.slab ? `${c.slab.replace("PSA ", "").replace("CGC ", "c").replace("BGS ", "b").replace("SGC ", "s")}$${c.value}` : ""}${c.sold ? "!" : ""}${c.later ? "+" : ""}${c.past ? "*" : ""}`;
    });
    return `  { user: ${JSON.stringify(table.user)}, cards: ${JSON.stringify(rows.join(","))} },`;
  });
  const column = (f: (i: Item, n: number) => string) => JSON.stringify(used.map(f).join("\n"));
  // Six digits that hardly repeat: the step from the one before is shorter.
  let product = 0;
  const pictures = column((i) => {
    if (!i.picture) return "";
    if (i.dexFolder) return bare(i.picture) === bare(i.number) ? (i.picture === i.number.split("/")[0] ? "=" : `=${i.picture}`) : `=${i.picture}`;
    const n = Number(i.picture), step = n - product;
    product = n;
    return b36(step);
  });
  const day = fs.statSync(`${folder}/t/3-24831-prices.json`).mtime.toISOString().slice(0, 10);
  fs.writeFileSync("src/lib/demo/floor-data.ts", `// Made by scripts/demo-floor/make.ts; read by ./floor.ts. Do not edit: change the script. The lines of a column belong together.
/** When the values of the trading cards were read (TCGplayer market prices, by way of tcgcsv.com). */
export const PRICED_ON = "${day}";
/** Game, set, year, TCGdex's folder for the pictures or nothing, and how many of the cards below are from it. */
export const SETS = ${JSON.stringify(sets.join("\n"))};
export const VARIANTS = ${JSON.stringify(variants.join("\n"))};
export const NAMES = ${column((i, n) => (n && used[n - 1].name === i.name ? "" : i.name))};
export const NUMBERS = ${column((i) => i.number)};
export const VARIANT_OF = ${column((i) => b36(variants.indexOf(i.variant)))};
/** Cents, for a near mint copy that is not graded. */
export const CENTS = ${column((i) => b36(Math.round(i.dollars * 100)))};
export const PICTURES = ${pictures};
export const STOCK = [
${tables.join("\n")}
];
`);

  const games = new Map<string, number>();
  for (const { cards } of stock) for (const c of cards) games.set(c.item.game + (c.item.jp ? " (Japanese)" : c.item.game === "Pokemon" && c.item.era !== "new" ? ` (${c.item.era})` : ""), (games.get(c.item.game + (c.item.jp ? " (Japanese)" : c.item.game === "Pokemon" && c.item.era !== "new" ? ` (${c.item.era})` : "")) ?? 0) + 1);
  for (const { table, cards } of stock) console.log(table.user.padEnd(12), String(cards.length).padStart(4), "slabs", cards.filter((c) => c.slab).length, "pc", cards.filter((c) => Math.floor(c.code / 5) % 4 === 3).length, "later", cards.filter((c) => c.later).length, "past", cards.filter((c) => c.past).length);
  const flat = stock.flatMap((s) => s.cards);
  console.log(flat.length, "cards,", used.length, "different,", flat.filter((c) => c.slab).length, "slabs,", flat.filter((c) => c.sold).length, "sold; later", flat.filter((c) => c.later).length, "past", flat.filter((c) => c.past).length);
  console.log(Object.fromEntries([...games].sort((a, b) => b[1] - a[1])));
}
void main();
