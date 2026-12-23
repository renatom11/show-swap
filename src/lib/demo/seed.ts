// Demo data for ShowSwap: two shows, four vendors, an attendee, and holds and messages between them.
// Used by `npm run seed` (scripts/seed.ts) and by the first start on Cloudflare (cf-worker.ts).
import { getDb } from "@/lib/db";
import type { ImportedCard } from "@/lib/importers/types";
import { addRows, type FloorMap } from "@/lib/floormap";
import { getQuotes } from "@/lib/pricing";
import { norm } from "@/lib/pricing/cardtext";
import type { Card, CardLocation, CardSource, Intent, ShowCardStatus } from "@/lib/types";
import {
  addCardsToCase, applyListToCase, bulkUpdateCase, cancelReservation, completeReservation, confirmReservation, createList,
  createShow, createUser, createWant, setWantPaused, declineReservation, getCase, getOrCreateThread, registerForShow, requestReservation, saveImport, saveShowMap,
  sendMessage, todayIso,
  acceptTrade, counterTrade, proposeTrade,
  addToWalk,
  recordAsk, tellMe,
  applyPackTicks, requestBring,
  acceptLoop, joinLoop, loopBoard, saveLoopOffers,
  startSet, storeSetList, updateSet,
  setStory, stampCode, stampWithCode,
  getOverlap, getRegistration, showTable,
} from "@/lib/data";

/** Both demo shows are in Michigan; their dates are days in this zone, whatever zone the machine running the seed is in. */
const SHOW_TIMEZONE = "America/Detroit";
/** First day (days from today) and length of each demo show. */
const LIVE_SHOW = { name: "Motor City Card Show", start: 0, end: 1 };
const UPCOMING_SHOW = { name: "Great Lakes Collectors Expo", start: 24, end: 25 };

function day(offset: number): string {
  const [y, m, d] = todayIso(new Date(), SHOW_TIMEZONE).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + offset)).toISOString().slice(0, 10);
}

/**
 * name, set, number, year, variant, grade ("PSA 9") or raw condition ("NM"), market $ as the vendor's collection
 * app reports it (0 = the export has no value for this card), intent, location at the live show ("-" = left out
 * of the case), status at the live show.
 * There is no asking price anywhere: ShowSwap shows a market value and the vendor names the price at the booth.
 */
type Row = [
  string, string, string, number, string, string, number, Intent,
  (CardLocation | "-")?, ShowCardStatus?,
];

const F: CardLocation = "on_floor", B: CardLocation = "behind_case", O: CardLocation = "off_site";

const VINTAGE: Row[] = [
  ["Charizard", "Base Set", "4/102", 1999, "Holo Unlimited", "PSA 9", 2250, "sale_or_trade", F],
  ["Charizard", "Base Set", "4/102", 1999, "Holo 1st Edition Shadowless", "PSA 7", 21000, "pc", B],
  ["Charizard", "Base Set", "4/102", 1999, "Holo Shadowless", "CGC 8", 3700, "for_sale", B],
  ["Blastoise", "Base Set", "2/102", 1999, "Holo Unlimited", "PSA 8", 400, "for_sale", F],
  ["Venusaur", "Base Set", "15/102", 1999, "Holo Unlimited", "PSA 9", 610, "for_sale", F],
  ["Alakazam", "Base Set", "1/102", 1999, "Holo Unlimited", "LP", 40, "for_sale", F],
  ["Mewtwo", "Base Set", "10/102", 1999, "Holo Unlimited", "NM", 85, "sale_or_trade", F],
  ["Pikachu", "Base Set", "58/102", 1999, "Red Cheeks 1st Edition", "PSA 8", 700, "for_sale", F, "sold"],
  ["Gyarados", "Base Set", "6/102", 1999, "Holo Unlimited", "MP", 0, "for_sale", F],
  ["Scyther", "Jungle", "10/64", 1999, "Holo 1st Edition", "PSA 9", 290, "for_sale", F],
  ["Snorlax", "Jungle", "11/64", 1999, "Holo Unlimited", "NM", 65, "for_trade", F, "traded"],
  ["Vaporeon", "Jungle", "12/64", 1999, "Holo 1st Edition", "PSA 8", 230, "sale_or_trade", F],
  ["Gengar", "Fossil", "5/62", 1999, "Holo 1st Edition", "PSA 9", 540, "for_sale", F],
  ["Dragonite", "Fossil", "4/62", 1999, "Holo Unlimited", "LP", 45, "for_sale", F],
  ["Dark Charizard", "Team Rocket", "4/82", 2000, "Holo 1st Edition", "PSA 8", 690, "sale_or_trade", B],
  ["Dark Blastoise", "Team Rocket", "3/82", 2000, "Holo Unlimited", "NM", 80, "for_sale", F],
  ["Blaine's Charizard", "Gym Challenge", "2/132", 2000, "Holo 1st Edition", "PSA 8", 1100, "for_sale", B],
  ["Sabrina's Gengar", "Gym Heroes", "14/132", 2000, "Holo Unlimited", "NM", 105, "for_trade", F],
  ["Lugia", "Neo Genesis", "9/111", 2000, "Holo 1st Edition", "BGS 8.5", 4200, "pc", B],
  ["Typhlosion", "Neo Genesis", "17/111", 2000, "Holo Unlimited", "PSA 9", 360, "for_sale", F],
  ["Umbreon", "Neo Discovery", "13/75", 2001, "Holo Unlimited", "PSA 8", 500, "sale_or_trade", F],
  ["Espeon", "Neo Discovery", "1/75", 2001, "Holo 1st Edition", "PSA 9", 870, "for_sale", B],
  ["Shining Gyarados", "Neo Revelation", "65/64", 2001, "Shining", "PSA 8", 1250, "for_trade", B],
  ["Shining Charizard", "Neo Destiny", "107/105", 2002, "Shining 1st Edition", "PSA 9", 9800, "pc", O],
  ["Crystal Charizard", "Skyridge", "146/144", 2003, "Crystal Holo", "CGC 8.5", 7400, "pc", O],
  ["Rayquaza", "EX Deoxys", "107/107", 2005, "Gold Star", "PSA 8", 6500, "sale_or_trade", O],
  ["Umbreon", "POP Series 5", "17/17", 2007, "Gold Star", "PSA 9", 14500, "pc", O],
  ["Ancient Mew", "Movie Promo", "", 2000, "Holo", "NM", 50, "for_sale", F],
  ["Booster Pack", "Fossil", "", 1999, "1st Edition Sealed (Lapras art)", "NM", 900, "for_sale", B],
  ["Trainer Deck B", "Base Set", "", 1999, "Sealed", "NM", 1700, "for_trade", "-"],
  ["Lugia", "Aquapolis", "149/147", 2003, "Crystal Holo", "PSA 8", 2600, "pc", "-"],
];

