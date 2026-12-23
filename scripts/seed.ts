// Demo data for ShowSwap. Idempotent: wipes every table and reseeds.  Run: npm run seed
// It refuses to run in production, or on a database that holds real accounts, unless you pass --force.
import { getDb } from "@/lib/db";
import type { ImportedCard } from "@/lib/importers/types";
import type { CardLocation, CardSource, Intent, ShowCardStatus } from "@/lib/types";
import {
  addCardsToCase, applyListToCase, bulkUpdateCase, cancelReservation, completeReservation, confirmReservation, createList,
  createShow, createUser, declineReservation, getCase, getOrCreateThread, registerForShow, requestReservation, saveImport,
  sendMessage, todayIso,
} from "@/lib/data";

const PASSWORD = "showswap";

/** Both demo shows are in Michigan; their dates are days in this zone, whatever zone the machine running the seed is in. */
const SHOW_TIMEZONE = "America/Detroit";

function day(offset: number): string {
  const [y, m, d] = todayIso(new Date(), SHOW_TIMEZONE).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + offset)).toISOString().slice(0, 10);
}

/** Why the seed must not wipe this database, or null when it is safe. */
function refusal(): string | null {
  if (process.argv.includes("--force")) return null;
  if (process.env.NODE_ENV === "production") return "NODE_ENV is production";
  const real = getDb().prepare("SELECT COUNT(*) AS n FROM users WHERE lower(email) NOT LIKE '%@showswap.test'").get() as { n: number };
  if (real.n > 0) return `the database has ${real.n} account${real.n === 1 ? "" : "s"} that ${real.n === 1 ? "is" : "are"} not demo data (email not ending in @showswap.test)`;
  return null;
}

/**
 * name, set, number, year, variant, grade ("PSA 9") or raw condition ("NM"), asking $ (null = ask), market $,
 * intent, location at the live show ("-" = left out of the case), status at the live show
 */
type Row = [
  string, string, string, number, string, string, number | null, number, Intent,
  (CardLocation | "-")?, ShowCardStatus?,
];

const F: CardLocation = "on_floor", B: CardLocation = "behind_case", O: CardLocation = "off_site";

