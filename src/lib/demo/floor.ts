// The demo show as a show is: thirty-odd tables with a few dozen to a few hundred cards each (./seed.ts, pieces "floor:<table>").
// Which cards is in ./floor-data.ts, made by scripts/demo-floor from TCGdex's and TCGplayer's lists; who brings them is here.
import type { CardLocation, Intent } from "@/lib/types";
import { getRegistration, registerForShow } from "@/lib/data";
import { demoShow, type BulkCard, type Demo } from "./kit";
import { CENTS, NAMES, NUMBERS, PICTURES, PRICED_ON, SETS, STOCK, VARIANT_OF, VARIANTS } from "./floor-data";
import { PAST_SHOW } from "./past-day";

/**
 * Pictures of the demo's trading cards, as a case imported from an app has them: from TCGdex and TCGplayer, loaded by the visitor's
 * browser (see src/lib/photo-hosts.ts). false: every card is drawn. Only counts for cards that are added after the change.
 */
const PICTURES_ON = true;

interface Person { name: string; blurb: string; booth: string; /** At the other shows, if they go there too. */ later?: string; past?: string }
/** The ones without a name are at the show already (./seed.ts, ./aisles.ts). */
const PEOPLE: Record<string, Person | { later?: string; past?: string }> = {
  slabwall: { name: "The Slab Wall", booth: "A08", later: "A10", past: "B05", blurb: "Slabs only. If it is not in plastic, it is not here." },
  oldrod: { name: "Old Rod Vintage", booth: "A16", later: "A13", blurb: "e-Card, EX and the last of WOTC. Played copies welcome, both ways." },
  tokyo: { name: "Tokyo Drawer", booth: "B14", later: "B06", blurb: "Japanese Pokemon only: art rares, shinies and high class packs." },
  reverse: { name: "Binder & Box", booth: "B18", later: "B16", blurb: "Modern singles in set order. Bring your list of missing numbers." },
  fullart: { name: "Full Art Alley", booth: "E10", past: "D07", blurb: "Illustration rares and alternate arts, raw and graded. Trades all day." },
  sleeves: { name: "Penny Sleeve Pete", booth: "E04", blurb: "Black & White to now. Three long boxes under the table, just ask." },
  rookies: { name: "Pick & Roll Rookies", booth: "C05", later: "C09", past: "F05", blurb: "Basketball rookies, 2018 class and up." },
  honolulu: { name: "Honolulu Blue Cards", booth: "C14", later: "D05", past: "E09", blurb: "Lions first, then everybody else’s quarterbacks." },
  zamboni: { name: "Zamboni Cards", booth: "E16", blurb: "Hockey. Young Guns and a few O-Pee-Chee." },
  ortegas: { name: "The Ortegas", booth: "D09", blurb: "She does Pokemon, he does sports, and the boxes got mixed." },
  theo: { name: "Theo’s Binder", booth: "F09", blurb: "My first table. I trade a lot. My dad has the cash box." },
  keeper: { name: "Not For Sale (Mostly)", booth: "G12", blurb: "Thirty years of keeping the good ones. Come and look." },
  vintage: {}, modern: {}, hoops: {}, gridiron: {}, tolkien: { later: "D11" }, grandline: { later: "C03", past: "A03" }, tigerstripe: { past: "C11" },
};

const lines = (s: string) => s.split("\n");
type Kind = Pick<BulkCard, "name" | "category" | "set_name" | "card_number" | "year" | "variant" | "image_url"> & { cents: number };
let read: Kind[] | null = null;
/** Every different card in the file. */
function kinds(): Kind[] {
  if (read) return read;
  const sets = lines(SETS).flatMap((l) => {
    const [game, set, year, folder, n] = l.split("|");
    return Array<{ game: string; set: string; year: number | null; folder: string }>(Number(n)).fill({ game, set, year: Number(year) || null, folder });
  });
  const [names, numbers, variants, variantOf, cents, pictures] = [NAMES, NUMBERS, VARIANTS, VARIANT_OF, CENTS, PICTURES].map(lines);
  let name = "", product = 0;
  return (read = sets.map((s, i) => {
    name = names[i] || name;
    let image = "";
    const p = pictures[i];
    // TCGdex: <folder>/<number>/<quality>.<format>, 245 x 337. TCGplayer: the product, 200 wide.
    if (p.startsWith("=")) image = `https://assets.tcgdex.net/en/${s.folder}/${p.slice(1) || numbers[i].split("/")[0]}/low.webp`;
    else if (p) image = `https://tcgplayer-cdn.tcgplayer.com/product/${(product += parseInt(p, 36))}_200w.jpg`;
    return {
      name, category: s.game, set_name: s.set, card_number: numbers[i], year: s.year, variant: variants[parseInt(variantOf[i], 36)],
      image_url: PICTURES_ON ? image : "", cents: parseInt(cents[i], 36),
    };
  }));
}