/** The attendee's own collection. None of it is in a case. */
const FAN: Row[] = [
  ["Typhlosion", "Neo Genesis", "17/111", 2000, "Holo Unlimited", "PSA 8", 170, "for_trade"],
  ["Feraligatr", "Neo Genesis", "5/111", 2000, "Holo 1st Edition", "PSA 8", 210, "for_trade"],
  ["Umbreon V", "Evolving Skies", "189/203", 2021, "Alternate Art", "NM", 230, "sale_or_trade"],
  ["Slowking", "Neo Genesis", "14/111", 2000, "Holo Unlimited", "NM", 0, "for_trade"],
  ["Lapras", "Fossil", "10/62", 1999, "Holo Unlimited", "NM", 45, "for_trade"],
  ["Jolteon", "Jungle", "4/64", 1999, "Holo Unlimited", "PSA 9", 190, "sale_or_trade"],
  ["Hitmonchan", "Base Set", "7/102", 1999, "Holo Unlimited", "LP", 18, "for_trade"],
  ["Ampharos", "Neo Genesis", "1/111", 2000, "Holo Unlimited", "NM", 60, "for_trade"],
  ["Charizard", "Base Set 2", "4/130", 2000, "Holo", "MP", 110, "pc"],
  ["Togepi", "Southern Islands", "4/18", 2001, "Reverse Holo", "NM", 25, "pc"],
];

const MODERN: Row[] = [
  ["Umbreon VMAX", "Evolving Skies", "215/203", 2021, "Alternate Art Secret", "PSA 10", 1950, "sale_or_trade", B],
  ["Umbreon VMAX", "Evolving Skies", "215/203", 2021, "Alternate Art Secret", "NM", 950, "for_sale", F],
  ["Rayquaza VMAX", "Evolving Skies", "218/203", 2021, "Alternate Art Secret", "PSA 9", 500, "for_sale", F],
  ["Sylveon VMAX", "Evolving Skies", "212/203", 2021, "Alternate Art Secret", "NM", 220, "for_sale", F],
  ["Glaceon VMAX", "Evolving Skies", "209/203", 2021, "Alternate Art Secret", "NM", 145, "for_trade", F],
  ["Giratina V", "Lost Origin", "186/196", 2022, "Alternate Art", "PSA 10", 1180, "sale_or_trade", B],
  ["Giratina V", "Lost Origin", "186/196", 2022, "Alternate Art", "NM", 500, "for_sale", F, "sold"],
  ["Aerodactyl V", "Lost Origin", "180/196", 2022, "Alternate Art", "NM", 130, "for_sale", F],
  ["Lugia V", "Silver Tempest", "186/195", 2022, "Alternate Art", "PSA 10", 610, "for_sale", F],
  ["Charizard V", "Brilliant Stars", "154/172", 2022, "Alternate Art", "NM", 170, "for_sale", F],
  ["Charizard VSTAR", "Brilliant Stars", "174/172", 2022, "Rainbow Secret", "PSA 10", 240, "for_sale", F],
  ["Charizard ex", "Obsidian Flames", "223/197", 2023, "Special Illustration Rare", "NM", 90, "for_sale", F],
  ["Charizard ex", "151", "199/165", 2023, "Special Illustration Rare", "PSA 10", 410, "sale_or_trade", F],
  ["Charizard ex", "Paldean Fates", "234/091", 2024, "Shiny Special Illustration Rare", "NM", 200, "for_sale", F],
  ["Mew ex", "151", "205/165", 2023, "Hyper Rare Gold", "NM", 35, "for_trade", F],
  ["Erika's Invitation", "151", "203/165", 2023, "Special Illustration Rare", "NM", 60, "for_sale", F],
  ["Blastoise ex", "151", "200/165", 2023, "Special Illustration Rare", "NM", 75, "for_sale", F],
  ["Iono", "Paldea Evolved", "269/193", 2023, "Special Illustration Rare", "PSA 10", 225, "for_sale", F],
  ["Magikarp", "Paldea Evolved", "203/193", 2023, "Illustration Rare", "PSA 10", 290, "sale_or_trade", F],
  ["Gardevoir ex", "Scarlet & Violet", "245/198", 2023, "Special Illustration Rare", "NM", 55, "for_sale", F],
  ["Miriam", "Scarlet & Violet", "251/198", 2023, "Special Illustration Rare", "NM", 68, "for_trade", F],
  ["Pikachu ex", "Surging Sparks", "238/191", 2024, "Special Illustration Rare", "NM", 400, "sale_or_trade", F],
  ["Latias ex", "Surging Sparks", "239/191", 2024, "Special Illustration Rare", "NM", 180, "for_sale", F],
  ["Umbreon ex", "Prismatic Evolutions", "161/131", 2025, "Special Illustration Rare", "PSA 10", 2900, "pc", B],
  ["Sylveon ex", "Prismatic Evolutions", "156/131", 2025, "Special Illustration Rare", "NM", 250, "for_sale", F],
  ["Moonbreon Display Lot", "Evolving Skies", "", 2021, "Sealed Booster Box", "NM", 1600, "for_sale", O],
  ["Pikachu", "Van Gogh Museum Promo", "085", 2023, "Pikachu with Grey Felt Hat", "PSA 10", 1500, "pc", O],
  ["Gengar VMAX", "Fusion Strike", "271/264", 2021, "Alternate Art Secret", "PSA 9", 460, "for_sale", F],
  ["Espeon VMAX", "Fusion Strike", "270/264", 2021, "Alternate Art Secret", "NM", 280, "for_trade", "-"],
  ["Ho-Oh V", "Silver Tempest", "187/195", 2022, "Alternate Art", "PSA 10", 225, "for_trade", B],
];