const VINTAGE: Row[] = [
  ["Charizard", "Base Set", "4/102", 1999, "Holo Unlimited", "PSA 9", 2400, 2250, "sale_or_trade", F],
  ["Charizard", "Base Set", "4/102", 1999, "Holo 1st Edition Shadowless", "PSA 7", null, 21000, "pc", B],
  ["Charizard", "Base Set", "4/102", 1999, "Holo Shadowless", "CGC 8", 3900, 3700, "for_sale", B],
  ["Blastoise", "Base Set", "2/102", 1999, "Holo Unlimited", "PSA 8", 420, 400, "for_sale", F],
  ["Venusaur", "Base Set", "15/102", 1999, "Holo Unlimited", "PSA 9", 650, 610, "for_sale", F],
  ["Alakazam", "Base Set", "1/102", 1999, "Holo Unlimited", "LP", 45, 40, "for_sale", F],
  ["Mewtwo", "Base Set", "10/102", 1999, "Holo Unlimited", "NM", 90, 85, "sale_or_trade", F],
  ["Pikachu", "Base Set", "58/102", 1999, "Red Cheeks 1st Edition", "PSA 8", 780, 700, "for_sale", F, "sold"],
  ["Gyarados", "Base Set", "6/102", 1999, "Holo Unlimited", "MP", 28, 30, "for_sale", F],
  ["Scyther", "Jungle", "10/64", 1999, "Holo 1st Edition", "PSA 9", 310, 290, "for_sale", F],
  ["Snorlax", "Jungle", "11/64", 1999, "Holo Unlimited", "NM", 70, 65, "for_trade", F, "traded"],
  ["Vaporeon", "Jungle", "12/64", 1999, "Holo 1st Edition", "PSA 8", 240, 230, "sale_or_trade", F],
  ["Gengar", "Fossil", "5/62", 1999, "Holo 1st Edition", "PSA 9", 560, 540, "for_sale", F],
  ["Dragonite", "Fossil", "4/62", 1999, "Holo Unlimited", "LP", 48, 45, "for_sale", F],
  ["Dark Charizard", "Team Rocket", "4/82", 2000, "Holo 1st Edition", "PSA 8", 720, 690, "sale_or_trade", B],
  ["Dark Blastoise", "Team Rocket", "3/82", 2000, "Holo Unlimited", "NM", 85, 80, "for_sale", F],
  ["Blaine's Charizard", "Gym Challenge", "2/132", 2000, "Holo 1st Edition", "PSA 8", 1150, 1100, "for_sale", B],
  ["Sabrina's Gengar", "Gym Heroes", "14/132", 2000, "Holo Unlimited", "NM", 110, 105, "for_trade", F],
  ["Lugia", "Neo Genesis", "9/111", 2000, "Holo 1st Edition", "BGS 8.5", null, 4200, "pc", B],
  ["Typhlosion", "Neo Genesis", "17/111", 2000, "Holo Unlimited", "PSA 9", 380, 360, "for_sale", F],
  ["Umbreon", "Neo Discovery", "13/75", 2001, "Holo Unlimited", "PSA 8", 520, 500, "sale_or_trade", F],
  ["Espeon", "Neo Discovery", "1/75", 2001, "Holo 1st Edition", "PSA 9", 900, 870, "for_sale", B],
  ["Shining Gyarados", "Neo Revelation", "65/64", 2001, "Shining", "PSA 8", 1300, 1250, "for_trade", B],
  ["Shining Charizard", "Neo Destiny", "107/105", 2002, "Shining 1st Edition", "PSA 9", null, 9800, "pc", O],
  ["Crystal Charizard", "Skyridge", "146/144", 2003, "Crystal Holo", "CGC 8.5", null, 7400, "pc", O],
  ["Rayquaza", "EX Deoxys", "107/107", 2005, "Gold Star", "PSA 8", 6800, 6500, "sale_or_trade", O],
  ["Umbreon", "POP Series 5", "17/17", 2007, "Gold Star", "PSA 9", null, 14500, "pc", O],
  ["Ancient Mew", "Movie Promo", "", 2000, "Holo", "NM", 55, 50, "for_sale", F],
  ["Booster Pack", "Fossil", "", 1999, "1st Edition Sealed (Lapras art)", "NM", 950, 900, "for_sale", B],
  ["Trainer Deck B", "Base Set", "", 1999, "Sealed", "NM", 1800, 1700, "for_trade", "-"],
];