const CONDITIONS = ["NM", "LP", "MP", "HP", "DMG"];
/** What a worn copy goes for next to a near mint one: a rule of thumb, because the source only has near mint. */
const WORN = [1, 0.8, 0.6, 0.4, 0.25];
const INTENTS: Intent[] = ["for_sale", "for_trade", "sale_or_trade", "pc"];
const LOCATIONS: CardLocation[] = ["on_floor", "behind_case", "off_site"];
const GRADERS: Record<string, string> = { "": "PSA", c: "CGC", b: "BGS", s: "SGC" };
/** Made up, from high ranges that should not be in use yet, so that none is a real person’s slab. Nobody has looked them up. */
const CERTS: Record<string, number> = { PSA: 980_000_000, CGC: 9_900_000_000, BGS: 980_000_000, SGC: 98_000_000 };

interface Stocked { card: BulkCard; location: CardLocation; sold: boolean; later: boolean; past: boolean }
function stock(user: string, table: number): Stocked[] {
  const all = kinds();
  let at = 0;
  return STOCK[table].cards.split(",").map((line, n) => {
    const [, step, letter, tick, copies, grading, value, marks] = /^([0-9a-z]*)([A-Z])(['^]?)(\d*?)(?:([cbs]?[\d.]+)\$(\d+))?([!+*]*)$/.exec(line)!;
    at += step ? parseInt(step, 36) : 0;
    const code = letter.charCodeAt(0) - 65 + ["", "'", "^"].indexOf(tick) * 26;
    const { cents, ...card } = all[at];
    const grader = grading ? GRADERS[grading.replace(/[\d.]/g, "")] : "";
    return {
      card: {
        ...card, grader, grade: grading?.replace(/^[cbs]/, "") ?? "", condition: grading ? "" : CONDITIONS[code % 5],
        cert_number: grader ? String(CERTS[grader] + table * 10_007 + n * 37) : "", quantity: Number(copies) || 1,
        market_cents: value ? Number(value) * 100 : Math.max(5, Math.round(cents * WORN[code % 5])), intent: INTENTS[Math.floor(code / 5) % 4], dedupe_key: `floor:${user}:${n}`,
      },
      location: LOCATIONS[Math.floor(code / 20)], sold: marks.includes("!"), later: marks.includes("+"), past: marks.includes("*"),
    };
  });
}

/** One table: its cards, its case at the live show, and what of it goes to the other two. */
function bring(d: Demo, user: string, table: number): void {
  d.step(() => {
    const p = PEOPLE[user] ?? {};
    const id = "name" in p ? d.account(user, p.name, "") : d.user(user);
    const reg = getRegistration(id, d.live.id) ?? ("name" in p ? registerForShow(id, d.live.id, p.booth, p.blurb) : null);
    // A visitor who played this vendor has left the show: nothing to fill.
    if (!reg || d.has("SELECT 1 FROM cards WHERE owner_id = ? AND source = 'collectr' AND dedupe_key = ?", id, `floor:${user}:0`)) return;
    const cards = stock(user, table);
    const ids = d.bulk(id, cards.map((c) => c.card), PRICED_ON);
    d.fill(reg.id, cards.map((c, i) => ({ card: ids[i], location: c.location, sold: c.sold })));
    const blurb = "name" in p ? p.blurb : reg.blurb;
    for (const [show, booth, goes] of [[d.upcomingIfAny, p.later, "later"], [demoShow({ ...PAST_SHOW, slug: "flint-card-show" }), p.past, "past"]] as const) {
      if (!show) continue;
      const there = getRegistration(id, show.id) ?? (booth ? registerForShow(id, show.id, booth, blurb) : null);
      if (there) d.fill(there.id, cards.flatMap((c, i) => (c[goes] ? [{ card: ids[i], location: goes === "past" ? "on_floor" as const : c.location, sold: false }] : [])), goes === "past" ? new Date(Date.parse(show.starts_on) - 6 * 3600_000) : undefined);
    }
  });
}

/** People who walk the floor past the tables that came with this. */
const MORE_WALKERS = 44;
export function floorPeople(d: Demo): void {
  d.step(() => {
    const show = d.live.id;
    const [first] = d.db.prepare("SELECT MAX(n) + 1 AS n FROM demo_walkers WHERE show_id = ?").all(show) as { n: number | null }[];
    const tables = Object.entries(PEOPLE).flatMap(([user, p]) => ("name" in p ? getRegistration(d.user(user), show)?.id ?? [] : []));
    if (!first.n || tables.length < 6) return;
    const add = d.db.prepare("INSERT INTO demo_walkers (show_id, n, stops, ahead) VALUES (?, ?, ?, ?)");
    for (let i = 0; i < MORE_WALKERS; i++) {
      const stops = Array.from({ length: 4 + (i % 3) }, (_, k) => tables[(i * 5 + k * (1 + (i % 4))) % tables.length]);
      add.run(show, first.n + i, JSON.stringify([...new Set(stops)]), (i * 137) % 1000);
    }
  });
}

/** One piece for each table, so that a slow machine can do them one at a time. `cards`: how many it writes. */
export const FLOOR: { key: string; cards: number; add: (d: Demo) => void }[] = STOCK.map(({ user, cards }, i) => ({
  key: `floor:${user}`, cards: cards.split(",").length, add: (d) => bring(d, user, i),
}));