const HOOPS: Row[] = [
  ["Luka Doncic", "Prizm", "280", 2018, "Silver", "PSA 10", 1380, "sale_or_trade", F],
  ["Luka Doncic", "Prizm", "280", 2018, "Base", "PSA 10", 245, "for_sale", F],
  ["Luka Doncic", "Donruss Optic", "177", 2018, "Holo Rated Rookie", "BGS 9.5", 490, "for_sale", F],
  ["Trae Young", "Prizm", "78", 2018, "Silver", "PSA 10", 230, "for_sale", F],
  ["Shai Gilgeous-Alexander", "Prizm", "184", 2018, "Silver", "PSA 10", 1800, "sale_or_trade", B],
  ["Shai Gilgeous-Alexander", "Donruss Optic", "162", 2018, "Rated Rookie", "PSA 9", 150, "for_sale", F],
  ["Ja Morant", "Prizm", "249", 2019, "Silver", "PSA 10", 295, "for_sale", F],
  ["Zion Williamson", "Prizm", "248", 2019, "Silver", "PSA 10", 270, "for_trade", F, "traded"],
  ["Anthony Edwards", "Prizm", "258", 2020, "Silver", "PSA 10", 590, "sale_or_trade", F],
  ["Anthony Edwards", "Donruss Optic", "151", 2020, "Holo Rated Rookie", "PSA 10", 310, "for_sale", F, "sold"],
  ["LaMelo Ball", "Prizm", "278", 2020, "Silver", "PSA 10", 180, "for_sale", F],
  ["Tyrese Haliburton", "Prizm", "262", 2020, "Silver", "PSA 10", 200, "for_sale", F],
  ["Cade Cunningham", "Prizm", "282", 2021, "Silver", "PSA 10", 320, "sale_or_trade", F],
  ["Cade Cunningham", "Select", "30", 2021, "Concourse Tie-Dye /25", "BGS 9.5", 2600, "pc", B],
  ["Cade Cunningham", "National Treasures", "101", 2021, "Rookie Patch Auto /99", "BGS 9", 6200, "pc", O],
  ["Jalen Duren", "Prizm", "265", 2022, "Silver", "NM", 15, "for_sale", F],
  ["Ausar Thompson", "Prizm", "140", 2023, "Silver", "NM", 20, "for_sale", F],
  ["Paolo Banchero", "Prizm", "249", 2022, "Silver", "PSA 10", 140, "for_sale", F],
  ["Victor Wembanyama", "Prizm", "136", 2023, "Silver", "PSA 10", 740, "sale_or_trade", F],
  ["Victor Wembanyama", "Prizm", "136", 2023, "Base", "NM", 42, "for_sale", F],
  ["Victor Wembanyama", "Topps Chrome", "1", 2023, "Refractor", "PSA 10", 400, "for_trade", B],
  ["LeBron James", "Topps Chrome", "111", 2003, "Base Rookie", "PSA 9", 4000, "sale_or_trade", B],
  ["LeBron James", "Upper Deck", "301", 2003, "Star Rookie", "PSA 10", 860, "for_sale", F],
  ["Kobe Bryant", "Topps Chrome", "138", 1996, "Base Rookie", "PSA 9", 2950, "for_sale", B],
  ["Kobe Bryant", "Skybox Premium", "203", 1996, "Rookie", "PSA 8", 130, "for_sale", F],
  ["Michael Jordan", "Fleer", "57", 1986, "Rookie", "PSA 6", 6800, "pc", B],
  ["Michael Jordan", "Fleer", "8", 1987, "Sticker", "PSA 8", 750, "for_sale", F],
  ["Stephen Curry", "Topps Chrome", "101", 2009, "Rookie /999", "BGS 9.5", 9500, "pc", O],
  ["Giannis Antetokounmpo", "Prizm", "290", 2013, "Base Rookie", "PSA 10", 1300, "sale_or_trade", B],
  ["Nikola Jokic", "Prizm", "335", 2015, "Base Rookie", "PSA 10", 850, "for_sale", F],
  ["Isiah Thomas", "Star", "261", 1984, "XRC", "PSA 8", 180, "for_trade", "-"],
];

const GRIDIRON: Row[] = [
  ["Patrick Mahomes II", "Prizm", "269", 2017, "Base Rookie", "PSA 10", 1420, "sale_or_trade", B],
  ["Patrick Mahomes II", "Donruss Optic", "177", 2017, "Rated Rookie", "PSA 10", 1050, "for_sale", F],
  ["Josh Allen", "Prizm", "205", 2018, "Base Rookie", "PSA 10", 590, "for_sale", F],
  ["Lamar Jackson", "Prizm", "212", 2018, "Silver", "PSA 10", 1100, "sale_or_trade", F],
  ["Joe Burrow", "Prizm", "307", 2020, "Silver", "PSA 10", 520, "for_sale", F],
  ["Justin Herbert", "Prizm", "325", 2020, "Base Rookie", "PSA 10", 130, "for_sale", F],
  ["Jalen Hurts", "Prizm", "343", 2020, "Silver", "PSA 9", 150, "for_trade", F],
  ["C.J. Stroud", "Prizm", "339", 2023, "Silver", "PSA 10", 275, "for_sale", F],
  ["Jayden Daniels", "Prizm", "347", 2024, "Silver", "NM", 100, "for_sale", F],
  ["Caleb Williams", "Prizm", "301", 2024, "Silver", "PSA 10", 245, "sale_or_trade", F],
  ["Jahmyr Gibbs", "Prizm", "341", 2023, "Silver", "PSA 10", 170, "for_sale", F, "sold"],
  ["Amon-Ra St. Brown", "Prizm", "390", 2021, "Silver", "PSA 10", 220, "for_sale", F],
  ["Aidan Hutchinson", "Prizm", "310", 2022, "Silver", "NM", 32, "for_sale", F],
  ["Barry Sanders", "Score", "257", 1989, "Rookie", "PSA 9", 295, "sale_or_trade", F],
  ["Barry Sanders", "Topps Traded", "83T", 1989, "Rookie", "PSA 10", 140, "for_sale", F],
  ["Tom Brady", "Bowman Chrome", "236", 2000, "Rookie", "PSA 9", 7800, "pc", B],
  ["Tom Brady", "Upper Deck", "254", 2000, "Star Rookie", "PSA 8", 400, "for_sale", F],
  ["Peyton Manning", "Topps Chrome", "165", 1998, "Rookie", "PSA 9", 230, "for_sale", F],
  ["Walter Payton", "Topps", "148", 1976, "Rookie", "PSA 7", 500, "for_trade", B],
  ["Shohei Ohtani", "Topps Chrome", "150", 2018, "Rookie Refractor", "PSA 10", 460, "sale_or_trade", F],
  ["Shohei Ohtani", "Topps Update", "US1", 2018, "Rookie Debut", "PSA 10", 110, "for_sale", F],
  ["Shohei Ohtani", "Bowman Chrome", "BCP-1", 2018, "Prospect Auto", "BGS 9.5", 5200, "pc", O],
  ["Mike Trout", "Topps Update", "US175", 2011, "Rookie", "PSA 9", 1000, "sale_or_trade", B],
  ["Aaron Judge", "Topps Chrome", "169", 2017, "Rookie", "PSA 10", 200, "for_sale", F],
  ["Julio Rodriguez", "Topps Chrome", "40", 2022, "Rookie Refractor", "PSA 10", 90, "for_sale", F],
  ["Paul Skenes", "Topps Chrome Update", "USC150", 2024, "Rookie Debut Patch Refractor", "PSA 10", 360, "for_sale", F],
  ["Derek Jeter", "SP", "279", 1993, "Foil Rookie", "PSA 8", 2000, "sale_or_trade", B],
  ["Ken Griffey Jr.", "Upper Deck", "1", 1989, "Star Rookie", "PSA 9", 180, "for_sale", F],
  ["Ken Griffey Jr.", "Topps Traded Tiffany", "41T", 1989, "Rookie", "PSA 10", 2400, "pc", O],
  ["Riley Greene", "Bowman Chrome", "CPA-RG", 2019, "1st Bowman Auto", "PSA 10", 320, "for_trade", F],
  ["Tarik Skubal", "Topps Chrome", "165", 2021, "Rookie Refractor", "NM", 0, "for_sale", "-"],
];

/** Another attendee's collection: the middle of a trade loop. */
const SAM: Row[] = [
  ["Calvin Johnson", "Topps Chrome", "TC200", 2007, "Rookie", "PSA 9", 250, "for_trade"],
  ["Matthew Stafford", "Topps Chrome", "TC210", 2009, "Rookie Refractor", "PSA 9", 190, "for_trade"],
];