const MODERN: Row[] = [
  ["Umbreon VMAX", "Evolving Skies", "215/203", 2021, "Alternate Art Secret", "PSA 10", 2100, 1950, "sale_or_trade", B],
  ["Umbreon VMAX", "Evolving Skies", "215/203", 2021, "Alternate Art Secret", "NM", 980, 950, "for_sale", F],
  ["Rayquaza VMAX", "Evolving Skies", "218/203", 2021, "Alternate Art Secret", "PSA 9", 520, 500, "for_sale", F],
  ["Sylveon VMAX", "Evolving Skies", "212/203", 2021, "Alternate Art Secret", "NM", 230, 220, "for_sale", F],
  ["Glaceon VMAX", "Evolving Skies", "209/203", 2021, "Alternate Art Secret", "NM", 150, 145, "for_trade", F],
  ["Giratina V", "Lost Origin", "186/196", 2022, "Alternate Art", "PSA 10", 1250, 1180, "sale_or_trade", B],
  ["Giratina V", "Lost Origin", "186/196", 2022, "Alternate Art", "NM", 520, 500, "for_sale", F, "sold"],
  ["Aerodactyl V", "Lost Origin", "180/196", 2022, "Alternate Art", "NM", 135, 130, "for_sale", F],
  ["Lugia V", "Silver Tempest", "186/195", 2022, "Alternate Art", "PSA 10", 640, 610, "for_sale", F],
  ["Charizard V", "Brilliant Stars", "154/172", 2022, "Alternate Art", "NM", 175, 170, "for_sale", F],
  ["Charizard VSTAR", "Brilliant Stars", "174/172", 2022, "Rainbow Secret", "PSA 10", 260, 240, "for_sale", F],
  ["Charizard ex", "Obsidian Flames", "223/197", 2023, "Special Illustration Rare", "NM", 95, 90, "for_sale", F],
  ["Charizard ex", "151", "199/165", 2023, "Special Illustration Rare", "PSA 10", 430, 410, "sale_or_trade", F],
  ["Charizard ex", "Paldean Fates", "234/091", 2024, "Shiny Special Illustration Rare", "NM", 210, 200, "for_sale", F],
  ["Mew ex", "151", "205/165", 2023, "Hyper Rare Gold", "NM", 38, 35, "for_trade", F],
  ["Erika's Invitation", "151", "203/165", 2023, "Special Illustration Rare", "NM", 62, 60, "for_sale", F],
  ["Blastoise ex", "151", "200/165", 2023, "Special Illustration Rare", "NM", 78, 75, "for_sale", F],
  ["Iono", "Paldea Evolved", "269/193", 2023, "Special Illustration Rare", "PSA 10", 240, 225, "for_sale", F],
  ["Magikarp", "Paldea Evolved", "203/193", 2023, "Illustration Rare", "PSA 10", 310, 290, "sale_or_trade", F],
  ["Gardevoir ex", "Scarlet & Violet", "245/198", 2023, "Special Illustration Rare", "NM", 58, 55, "for_sale", F],
  ["Miriam", "Scarlet & Violet", "251/198", 2023, "Special Illustration Rare", "NM", 70, 68, "for_trade", F],
  ["Pikachu ex", "Surging Sparks", "238/191", 2024, "Special Illustration Rare", "NM", 420, 400, "sale_or_trade", F],
  ["Latias ex", "Surging Sparks", "239/191", 2024, "Special Illustration Rare", "NM", 185, 180, "for_sale", F],
  ["Umbreon ex", "Prismatic Evolutions", "161/131", 2025, "Special Illustration Rare", "PSA 10", null, 2900, "pc", B],
  ["Sylveon ex", "Prismatic Evolutions", "156/131", 2025, "Special Illustration Rare", "NM", 260, 250, "for_sale", F],
  ["Moonbreon Display Lot", "Evolving Skies", "", 2021, "Sealed Booster Box", "NM", 1650, 1600, "for_sale", O],
  ["Pikachu", "Van Gogh Museum Promo", "085", 2023, "Pikachu with Grey Felt Hat", "PSA 10", null, 1500, "pc", O],
  ["Gengar VMAX", "Fusion Strike", "271/264", 2021, "Alternate Art Secret", "PSA 9", 480, 460, "for_sale", F],
  ["Espeon VMAX", "Fusion Strike", "270/264", 2021, "Alternate Art Secret", "NM", 290, 280, "for_trade", "-"],
];

