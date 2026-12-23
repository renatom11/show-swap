// Where the demo floor's trading cards come from: tcgcsv.com, a daily copy of TCGplayer's lists and market prices, and api.tcgdex.net for
// Pokemon names and pictures. Everything fetched is kept in a folder and asked for once; both sites are asked slowly.
import fs from "node:fs";
import path from "node:path";

const AGENT = "Mozilla/5.0 (compatible; card-demo-data/1.0)";
let folder = "";
export function cacheIn(dir: string): void {
  folder = dir;
  for (const d of ["t", "d"]) fs.mkdirSync(path.join(dir, d), { recursive: true });
}
async function kept<T>(file: string, url: string): Promise<T> {
  const at = path.join(folder, file);
  if (!fs.existsSync(at)) {
    const res = await fetch(url, { headers: { "User-Agent": AGENT } });
    if (!res.ok) throw new Error(`${url}: ${res.status}`);
    fs.writeFileSync(at, await res.text());
    await new Promise((r) => setTimeout(r, 300));
  }
  return JSON.parse(fs.readFileSync(at, "utf8")) as T;
}

export interface Group { groupId: number; name: string; publishedOn: string }
export interface Listed { productId: number; name: string; extendedData?: { name: string; value: string }[] }
export interface Priced { productId: number; marketPrice: number | null; subTypeName: string }
export interface DexSet { name: string; releaseDate: string; cards: { localId: string; name: string; image?: string }[] }

export const groups = async (category: number) => (await kept<{ results: Group[] }>(`g${category}.json`, `https://tcgcsv.com/tcgplayer/${category}/groups`)).results;
export const products = async (category: number, group: number) => (await kept<{ results: Listed[] }>(`t/${category}-${group}-products.json`, `https://tcgcsv.com/tcgplayer/${category}/${group}/products`)).results;
export const prices = async (category: number, group: number) => (await kept<{ results: Priced[] }>(`t/${category}-${group}-prices.json`, `https://tcgcsv.com/tcgplayer/${category}/${group}/prices`)).results;
export const dexSet = (id: string) => kept<DexSet>(`d/${id}.json`, `https://api.tcgdex.net/v2/en/sets/${id}`);

/** Pokemon in English: TCGplayer's group and the same set at TCGdex. */
export const POKEMON: [group: number, dex: string][] = Object.entries({
  24831: "me06", 24722: "30th", 24837: "30th-c", 24688: "me05", 24655: "me04", 24587: "me03", 24541: "me02.5", 24448: "me02", 24451: "mep", 24380: "me01",
  24325: "sv10.5b", 24326: "sv10.5w", 24269: "sv10", 24073: "sv09", 23821: "sv08.5", 23651: "sv08", 23537: "sv07", 23529: "sv06.5", 23473: "sv06", 23381: "sv05",
  23353: "sv04.5", 23286: "sv04", 23237: "sv03.5", 23228: "sv03", 23120: "sv02", 22872: "svp", 22873: "sv01", 17688: "swsh12.5", 17689: "swsh12.5gg", 3170: "swsh12",
  17674: "swsh12tg", 3118: "swsh11", 3172: "swsh11tg", 3064: "swsh10.5", 3040: "swsh10", 3068: "swsh10tg", 2948: "swsh9", 3020: "swsh9tg", 2906: "swsh8", 2867: "cel25",
  2931: "cel25cc", 2848: "swsh7", 2807: "swsh6", 2765: "swsh5", 2754: "swsh4.5", 2781: "swsh4.5sv", 2701: "swsh4", 2685: "swsh3.5", 2675: "swsh3", 2545: "swshp",
  2534: "sm12", 2480: "sm115", 2594: "sma", 2464: "sm11", 2420: "sm10", 2377: "sm9", 1842: "xy12", 1728: "g1", 2054: "sm3.5", 1861: "smp",
  604: "base1", 1663: "base1", 635: "base2", 630: "base3", 605: "base4", 1373: "base5", 1441: "gym1", 1440: "gym2", 1396: "neo1", 1434: "neo2", 1389: "neo3", 1444: "neo4",
  1418: "basep", 648: "si1", 1374: "lc", 1375: "ecard1", 1397: "ecard2", 1372: "ecard3", 1393: "ex1", 1392: "ex2", 1376: "ex3", 1377: "ex4", 1416: "ex5", 1419: "ex6",
  1428: "ex7", 1404: "ex8", 1410: "ex9", 1398: "ex10", 1429: "ex11", 1378: "ex12", 1379: "ex13", 1395: "ex14", 1411: "ex15", 1383: "ex16", 1439: "pop5", 1423: "np", 1409: "bw11",
}).map(([g, dex]) => [Number(g), dex]);

/** The other games and Japanese Pokemon, by TCGplayer's category. */
export const OTHERS: Record<number, { game: string; groups: number[] }> = {
  85: { game: "Pokemon", groups: [24721, 24791, 24711, 24653, 24600, 24499, 24459, 24399, 24400, 24349, 24350, 24310, 24260, 24173, 23909, 23777, 23604, 23615, 23603, 23614, 23602, 23601, 23610, 23600, 23609, 23599, 23608, 23645, 23642, 23631, 23641, 23640, 23644, 23638, 23627, 23626, 23637, 23643, 23709] },
  68: { game: "One Piece", groups: [24736, 24664, 24637, 24545, 24537, 24303, 24305, 24302, 24241, 23834, 23766, 23589, 23496, 23462, 23387, 23333, 23272, 23213, 23024, 22890, 17698, 3188] },
  71: { game: "Lorcana", groups: [24740, 24666, 24617, 24500, 24414, 24348, 24258, 24011, 23746, 23536, 23474, 23367, 23303, 22937] },
  2: { game: "Yu-Gi-Oh", groups: [24555, 24621, 24357, 24320, 24263, 23995, 23891, 23758, 23653, 23656, 23539, 23458, 23416, 23233, 23231, 22881, 255, 1819, 249, 259, 241, 243, 165, 237, 294, 298, 2674, 3154, 2752] },
  1: { game: "Magic", groups: [24553, 24421, 24245, 24233, 23447, 23444, 23020, 23019, 3102, 3070, 2809, 2750, 2708, 2655, 2360, 1740, 1356, 1144, 370, 59, 124, 95, 94, 73, 118, 108, 6, 109, 65, 97, 8, 2576] },
  62: { game: "Flesh and Blood", groups: [2726, 2725, 2724, 2775, 2885, 3056, 23540, 24266, 24371] },
  79: { game: "Star Wars Unlimited", groups: [23405, 23488, 23597, 23956, 24279, 24387, 24572, 24660] },
};