/** A vendor who has only signed up for the later show, with what the live show's crowd asks for in vain. */
const NORTH: Row[] = [
  ["Connor McDavid", "Upper Deck Young Guns", "201", 2015, "Rookie", "PSA 10", 1500, "for_sale"],
  ["Connor Bedard", "Upper Deck Young Guns", "451", 2023, "Rookie", "PSA 10", 480, "for_sale"],
  ["Sidney Crosby", "Upper Deck Young Guns", "201", 2005, "Rookie", "PSA 9", 1900, "sale_or_trade"],
  ["Steve Yzerman", "O-Pee-Chee", "67", 1984, "Rookie", "PSA 8", 320, "for_sale"],
  ["Wayne Gretzky", "O-Pee-Chee", "18", 1979, "Rookie", "PSA 5", 2900, "pc"],
  ["Moritz Seider", "Upper Deck Young Guns", "207", 2021, "Rookie", "NM", 35, "for_trade"],
];

// "Finish my set": every card of Base Set, by number, and who has which.
const BASE_SET = (
  "Alakazam|Blastoise|Chansey|Charizard|Clefairy|Gyarados|Hitmonchan|Machamp|Magneton|Mewtwo|Nidoking|Ninetales|Poliwrath|Raichu|Venusaur|Zapdos|Beedrill|" +
  "Dragonair|Dugtrio|Electabuzz|Electrode|Pidgeotto|Arcanine|Charmeleon|Dewgong|Dratini|Farfetch'd|Growlithe|Haunter|Ivysaur|Jynx|Kadabra|Kakuna|Machoke|" +
  "Magikarp|Magmar|Nidorino|Poliwhirl|Porygon|Raticate|Seel|Wartortle|Abra|Bulbasaur|Caterpie|Charmander|Diglett|Doduo|Drowzee|Gastly|Koffing|Machop|Magnemite|" +
  "Metapod|Nidoran♂|Onix|Pidgey|Pikachu|Poliwag|Ponyta|Rattata|Sandshrew|Squirtle|Starmie|Staryu|Tangela|Voltorb|Vulpix|Weedle|Clefairy Doll|Computer Search|" +
  "Devolution Spray|Impostor Professor Oak|Item Finder|Lass|Pokémon Breeder|Pokémon Trader|Scoop Up|Super Energy Removal|Defender|Energy Retrieval|Full Heal|" +
  "Maintenance|PlusPower|Pokémon Center|Pokémon Flute|Pokédex|Professor Oak|Revive|Super Potion|Bill|Energy Removal|Gust of Wind|Potion|Switch|" +
  "Double Colorless Energy|Fighting Energy|Fire Energy|Grass Energy|Lightning Energy|Psychic Energy|Water Energy"
).split("|");
/** What the attendee still needs. They own the other 61. */
const FAN_HOLES = new Set([
  1, 2, 4, 6, 8, 9, 10, 12, 14, 15, 16, 18, 20, 21, 23, 24, 25, 26, 30, 32, 36, 38, 39, 42, 44, 46, 58, 63, 66, 71, 73, 74, 77, 78, 79, 85, 88, 89, 90, 92, 96,
]);
/** Loose Base Set cards in vendors' binders: number, condition, market $, where it is. */
type Loose = [number: number, condition: string, market: number, location: CardLocation];
const VINTAGE_BINDER: Loose[] = [
  [14, "LP", 48, B], [16, "NM", 52, B], [18, "NM", 9, B], [20, "LP", 7, B], [23, "NM", 6, B], [58, "NM", 8, B], [96, "NM", 5, B], [71, "LP", 14, B], [9, "LP", 28, O], [12, "NM", 45, O],
];
const MODERN_BINDER: Loose[] = [[44, "NM", 7, F], [46, "NM", 8, F], [63, "NM", 7, F], [58, "LP", 5, F], [20, "NM", 9, F]];
const GRIDIRON_BINDER: Loose[] = [[24, "LP", 5, F], [30, "NM", 6, F], [42, "NM", 6, F], [46, "MP", 4, F]];
const baseRow = ([n, condition, market]: readonly [number, string, number, ...unknown[]], intent: Intent): Row =>
  [BASE_SET[n - 1], "Base Set", `${n}/102`, 1999, n <= 16 ? "Holo Unlimited" : "Unlimited", condition, market, intent];
/** The attendee's sports set: its cards do not say how many there are. */
const FAN_SCORE: Row[] = [
  ["Joe Montana", "Score", "1", 1989, "", "NM", 3, "pc"], ["Michael Irvin", "Score", "18", 1989, "Rookie", "NM", 6, "pc"], ["Cris Carter", "Score", "72", 1989, "Rookie", "NM", 5, "pc"],
  ["Tim Brown", "Score", "86", 1989, "Rookie", "NM", 4, "pc"], ["Thurman Thomas", "Score", "211", 1989, "Rookie", "NM", 4, "pc"], ["Deion Sanders", "Score", "246", 1989, "Rookie", "NM", 9, "pc"],
  ["Derrick Thomas", "Score", "258", 1989, "Rookie", "NM", 4, "pc"], ["Troy Aikman", "Score", "270", 1989, "Rookie", "NM", 9, "pc"],
];

/**
 * What the crowd at the live show has searched for this morning: how many people, and the ways they put it. Recorded the way
 * a real search is, so groups, categories and answers are worked out and not made up here.
 */
const ASKS: [people: number, ...wordings: string[]][] = [
  [11, "lugia aquapolis", "Aquapolis Lugia", "crystal lugia aquapolis"],
  [14, "connor mcdavid young guns", "mcdavid young guns", "Connor McDavid"],
  [9, "connor bedard young guns", "Bedard young guns"],
  [6, "steve yzerman rookie", "yzerman rookie"],
  [8, "luffy manga", "luffy manga rare"],
  [5, "pikachu illustrator"],
  [4, "rayquaza gold star", "gold star rayquaza"],
  [4, "tarik skubal", "skubal"],
  [4, "espeon vmax alt", "espeon vmax"],
  [5, "snorlax jungle"],
  [8, "shining gyarados", "shining gyarados neo revelation"],
  [13, "Charizard base", "base charizard", "CHARIZARD Base Set"],
  [7, "umbreon vmax", "umbreon vmax evolving skies"],
  [10, "cade cunningham", "cade cunningham prizm"],
  [6, "kobe bryant topps chrome", "kobe topps chrome"],
  [6, "wembanyama prizm", "victor wembanyama"],
  [4, "barry sanders score", "barry sanders rookie"],
  [3, "espeon neo discovery"],
  [2, "black lotus alpha"],
  [1, "dark magician girl"],
];

function seedAsks(showId: number): void {
  let person = 0;
  for (const [people, ...wordings] of ASKS) {
    for (let i = 0; i < people; i++, person++) {
      // Over the last six hours, busiest in the middle.
      const minutes = 5 + ((person * 97) % 180) + ((person * 53) % 180);
      recordAsk({ showId, visit: `demo-${person}`, q: wordings[i % wordings.length] }, new Date(Date.now() - minutes * 60_000));
    }
  }
}