const HOOPS: Row[] = [
  ["Luka Doncic", "Prizm", "280", 2018, "Silver", "PSA 10", 1450, 1380, "sale_or_trade", F],
  ["Luka Doncic", "Prizm", "280", 2018, "Base", "PSA 10", 260, 245, "for_sale", F],
  ["Luka Doncic", "Donruss Optic", "177", 2018, "Holo Rated Rookie", "BGS 9.5", 520, 490, "for_sale", F],
  ["Trae Young", "Prizm", "78", 2018, "Silver", "PSA 10", 240, 230, "for_sale", F],
  ["Shai Gilgeous-Alexander", "Prizm", "184", 2018, "Silver", "PSA 10", 1900, 1800, "sale_or_trade", B],
  ["Shai Gilgeous-Alexander", "Donruss Optic", "162", 2018, "Rated Rookie", "PSA 9", 160, 150, "for_sale", F],
  ["Ja Morant", "Prizm", "249", 2019, "Silver", "PSA 10", 310, 295, "for_sale", F],
  ["Zion Williamson", "Prizm", "248", 2019, "Silver", "PSA 10", 280, 270, "for_trade", F, "traded"],
  ["Anthony Edwards", "Prizm", "258", 2020, "Silver", "PSA 10", 620, 590, "sale_or_trade", F],
  ["Anthony Edwards", "Donruss Optic", "151", 2020, "Holo Rated Rookie", "PSA 10", 330, 310, "for_sale", F, "sold"],
  ["LaMelo Ball", "Prizm", "278", 2020, "Silver", "PSA 10", 190, 180, "for_sale", F],
  ["Tyrese Haliburton", "Prizm", "262", 2020, "Silver", "PSA 10", 210, 200, "for_sale", F],
  ["Cade Cunningham", "Prizm", "282", 2021, "Silver", "PSA 10", 340, 320, "sale_or_trade", F],
  ["Cade Cunningham", "Select", "30", 2021, "Concourse Tie-Dye /25", "BGS 9.5", null, 2600, "pc", B],
  ["Cade Cunningham", "National Treasures", "101", 2021, "Rookie Patch Auto /99", "BGS 9", null, 6200, "pc", O],
  ["Jalen Duren", "Prizm", "265", 2022, "Silver", "NM", 18, 15, "for_sale", F],
  ["Ausar Thompson", "Prizm", "140", 2023, "Silver", "NM", 22, 20, "for_sale", F],
  ["Paolo Banchero", "Prizm", "249", 2022, "Silver", "PSA 10", 150, 140, "for_sale", F],
  ["Victor Wembanyama", "Prizm", "136", 2023, "Silver", "PSA 10", 780, 740, "sale_or_trade", F],
  ["Victor Wembanyama", "Prizm", "136", 2023, "Base", "NM", 45, 42, "for_sale", F],
  ["Victor Wembanyama", "Topps Chrome", "1", 2023, "Refractor", "PSA 10", 420, 400, "for_trade", B],
  ["LeBron James", "Topps Chrome", "111", 2003, "Base Rookie", "PSA 9", 4200, 4000, "sale_or_trade", B],
  ["LeBron James", "Upper Deck", "301", 2003, "Star Rookie", "PSA 10", 900, 860, "for_sale", F],
  ["Kobe Bryant", "Topps Chrome", "138", 1996, "Base Rookie", "PSA 9", 3100, 2950, "for_sale", B],
  ["Kobe Bryant", "Skybox Premium", "203", 1996, "Rookie", "PSA 8", 140, 130, "for_sale", F],
  ["Michael Jordan", "Fleer", "57", 1986, "Rookie", "PSA 6", null, 6800, "pc", B],
  ["Michael Jordan", "Fleer", "8", 1987, "Sticker", "PSA 8", 780, 750, "for_sale", F],
  ["Stephen Curry", "Topps Chrome", "101", 2009, "Rookie /999", "BGS 9.5", null, 9500, "pc", O],
  ["Giannis Antetokounmpo", "Prizm", "290", 2013, "Base Rookie", "PSA 10", 1350, 1300, "sale_or_trade", B],
  ["Nikola Jokic", "Prizm", "335", 2015, "Base Rookie", "PSA 10", 880, 850, "for_sale", F],
  ["Isiah Thomas", "Star", "261", 1984, "XRC", "PSA 8", 190, 180, "for_trade", "-"],
];