// The PC trail: what the owners wrote on their cards' placards, "<vendor index>:<name>:<variant>". Tom Brady has none yet.
const STORIES: [key: string, story: string][] = [
  ["0:Charizard:Holo 1st Edition Shadowless", "Pulled this in 1999, first pack my dad bought me. He still asks where it is."],
  ["0:Lugia:Holo 1st Edition", "Traded my whole binder for it in eighth grade. Everybody said I was crazy. Come and tell me I was right."],
  ["0:Shining Charizard:Shining 1st Edition", "The last card I needed for Neo Destiny. It took eleven years."],
  ["1:Umbreon ex:Special Illustration Rare", "My daughter picked the pack. She lets me keep it in the case as long as I never sell it."],
  ["2:Cade Cunningham:Concourse Tie-Dye /25", "Bought it the night he was drafted. Number 2 of 25, and he wears number 2."],
  ["2:Michael Jordan:Rookie", "It was in a shoebox at an estate sale, under some baseball commons. My hands were shaking when I paid."],
];

function seedTrail(showId: number, id: (key: string) => number, fan: number, v: { vintage: number; modern: number; hoops: number; gridiron: number; organizer: number }): void {
  const db = getDb();
  const card = (key: string) => (db.prepare("SELECT card_id FROM show_cards WHERE id = ?").get(id(key)) as { card_id: number }).card_id;
  const owner = [v.vintage, v.modern, v.hoops, v.gridiron];
  for (const [key, story] of STORIES) setStory(owner[Number(key[0])], card(key), story);
  // Collected the way it is done at the table: the code of the moment, from the owner's own screen.
  const at = new Date();
  const see = (key: string, ...people: number[]) => {
    const { code } = stampCode(owner[Number(key[0])], id(key), at);
    for (const person of people) stampWithCode(person, { showCardId: id(key) }, code, at);
  };
  see("0:Lugia:Holo 1st Edition", v.modern, v.hoops, v.gridiron, v.organizer);
  see("0:Charizard:Holo 1st Edition Shadowless", v.modern);
  see("1:Umbreon ex:Special Illustration Rare", fan, v.hoops);
  see("3:Tom Brady:Rookie", fan);
  // The attendee's log goes back further than the shows listed here.
  const before = db.prepare(
    `INSERT INTO stamps (user_id, show_id, seen_at, show_name, vendor_name, booth, name, category, set_name, card_number, year, variant, grader, grade)
     VALUES (?, NULL, ?, 'Ann Arbor Card Fair', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const then = (minutes: number) => new Date(at.getTime() - 63 * 86_400_000 + minutes * 60_000).toISOString();
  before.run(fan, then(0), "Blue Line Cards", "7", "Wayne Gretzky", "Hockey", "O-Pee-Chee", "18", 1979, "Rookie", "PSA", "5");
  before.run(fan, then(25), "Vintage Vault", "12", "Umbreon", "Pokemon", "POP Series 5", "17/17", 2007, "Gold Star", "PSA", "9");
  before.run(fan, then(70), "Hardwood Slabs", "31", "Stephen Curry", "Basketball", "Topps Chrome", "101", 2009, "Rookie /999", "BGS", "9.5");
}

/**
 * Cards that have been places. Their earlier pages came along when today's vendor got them, as they do for real: from fairs
 * that are not listed here. days ago; the booth ('' = changed hands); whose booth, or who gave it to whom; how many came to see it.
 */
type Page = [daysAgo: number, show: string, booth: string, who: string, to?: string, people?: number];
const TRAVELS: [key: string, pages: Page[]][] = [
  ["0:Charizard:Holo Unlimited", [
    [612, "Toledo Card & Coin", "18", "Glass City Slabs"], [543, "Ann Arbor Card Fair", "18", "Glass City Slabs"], [543, "Ann Arbor Card Fair", "", "Glass City Slabs", ""],
    [301, "Novi Winter Show", "C6", "Woodward Cards", undefined, 5], [210, "Grand Rapids Collectors Day", "22", "Woodward Cards"], [210, "Grand Rapids Collectors Day", "", "Woodward Cards", "Vintage Vault"],
    [63, "Ann Arbor Card Fair", "12", "Vintage Vault"],
  ]],
  ["3:Ken Griffey Jr.:Star Rookie", [[154, "Lansing Sports Card Show", "9", "Capital Cardboard"], [154, "Lansing Sports Card Show", "", "Capital Cardboard", "Diamond & Gridiron"]]],
  ["0:Lugia:Holo 1st Edition", [[301, "Novi Winter Show", "A3", "Vintage Vault", undefined, 4]]],
];
function seedPassports(id: (key: string) => number, seen: readonly number[]): void {
  const db = getDb();
  const page = db.prepare("INSERT INTO passport_pages (card_id, kind, at, show_name, timezone, booth, from_name, to_name, people) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)");
  for (const [key, pages] of TRAVELS) {
    const { card_id } = db.prepare("SELECT card_id FROM show_cards WHERE id = ?").get(id(key)) as { card_id: number };
    for (const [ago, show, booth, who, to, people = 0] of pages) {
      const move = to !== undefined;
      page.run(card_id, move ? "move" : "show", move ? `${day(-ago)}T19:00:00.000Z` : day(-ago), show, SHOW_TIMEZONE, booth, who, to ?? "", people);
    }
    const most = Math.max(...pages.map((p) => p[5] ?? 0));
    for (const person of seen.slice(0, most)) db.prepare("INSERT OR IGNORE INTO passport_visitors (card_id, user_id) VALUES (?, ?)").run(card_id, person);
  }
}

const GRADERS = new Set(["PSA", "BGS", "CGC", "SGC"]);
function categoryFor(source: CardSource, row: Row): string {
  if (source === "collectr" || source === "rarecandy") return "Pokemon";
  if (source === "alt") return "Basketball";
  return /Topps|Bowman|Upper Deck|^SP$/.test(row[1]) && !["Peyton Manning", "Walter Payton", "Barry Sanders", "Tom Brady"].includes(row[0])
    ? "Baseball"
    : "Football";
}

function toImported(source: CardSource, row: Row, i: number): ImportedCard {
  const [name, set_name, card_number, year, variant, gradeOrCond, market, intent] = row;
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
    market_cents: market > 0 ? market * 100 : null,
    image_url: "",
    notes: intent === "pc" ? "Personal collection. Not for sale, but happy to show it. Just ask." : "",
    intent,
    external_id: `${source}-${1000 + i}`,
    dedupe_key: `${source}:${1000 + i}`,
  };
}

/**
 * A few cards also get a TCGplayer, eBay or Alt figure, so the demo shows several sources on one card without
 * waiting for a refresh (every other card shows the value from its collection export, the "import" source).
 * These rows are demo figures, not fetched ones: a real refresh replaces them, and eBay's are only shown for a day.
 *
 * COUPLING: src/lib/pricing has no public way to store a quote, so this writes its two tables directly and
 * rebuilds its private lookup key (lookupKey in src/lib/pricing/index.ts). If that key changes, getQuotes stops
 * showing these rows; the check at the end says so instead of failing the seed.
 */
function seedSourceQuotes(): void {
  const db = getDb();
  const hasTables = db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name IN ('card_prices', 'card_price_checks')").get() as { n: number };
  if (hasTables.n < 2) return void console.log("Source quotes not seeded: the card_prices tables are not in this database.");
  type Demo = [name: string, variant: string, source: "tcgplayer" | "ebay" | "alt", dollars: number, basis: string, url: string];
  const DEMO: Demo[] = [
    ["Alakazam", "Holo Unlimited", "tcgplayer", 42, "Market price, lightly played", "https://www.tcgplayer.com/search/pokemon/product?q=Alakazam%20Base%20Set"],
    ["Alakazam", "Holo Unlimited", "ebay", 38, "Median of 14 listings", "https://www.ebay.com/sch/i.html?_nkw=Alakazam+Base+Set+1%2F102"],
    ["Mewtwo", "Holo Unlimited", "tcgplayer", 88, "Market price, near mint", "https://www.tcgplayer.com/search/pokemon/product?q=Mewtwo%20Base%20Set"],
    ["Mewtwo", "Holo Unlimited", "ebay", 81, "Median of 9 listings", "https://www.ebay.com/sch/i.html?_nkw=Mewtwo+Base+Set+10%2F102"],
    ["Charizard", "Holo Unlimited", "ebay", 2310, "Median of 6 listings", "https://www.ebay.com/sch/i.html?_nkw=Charizard+Base+Set+4%2F102+PSA+9"],
    ["Charizard", "Holo Unlimited", "alt", 2195, "Last sale, Nov 2026", "https://app.alt.xyz/browse?query=Charizard%20Base%20Set%20PSA%209"],
    ["Cade Cunningham", "Silver", "ebay", 92, "Median of 11 listings", "https://www.ebay.com/sch/i.html?_nkw=Cade+Cunningham+Prizm+Silver"],
  ];
  const find = db.prepare("SELECT * FROM cards WHERE name = ? AND variant = ?");
  const check = db.prepare("INSERT OR REPLACE INTO card_price_checks (card_id, source, outcome, lookup_key, checked_at) VALUES (?, ?, 'hit', ?, ?)");
  const price = db.prepare("INSERT OR REPLACE INTO card_prices (card_id, source, cents, basis, url, fetched_at) VALUES (?, ?, ?, ?, ?, ?)");
  const at = new Date().toISOString();
  const ids = new Set<number>();
  db.transaction(() => {
    for (const [name, variant, source, dollars, basis, url] of DEMO) {
      for (const c of find.all(name, variant) as Card[]) {
        const key = JSON.stringify([
          norm(c.name), norm(c.category), norm(c.set_name), c.card_number.trim().toLowerCase(), c.year,
          c.variant.trim().toLowerCase(), norm(c.condition), norm(c.grader), norm(c.grade),
        ]);
        check.run(c.id, source, key, at);
        price.run(c.id, source, dollars * 100, basis, url, at);
        ids.add(c.id);
      }
    }
  })();
  const shown = Object.values(getQuotes([...ids])).flat().filter((q) => q.source !== "import").length;
  console.log(`Seeded ${DEMO.length} demo source quotes on ${ids.size} cards; ${shown} are shown by getQuotes.`);
  if (shown === 0) console.warn("None of them is shown: the lookup key in src/lib/pricing has probably changed (see seedSourceQuotes).");
}

/** The live show's hall: rows A to H, 24 booths each, back to back in pairs with a cross aisle down the middle. */
function demoHall(): FloorMap {
  const front: FloorMap = {
    cols: 27, rows: 16, booths: [],
    landmarks: [{ kind: "grading", x: 1, y: 0, w: 4, h: 2 }, { kind: "stage", x: 11, y: 0, w: 5, h: 2 }, { kind: "food", x: 22, y: 0, w: 4, h: 2 }],
  };
  const hall = addRows(front, { from: "A", to: "H", perRow: 24, aisleEvery: 2, gapEvery: 12, twoDigits: true, direction: "across" });
  return {
    ...hall,
    landmarks: [...hall.landmarks, { kind: "restrooms", x: 1, y: 15, w: 4, h: 1 }, { kind: "entrance", x: 11, y: 15, w: 5, h: 1 }],
  };
}

export const DEMO_EMAIL_DOMAIN = "@showswap.test";
const ORGANIZER_EMAIL = `organizer${DEMO_EMAIL_DOMAIN}`;

/** Wipes every table, then writes the demo data. Every demo account gets the password `password()` returns for it. */
export function seedDemo(password: () => string): void {
  const db = getDb();
  db.transaction(() => {
    for (const t of ["show_asks", "trades", "notifications", "wants", "messages", "threads", "reservations", "show_cards", "show_vendors", "list_cards", "lists", "handovers", "cards", "shows", "sessions", "users"]) {
      db.prepare(`DELETE FROM ${t}`).run();
    }

    const mk = (email: string, name: string, bio: string) => createUser({ email, name, bio, password: password() });
    const organizer = mk(ORGANIZER_EMAIL, "Great Lakes Card Shows", "We run monthly card shows across Michigan.");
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
      name: LIVE_SHOW.name, venue: "Suburban Collection Showplace", city: "Novi", region: "MI",
      starts_on: day(LIVE_SHOW.start), ends_on: day(LIVE_SHOW.end), timezone: SHOW_TIMEZONE,
      description: "350 tables of sports, Pokemon and TCG. ShowSwap is on: search every vendor's case, including what is behind the table.",
    });
    const upcoming = createShow(organizer.id, {
      name: UPCOMING_SHOW.name, venue: "DeVos Place", city: "Grand Rapids", region: "MI",
      starts_on: day(UPCOMING_SHOW.start), ends_on: day(UPCOMING_SHOW.end), timezone: SHOW_TIMEZONE,
      description: "Two days, 200 vendors. Vendors are posting their cases early, so reserve what you want to see before you arrive.",
    });

    const north = mk("north@showswap.test", "Blue Line Cards", "Hockey, from O-Pee-Chee to Young Guns.");

    // Want lists come before the cases are filled, so filling them sends the alerts the way it does for real.
    createWant(fan.id, { query: "michael jordan fleer", form: "graded" });
    createWant(fan.id, { query: "tarik skubal refractor" });
    createWant(fan.id, { query: "cade cunningham", show_id: live.id });
    createWant(fan.id, { query: "charizard base set", min_grade: 8 });
    setWantPaused(fan.id, createWant(fan.id, { query: "neo genesis typhlosion" }).id, true);
    for (const v of vendors.slice(1)) createWant(v.user.id, { query: "charizard base set" });
    createWant(vendors[0].user.id, { query: "umbreon", form: "graded", min_grade: 9 });
    createWant(vendors[3].user.id, { query: "wembanyama prizm" });

    // Only the live show has a floor map: the other one shows what a show looks like without it.
    saveShowMap(organizer.id, live.id, demoHall());

    // showCardId lookup for the live show: "<vendor index>:<card name>:<variant>"
    const liveIds = new Map<string, number>();

    vendors.forEach((v, vi) => {
      const { cardIds } = saveImport(v.user.id, v.source, v.rows.map((r, i) => toImported(v.source, r, i)));

      // Reusable lists
      const bring = cardIds.filter((_, i) => v.rows[i][8] !== "-" && v.rows[i][8] !== O);
      const showBox = createList(v.user.id, "Everything I bring to shows", bring);
      createList(v.user.id, "Personal collection", cardIds.filter((_, i) => v.rows[i][7] === "pc"));
      if (vi === 0) createList(v.user.id, "Trade bait", cardIds.filter((_, i) => v.rows[i][7] === "for_trade" || v.rows[i][7] === "sale_or_trade"));

      // Live show: every card with a location
      const reg = registerForShow(v.user.id, live.id, v.booth, v.blurb);
      for (const loc of [F, B, O]) {
        addCardsToCase(v.user.id, live.id, cardIds.filter((_, i) => v.rows[i][8] === loc), loc);
      }
      const entries = getCase(reg.id);
      for (const e of entries) liveIds.set(`${vi}:${e.name}:${e.variant}`, e.show_card_id);
      for (const status of ["sold", "traded"] as const) {
        const ids = entries
          .filter((e) => v.rows[cardIds.indexOf(e.id)][9] === status)
          .map((e) => e.show_card_id);
        bulkUpdateCase(v.user.id, ids, { status });
      }

      // Upcoming show: three vendors have posted their case early by applying their list.
      if (vi !== 1) {
        registerForShow(v.user.id, upcoming.id, ["A04", "", "B11", "C16"][vi], v.blurb);
        applyListToCase(v.user.id, upcoming.id, showBox.id, F);
        addCardsToCase(v.user.id, upcoming.id, cardIds.filter((_, i) => v.rows[i][8] === O), O);
      }
    });

    const northCards = saveImport(north.id, "generic", NORTH.map((r, i) => ({ ...toImported("generic", r, i), category: "Hockey" }))).cardIds;
    registerForShow(north.id, upcoming.id, "D02", north.bio);
    addCardsToCase(north.id, upcoming.id, northCards, F);

    const loose = (vendor: number, cards: Loose[], shows: number[]) => {
      const ids = saveImport(vendor, "generic", cards.map((c, i) => ({ ...toImported("generic", baseRow(c, "for_sale"), 500 + i), category: "Pokemon" }))).cardIds;
      for (const show of shows) for (const at of [F, B, O]) addCardsToCase(vendor, show, ids.filter((_, i) => cards[i][3] === at), at);
    };
    loose(vendors[0].user.id, VINTAGE_BINDER, [live.id, upcoming.id]);
    loose(vendors[1].user.id, MODERN_BINDER, [live.id]);
    loose(vendors[3].user.id, GRIDIRON_BINDER, [live.id, upcoming.id]);

    // Once the cases are full, so each search finds what it would really find. Two people asked to be told.
    seedAsks(live.id);
    tellMe(fan.id, "lugia aquapolis", live.id);
    tellMe(vendors[1].user.id, "aquapolis lugia", live.id);

    // Alerts from the live show's cases have been read; the ones from the upcoming show are new.
    db.prepare("UPDATE notifications SET read_at = created_at WHERE dedupe_key LIKE ?").run(`%:show:${live.id}:%`);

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
    sendMessage(fan.id, t1.id, "Hi! Is the PSA 9 Charizard still available? I see it going for around $2,250.");
    sendMessage(vintage.id, t1.id, "Still here. Come by the booth and we can talk numbers. I'm also open to trades for Neo holos.");
    sendMessage(fan.id, t1.id, "I have a PSA 8 Neo Genesis Typhlosion I could bring. Reserved it, see you around 2.");
    sendMessage(vintage.id, t1.id, "Perfect, it's held for you at booth A12. Bring the Typhlosion.");

    const t2 = getOrCreateThread(fan.id, hoops.id, { showCardId: id("2:Cade Cunningham:Rookie Patch Auto /99") });
    sendMessage(fan.id, t2.id, "I know the Cade RPA is PC and not at the show, but would you ever move it? Could I at least see it sometime?");
    sendMessage(fan.id, t2.id, "Also interested in the Silver Prizm you have on the floor.");

    // The attendee's own collection: private, except for what goes into a trade proposal.
    const { cardIds: own } = saveImport(fan.id, "collectr", FAN.map((r, i) => toImported("collectr", r, i)));
    const [typhlosion, feraligatr, moonbreon, slowking] = own;

    // Two sets on the go: one whose cards say how big it is, one where the attendee typed it. Hitmonchan is already in the collection.
    saveImport(fan.id, "generic", [
      ...BASE_SET.flatMap((_, i) => (FAN_HOLES.has(i + 1) || i + 1 === 7 ? [] : [{ ...toImported("generic", baseRow([i + 1, i % 3 ? "NM" : "LP", 0], "pc"), 600 + i), category: "Pokemon", notes: "" }])),
      ...FAN_SCORE.map((r, i) => ({ ...toImported("generic", r, 800 + i), category: "Football", notes: "" })),
    ]);
    storeSetList("pokemon:base set", { name: "Base Set", official: 102, cards: Object.fromEntries(BASE_SET.map((name, i) => [String(i + 1), name])) });
    startSet(fan.id, "pokemon:base set");
    updateSet(fan.id, startSet(fan.id, "football:1989:score").id, { checklist: "1-330" });
    // Enough other people build Base Set for the vendors to hear that somebody is missing their cards.
    for (const v of vendors.slice(1)) startSet(v.user.id, "pokemon:base set");

    // One trade in each open state: a counter-offer for the attendee to answer, an agreed one, and one for a vendor to answer.
    const offer = proposeTrade(fan.id, {
      threadId: t1.id, attendeeCards: [typhlosion, slowking], vendorCards: [id("0:Umbreon:Holo Unlimited")],
      note: "Here is the Typhlosion. Slowking has a small nick on the back, top left.",
    });
    counterTrade(vintage.id, offer.id, {
      attendeeCards: [typhlosion, slowking], vendorCards: [id("0:Vaporeon:Holo 1st Edition"), id("0:Mewtwo:Holo Unlimited")],
      note: "Umbreon is a bit of a jump for those two. How about this instead?",
    });
    const agreed = proposeTrade(fan.id, { attendeeCards: [moonbreon], vendorCards: [id("1:Magikarp:Illustration Rare")], note: "Pack fresh, straight to a sleeve." });
    acceptTrade(modern.id, agreed.id);
    // The attendee's walk is worked out from all of the above. These were added while browsing.
    addToWalk(fan.id, lugia);
    addToWalk(fan.id, id("3:Barry Sanders:Rookie"));
    proposeTrade(fan.id, { attendeeCards: [feraligatr], vendorCards: [id("2:Victor Wembanyama:Refractor")], note: "Moving out of Neo and into rookies." });

    // Trade loops. Cards are marked first and wants written after, so nobody starts with an alert about their own demo.
    const sam = mk("sam@showswap.test", "Sam Sorter", "Lions first, then everything else.");
    const samCards = saveImport(sam.id, "cardladder", SAM.map((r, i) => toImported("cardladder", r, i))).cardIds;
    saveLoopOffers(sam.id, live.id, samCards);
    saveLoopOffers(fan.id, live.id, own.filter((_, i) => ["Jolteon", "Feraligatr", "Ampharos"].includes(FAN[i][0])));
    for (const [who, query] of [
      [vintage, "jolteon jungle"], [modern, "vaporeon jungle"], [fan, "ho-oh alternate art"],
      [sam, "feraligatr neo genesis"], [gridiron, "calvin johnson topps chrome"], [fan, "barry sanders score"],
      [vintage, "ampharos neo genesis"], [fan, "mewtwo base set"],
    ] as const) createWant(who.id, { query, show_id: live.id });
    const loopFor = (userId: number, get: string) => {
      const l = loopBoard(userId, live.id).found.find((f) => f.people[f.people.length - 1].gives.name === get);
      if (!l) throw new Error(`seed: no trade loop that gets ${get}`);
      return l.key;
    };
    // Casey's yes is the only one missing here, and here Diamond & Gridiron's.
    const ready = loopFor(fan.id, "Ho-Oh V");
    joinLoop(vintage.id, live.id, ready);
    joinLoop(modern.id, live.id, ready);
    const waiting = joinLoop(fan.id, live.id, loopFor(fan.id, "Barry Sanders"));
    acceptLoop(sam.id, waiting.id!);
    // Real ones run out in a few hours. A demo that did would greet most people with an empty page.
    db.prepare("UPDATE loops SET expires_at = ?").run(new Date(Date.now() + 2 * 86_400_000).toISOString());
    db.prepare("UPDATE notifications SET text = substr(text, 1, instr(text, ' Answer by') - 1) WHERE kind = 'loop' AND instr(text, ' Answer by') > 0").run();

    // The later show's packing lists: people ask for cards that stay at home, one vendor has started packing.
    const bringing = (vendorId: number, name: string, variant: string) => {
      const row = db
        .prepare(
          `SELECT sc.id AS id, c.id AS card FROM show_cards sc JOIN show_vendors sv ON sv.id = sc.show_vendor_id JOIN cards c ON c.id = sc.card_id
           WHERE sv.show_id = ? AND sv.user_id = ? AND c.name = ? AND c.variant = ? ORDER BY c.id`,
        )
        .get(upcoming.id, vendorId, name, variant) as { id: number; card: number };
      return row;
    };
    const [firstDay, secondDay] = [day(UPCOMING_SHOW.start), day(UPCOMING_SHOW.end)];
    const rayquaza = bringing(vintage.id, "Rayquaza", "Gold Star");
    requestBring(gridiron.id, rayquaza.id);
    requestBring(modern.id, rayquaza.id, { day: secondDay, time: "11:00" });
    requestBring(fan.id, rayquaza.id, { day: firstDay, time: "14:00" });
    requestBring(hoops.id, bringing(vintage.id, "Crystal Charizard", "Crystal Holo").id, { day: firstDay });
    confirmReservation(vintage.id, requestReservation(fan.id, bringing(vintage.id, "Gengar", "Holo 1st Edition").id, "First stop of the day.", "Right when doors open").id);
    const pack = (vendorId: number, what: "floor" | "behind" | "home", cards: number[]) =>
      applyPackTicks(vendorId, upcoming.id, cards.map((cardId, i) => ({ cardId, do: what, device: "seed", clock: i + 1, ageMs: 0 })));
    pack(vintage.id, "floor", [bringing(vintage.id, "Blastoise", "Holo Unlimited").card, bringing(vintage.id, "Venusaur", "Holo Unlimited").card]);
    const curry = bringing(hoops.id, "Stephen Curry", "Rookie /999");
    requestBring(fan.id, curry.id, { day: firstDay });
    pack(hoops.id, "behind", [curry.card]);

    seedTrail(live.id, id, fan.id, { vintage: vintage.id, modern: modern.id, hoops: hoops.id, gridiron: gridiron.id, organizer: organizer.id });
    // Bought today, and not in the collection yet: one tap on the Reservations page.
    createWant(fan.id, { query: "ken griffey upper deck" });
    seedPassports(id, [fan.id, modern.id, hoops.id, gridiron.id, organizer.id]);

    // The handshake: one vendor is at another's table, for the first half hour. Sign in as the attendee to be the second.
    const vaultBooth = getRegistration(vintage.id, live.id)!.id;
    const talk = getOverlap(modern.id, vaultBooth)!;
    showTable(modern.id, vaultBooth, { booth: talk.here.slice(0, 4).map((c) => c.show_card_id!), bag: talk.bag.map((c) => c.card_id) });
  })();

  seedSourceQuotes();

  const count = (t: string) => (db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n;
  console.log(
    `Seeded ${count("users")} users, ${count("shows")} shows, ${count("cards")} cards, ${count("show_cards")} case entries, ` +
      `${count("lists")} lists, ${count("reservations")} reservations, ${count("threads")} threads, ${count("messages")} messages.`,
  );
}

/** Once the "live" demo show is over, move both demo shows forward to the dates a fresh seed would give them. */
export function rollDemoShows(): void {
  const db = getDb();
  const find = db.prepare(
    "SELECT s.id, s.ends_on FROM shows s JOIN users u ON u.id = s.organizer_id WHERE s.name = ? AND u.email = ? ORDER BY s.id LIMIT 1",
  );
  const show = (name: string) => find.get(name, ORGANIZER_EMAIL) as { id: number; ends_on: string } | undefined;
  const live = show(LIVE_SHOW.name);
  if (!live || live.ends_on >= day(0)) return;
  // What people asked moves along with the live show, and stays in the past.
  const days = Math.round((Date.parse(day(LIVE_SHOW.end)) - Date.parse(live.ends_on)) / 86_400_000);
  const moved = "strftime('%Y-%m-%dT%H:%M:%fZ', asked_at, ?)";
  db.prepare(`UPDATE show_asks SET asked_at = ${moved} WHERE show_id = ?`).run(`+${days} days`, live.id);
  db.prepare(`UPDATE show_asks SET asked_at = ${moved} WHERE show_id = ? AND asked_at > ?`).run("-1 days", live.id, new Date().toISOString());
  // So do the stamps on the PC trail, never past now.
  db.prepare("UPDATE stamps SET seen_at = min(strftime('%Y-%m-%dT%H:%M:%fZ', seen_at, ?), ?) WHERE show_id = ?").run(`+${days} days`, new Date().toISOString(), live.id);
  // So do answers people are waiting for, and the times agreed loops meet.
  db.prepare("UPDATE loops SET expires_at = ? WHERE show_id = ? AND status = 'open'").run(new Date(Date.now() + 2 * 86_400_000).toISOString(), live.id);
  db.prepare("UPDATE loops SET meet_day = date(meet_day, ?) WHERE show_id = ? AND meet_day <> ''").run(`+${days} days`, live.id);
  // So do the days people said they would come.
  const later = show(UPCOMING_SHOW.name);
  db.prepare(
    `UPDATE bring_requests SET visit_day = date(visit_day, ?) WHERE visit_day <> '' AND show_card_id IN
     (SELECT sc.id FROM show_cards sc JOIN show_vendors sv ON sv.id = sc.show_vendor_id WHERE sv.show_id IN (?, ?))`,
  ).run(`+${days} days`, live.id, later?.id ?? 0);
  for (const s of [LIVE_SHOW, UPCOMING_SHOW]) {
    const row = show(s.name);
    if (row) db.prepare("UPDATE shows SET starts_on = ?, ends_on = ? WHERE id = ?").run(day(s.start), day(s.end), row.id);
  }
}