const GRIDIRON: Row[] = [
  ["Patrick Mahomes II", "Prizm", "269", 2017, "Base Rookie", "PSA 10", 1500, 1420, "sale_or_trade", B],
  ["Patrick Mahomes II", "Donruss Optic", "177", 2017, "Rated Rookie", "PSA 10", 1100, 1050, "for_sale", F],
  ["Josh Allen", "Prizm", "205", 2018, "Base Rookie", "PSA 10", 620, 590, "for_sale", F],
  ["Lamar Jackson", "Prizm", "212", 2018, "Silver", "PSA 10", 1150, 1100, "sale_or_trade", F],
  ["Joe Burrow", "Prizm", "307", 2020, "Silver", "PSA 10", 540, 520, "for_sale", F],
  ["Justin Herbert", "Prizm", "325", 2020, "Base Rookie", "PSA 10", 140, 130, "for_sale", F],
  ["Jalen Hurts", "Prizm", "343", 2020, "Silver", "PSA 9", 160, 150, "for_trade", F],
  ["C.J. Stroud", "Prizm", "339", 2023, "Silver", "PSA 10", 290, 275, "for_sale", F],
  ["Jayden Daniels", "Prizm", "347", 2024, "Silver", "NM", 110, 100, "for_sale", F],
  ["Caleb Williams", "Prizm", "301", 2024, "Silver", "PSA 10", 260, 245, "sale_or_trade", F],
  ["Jahmyr Gibbs", "Prizm", "341", 2023, "Silver", "PSA 10", 180, 170, "for_sale", F, "sold"],
  ["Amon-Ra St. Brown", "Prizm", "390", 2021, "Silver", "PSA 10", 230, 220, "for_sale", F],
  ["Aidan Hutchinson", "Prizm", "310", 2022, "Silver", "NM", 35, 32, "for_sale", F],
  ["Barry Sanders", "Score", "257", 1989, "Rookie", "PSA 9", 310, 295, "sale_or_trade", F],
  ["Barry Sanders", "Topps Traded", "83T", 1989, "Rookie", "PSA 10", 150, 140, "for_sale", F],
  ["Tom Brady", "Bowman Chrome", "236", 2000, "Rookie", "PSA 9", null, 7800, "pc", B],
  ["Tom Brady", "Upper Deck", "254", 2000, "Star Rookie", "PSA 8", 420, 400, "for_sale", F],
  ["Peyton Manning", "Topps Chrome", "165", 1998, "Rookie", "PSA 9", 240, 230, "for_sale", F],
  ["Walter Payton", "Topps", "148", 1976, "Rookie", "PSA 7", 520, 500, "for_trade", B],
  ["Shohei Ohtani", "Topps Chrome", "150", 2018, "Rookie Refractor", "PSA 10", 480, 460, "sale_or_trade", F],
  ["Shohei Ohtani", "Topps Update", "US1", 2018, "Rookie Debut", "PSA 10", 120, 110, "for_sale", F],
  ["Shohei Ohtani", "Bowman Chrome", "BCP-1", 2018, "Prospect Auto", "BGS 9.5", null, 5200, "pc", O],
  ["Mike Trout", "Topps Update", "US175", 2011, "Rookie", "PSA 9", 1050, 1000, "sale_or_trade", B],
  ["Aaron Judge", "Topps Chrome", "169", 2017, "Rookie", "PSA 10", 210, 200, "for_sale", F],
  ["Julio Rodriguez", "Topps Chrome", "40", 2022, "Rookie Refractor", "PSA 10", 95, 90, "for_sale", F],
  ["Paul Skenes", "Topps Chrome Update", "USC150", 2024, "Rookie Debut Patch Refractor", "PSA 10", 380, 360, "for_sale", F],
  ["Derek Jeter", "SP", "279", 1993, "Foil Rookie", "PSA 8", 2100, 2000, "sale_or_trade", B],
  ["Ken Griffey Jr.", "Upper Deck", "1", 1989, "Star Rookie", "PSA 9", 190, 180, "for_sale", F],
  ["Ken Griffey Jr.", "Topps Traded Tiffany", "41T", 1989, "Rookie", "PSA 10", null, 2400, "pc", O],
  ["Riley Greene", "Bowman Chrome", "CPA-RG", 2019, "1st Bowman Auto", "PSA 10", 340, 320, "for_trade", F],
  ["Tarik Skubal", "Topps Chrome", "165", 2021, "Rookie Refractor", "NM", 60, 55, "for_sale", "-"],
];

const GRADERS = new Set(["PSA", "BGS", "CGC", "SGC"]);
function categoryFor(source: CardSource, row: Row): string {
  if (source === "collectr" || source === "rarecandy") return "Pokemon";
  if (source === "alt") return "Basketball";
  return /Topps|Bowman|Upper Deck|^SP$/.test(row[1]) && !["Peyton Manning", "Walter Payton", "Barry Sanders", "Tom Brady"].includes(row[0])
    ? "Baseball"
    : "Football";
}

function toImported(source: CardSource, row: Row, i: number): ImportedCard {
  const [name, set_name, card_number, year, variant, gradeOrCond, ask, market, intent] = row;
  const [first, second] = gradeOrCond.split(" ");
  const graded = GRADERS.has(first);
  return {
    name, set_name, card_number, year, variant,
    category: categoryFor(source, row),
    condition: graded ? "" : gradeOrCond,
    grader: graded ? first : "",
    grade: graded ? second : "",
    cert_number: graded ? String(48_000_000 + ((i + 1) * 7919 + name.length * 104_729) % 40_000_000) : "",
    quantity: 1,
    price_cents: ask === null ? null : ask * 100,
    market_cents: market * 100,
    image_url: "",
    notes: intent === "pc" ? "Personal collection. Not for sale, but happy to show it. Just ask." : "",
    intent,
    external_id: `${source}-${1000 + i}`,
    dedupe_key: `${source}:${1000 + i}`,
  };
}

function main(): void {
  const why = refusal();
  if (why) {
    console.error(`Seed refused: ${why}.\nSeeding deletes every user, card, show and message. Pass --force to wipe it anyway: npm run seed -- --force`);
    process.exit(1);
  }
  const db = getDb();
  db.transaction(() => {
    for (const t of ["messages", "threads", "reservations", "show_cards", "show_vendors", "list_cards", "lists", "cards", "shows", "sessions", "users"]) {
      db.prepare(`DELETE FROM ${t}`).run();
    }

    const mk = (email: string, name: string, bio: string) => createUser({ email, name, bio, password: PASSWORD });
    const organizer = mk("organizer@showswap.test", "Great Lakes Card Shows", "We run monthly card shows across Michigan.");
    const fan = mk("fan@showswap.test", "Casey Collector", "Chasing vintage holos and Pistons rookies.");
    const vendors = [
      { user: mk("vintage@showswap.test", "Vintage Vault", "WOTC-era Pokemon: Base through Neo, e-Series and Gold Stars. Slabs and clean raw."),
        source: "collectr" as CardSource, rows: VINTAGE, booth: "A12", blurb: "Vintage Pokemon, 1999 to 2007. Ask about the binder behind the table." },
      { user: mk("modern@showswap.test", "Paldea Pulls", "Modern Pokemon singles: alt arts, SIRs and fresh PSA 10s."),
        source: "rarecandy" as CardSource, rows: MODERN, booth: "B07", blurb: "Sword & Shield and Scarlet & Violet chase cards. Trades welcome." },
      { user: mk("hoops@showswap.test", "Hardwood Slabs", "Basketball only. Prizm silvers, Detroit rookies and a few grails."),
        source: "alt" as CardSource, rows: HOOPS, booth: "C03", blurb: "Graded basketball, heavy on Pistons. Big cards stay behind the case." },
      { user: mk("gridiron@showswap.test", "Diamond & Gridiron", "Football and baseball rookies, modern and vintage."),
        source: "cardladder" as CardSource, rows: GRIDIRON, booth: "D21", blurb: "Lions, Tigers and QBs. Rookie cards from 1976 to today." },
    ];

    const live = createShow(organizer.id, {
      name: "Motor City Card Show", venue: "Suburban Collection Showplace", city: "Novi", region: "MI",
      starts_on: day(0), ends_on: day(1), timezone: SHOW_TIMEZONE,
      description: "350 tables of sports, Pokemon and TCG. ShowSwap is on: search every vendor's case, including what is behind the table.",
    });
    const upcoming = createShow(organizer.id, {
      name: "Great Lakes Collectors Expo", venue: "DeVos Place", city: "Grand Rapids", region: "MI",
      starts_on: day(24), ends_on: day(25), timezone: SHOW_TIMEZONE,
      description: "Two days, 200 vendors. Vendors are posting their cases early, so reserve what you want to see before you arrive.",
    });

    // showCardId lookup for the live show: "<vendor index>:<card name>:<variant>"
    const liveIds = new Map<string, number>();

    vendors.forEach((v, vi) => {
      const { cardIds } = saveImport(v.user.id, v.source, v.rows.map((r, i) => toImported(v.source, r, i)));

      // Reusable lists
      const bring = cardIds.filter((_, i) => v.rows[i][9] !== "-" && v.rows[i][9] !== O);
      const showBox = createList(v.user.id, "Everything I bring to shows", bring);
      createList(v.user.id, "Personal collection", cardIds.filter((_, i) => v.rows[i][8] === "pc"));
      if (vi === 0) createList(v.user.id, "Trade bait", cardIds.filter((_, i) => v.rows[i][8] === "for_trade" || v.rows[i][8] === "sale_or_trade"));

      // Live show: every card with a location
      const reg = registerForShow(v.user.id, live.id, v.booth, v.blurb);
      for (const loc of [F, B, O]) {
        addCardsToCase(v.user.id, live.id, cardIds.filter((_, i) => v.rows[i][9] === loc), loc);
      }
      const entries = getCase(reg.id);
      for (const e of entries) liveIds.set(`${vi}:${e.name}:${e.variant}`, e.show_card_id);
      for (const status of ["sold", "traded"] as const) {
        const ids = entries
          .filter((e) => v.rows[cardIds.indexOf(e.id)][10] === status)
          .map((e) => e.show_card_id);
        bulkUpdateCase(v.user.id, ids, { status });
      }

      // Upcoming show: three vendors have posted their case early by applying their list.
      if (vi !== 1) {
        registerForShow(v.user.id, upcoming.id, ["A04", "", "B11", "C16"][vi], v.blurb);
        applyListToCase(v.user.id, upcoming.id, showBox.id, F);
        addCardsToCase(v.user.id, upcoming.id, cardIds.filter((_, i) => v.rows[i][9] === O), O);
      }
    });

    const id = (key: string): number => {
      const found = liveIds.get(key);
      if (!found) throw new Error(`seed: no live show card for ${key}`);
      return found;
    };
    const [vintage, modern, hoops, gridiron] = vendors.map((v) => v.user);

    // Reservations in every state
    const zard = id("0:Charizard:Holo Unlimited");
    const r1 = requestReservation(fan.id, zard, "Would love to look at the centering in hand.", "Today around 2pm");
    confirmReservation(vintage.id, r1.id);

    const cade = id("2:Cade Cunningham:Silver");
    requestReservation(fan.id, cade, "Is this the one from your Instagram story?", "Tomorrow morning");

    const lamar = id("3:Lamar Jackson:Silver");
    const r3 = requestReservation(modern.id, lamar, "Can you hold it until Sunday?", "Sunday");
    declineReservation(gridiron.id, r3.id);

    const griffey = id("3:Ken Griffey Jr.:Star Rookie");
    const r4 = requestReservation(fan.id, griffey, "Cash in hand.", "Today 11am");
    confirmReservation(gridiron.id, r4.id);
    completeReservation(gridiron.id, r4.id, "sold");

    const pika = id("1:Pikachu ex:Special Illustration Rare");
    const r5 = requestReservation(fan.id, pika, "", "This afternoon");
    cancelReservation(fan.id, r5.id);

    const wemby = id("2:Victor Wembanyama:Silver");
    const r6 = requestReservation(gridiron.id, wemby, "Trade for the Ohtani refractor?", "After lunch");
    confirmReservation(hoops.id, r6.id);

    const lugia = id("0:Lugia:Holo 1st Edition");
    requestReservation(modern.id, lugia, "Not trying to buy it, just want to see a 1st Ed Lugia in person!", "Whenever you have a minute");

    // Two message threads
    const t1 = getOrCreateThread(fan.id, vintage.id, { showCardId: zard });
    sendMessage(fan.id, t1.id, "Hi! Is the PSA 9 Charizard still available? Any wiggle room on $2,400?");
    sendMessage(vintage.id, t1.id, "Still here. I could do $2,300 cash, or I'm open to trades for Neo holos.");
    sendMessage(fan.id, t1.id, "I have a PSA 8 Neo Genesis Typhlosion I could bring. Reserved it, see you around 2.");
    sendMessage(vintage.id, t1.id, "Perfect, it's held for you at booth A12. Bring the Typhlosion.");

    const t2 = getOrCreateThread(fan.id, hoops.id, { showCardId: id("2:Cade Cunningham:Rookie Patch Auto /99") });
    sendMessage(fan.id, t2.id, "I know the Cade RPA is PC and not at the show, but would you ever move it? Could I at least see it sometime?");
    sendMessage(fan.id, t2.id, "Also interested in the Silver Prizm you have on the floor.");
  })();

  const count = (t: string) => (db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n;
  console.log(
    `Seeded ${count("users")} users, ${count("shows")} shows, ${count("cards")} cards, ${count("show_cards")} case entries, ` +
      `${count("lists")} lists, ${count("reservations")} reservations, ${count("threads")} threads, ${count("messages")} messages.`,
  );
  console.log(`\nDemo logins (password for all: ${PASSWORD})`);
  console.log("  organizer@showswap.test   Great Lakes Card Shows (organizer)");
  console.log("  vintage@showswap.test     Vintage Vault, booth A12 (vintage Pokemon)");
  console.log("  modern@showswap.test      Paldea Pulls, booth B07 (modern Pokemon)");
  console.log("  hoops@showswap.test       Hardwood Slabs, booth C03 (basketball)");
  console.log("  gridiron@showswap.test    Diamond & Gridiron, booth D21 (football / baseball)");
  console.log("  fan@showswap.test         Casey Collector (attendee)");
}

main();
