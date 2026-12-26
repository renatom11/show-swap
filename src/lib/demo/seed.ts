// Demo data for ShowSwap: two shows, their vendors and attendees, and one example of every feature.
//
// HOW TO ADD EXAMPLE CONTENT FOR A NEW FEATURE: write a function (d: Demo) => void next to the others and add ONE line to the END of
// PIECES (near the bottom of this file). That is all. The same function then runs
//   - when an empty database is seeded: `npm run seed`, or the first start on Cloudflare (seedDemo);
//   - once, at the next start, on a demo that has been running for weeks, with real visitors in it (topUpDemo).
// Because of the second:
//   - Never change what a listed piece does once it has been deployed: databases that had it do not run it again. Add a new piece.
//   - Get everything from `d` (kit.ts): d.user("fan"), d.live, d.upcoming, d.at(show, "vintage", "Lugia", "Holo 1st Edition"),
//     d.own("fan", "Jolteon", "Jungle"), d.cards(...) to add to a collection, d.put(...) for a case, d.account(...) for a new
//     person. They find or add; none of them changes what is there. Do not UPDATE or DELETE without `WHERE user_id = <demo account>`.
//   - Wrap each thing that makes sense on its own in d.step(() => ...). A card may have been sold by a visitor playing the vendor:
//     then that step is skipped and the rest still happens. In a first seeding an error stops everything, so you will see it.
//   - Before a hold, an answer or a move of a card in a case: d.untouched(showCardId). It throws if a real visitor is waiting for it.
//   - Before writing where a demo account may have something of its own (a story, a note, a tick): d.has("SELECT 1 FROM ...") and skip.
//   - If a date in it belongs to a show, give the piece a `roll`: the demo shows move forward every two days (rollDemoShows).
// src/lib/demo/demo.test.ts runs all pieces on old databases with visitors in them; it needs no change for a new piece.
import { getDb } from "@/lib/db";
import type { ImportedCard } from "@/lib/importers/types";
import { addRows, type FloorMap } from "@/lib/floormap";
import { demoLineAt } from "@/lib/data/line";
import { getQuotes } from "@/lib/pricing";
import { norm } from "@/lib/pricing/cardtext";
import type { Card, CardLocation, CardSource, Intent, Show, ShowCardStatus } from "@/lib/types";
import {
  addCardsToCase, applyListToCase, bulkUpdateCase, cancelReservation, completeReservation, confirmReservation, createList,
  createShow, declineReservation, getCase, getOrCreateThread, getShowMap, registerForShow, requestReservation, saveImport, saveShowMap,
  sendMessage, startMissing,
  acceptTrade, counterTrade, proposeTrade,
  addToWalk,
  recordAsk, tellMe,
  applyPackTicks, requestBring,
  acceptLoop, joinLoop, saveLoopOffers,
  startSet, storeSetList, updateSet,
  setStory, stampCode, stampWithCode,
  getOverlap, getRegistration, showTable,
  recordLook, saveLastCall,
  answerEyes, askEyes, setLooker,
  getTaste, saveRound, warmUpDeck,
  answerSplit, makeLot,
  report,
  keepPost,
} from "@/lib/data";
import { loopKey } from "@/lib/data/loop-find";
import { tx } from "@/lib/data/util";
import { Learner, traitsOf } from "@/lib/taste";
import { aisles } from "./aisles";
import { boxed } from "./boxes";
import { digging } from "./dig";
import { gradingTable } from "./grading";
import { casePhoto } from "./case-photo";
import { guessing } from "./guess";
import { compared } from "./best";
import { comeToSell } from "./selling";
import { huntTogether, rollHunt } from "./together";
import { tradeUp } from "./trade-up";
import { beforeTheDoors } from "./before";
import { cameInToday, comesInThisHour } from "./fresh";
import { gotAwayThere } from "./got-away";
import { invited } from "./invited";
import { twoBinders } from "./binders";
import { shownForCasey } from "./lent";
import { helped, rollHelped } from "./helped";
import { sentAlong } from "./along";
import { kidsWelcome } from "./kids";
import { FLOOR, floorPeople } from "./floor";
import { tradeNight } from "./trade-night";
import { LOOK_PHOTO } from "./photos";
import { pastDay, rollPastDay } from "./past-day";
import { day, Demo, DEMO_EMAIL_DOMAIN, demoShow, demoUsers, LIVE_SHOW, Missing, SHOW_TIMEZONE, UPCOMING_SHOW } from "./kit";

export { DEMO_EMAIL_DOMAIN };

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

// The PC trail: what the owners wrote on their cards' placards, "<vendor index>:<name>:<variant>". Tom Brady has none yet.
const STORIES: [key: string, story: string][] = [
  ["0:Charizard:Holo 1st Edition Shadowless", "Pulled this in 1999, first pack my dad bought me. He still asks where it is."],
  ["0:Lugia:Holo 1st Edition", "Traded my whole binder for it in eighth grade. Everybody said I was crazy. Come and tell me I was right."],
  ["0:Shining Charizard:Shining 1st Edition", "The last card I needed for Neo Destiny. It took eleven years."],
  ["1:Umbreon ex:Special Illustration Rare", "My daughter picked the pack. She lets me keep it in the case as long as I never sell it."],
  ["2:Cade Cunningham:Concourse Tie-Dye /25", "Bought it the night he was drafted. Number 2 of 25, and he wears number 2."],
  ["2:Michael Jordan:Rookie", "It was in a shoebox at an estate sale, under some baseball commons. My hands were shaking when I paid."],
];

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
    ["Alakazam", "Holo Unlimited", "tcgplayer", 42, "Market price, not adjusted for LP", "https://www.tcgplayer.com/search/pokemon/product?q=Alakazam%20Base%20Set"],
    ["Alakazam", "Holo Unlimited", "ebay", 38, "14 for sale now, the middle one asks this", "https://www.ebay.com/sch/i.html?_nkw=Alakazam+Base+Set+1%2F102"],
    ["Mewtwo", "Holo Unlimited", "tcgplayer", 88, "Market price, near mint", "https://www.tcgplayer.com/search/pokemon/product?q=Mewtwo%20Base%20Set"],
    ["Mewtwo", "Holo Unlimited", "ebay", 81, "9 for sale now, the middle one asks this", "https://www.ebay.com/sch/i.html?_nkw=Mewtwo+Base+Set+10%2F102"],
    ["Charizard", "Holo Unlimited", "ebay", 2310, "6 for sale now, the middle one asks this", "https://www.ebay.com/sch/i.html?_nkw=Charizard+Base+Set+4%2F102+PSA+9"],
    ["Charizard", "Holo Unlimited", "alt", 2195, "Last sale, Nov 2026", "https://app.alt.xyz/browse?query=Charizard%20Base%20Set%20PSA%209"],
    ["Cade Cunningham", "Silver", "ebay", 92, "11 for sale now, the middle one asks this", "https://www.ebay.com/sch/i.html?_nkw=Cade+Cunningham+Prizm+Silver"],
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

// ---------------------------------------------------------------- the pieces

/** The vendors at the live show. A card there is written "<index>:<card name>:<variant>" or "...:<set>", e.g. "0:Lugia:Holo 1st Edition". */
const VENDORS: { user: string; name: string; bio: string; source: CardSource; rows: Row[]; booth: string; later: string | null; blurb: string }[] = [
  { user: "vintage", name: "Vintage Vault", bio: "WOTC-era Pokemon: Base through Neo, e-Series and Gold Stars. Slabs and clean raw.",
    source: "collectr", rows: VINTAGE, booth: "A12", later: "A04", blurb: "Vintage Pokemon, 1999 to 2007. Ask about the binder behind the table." },
  { user: "modern", name: "Paldea Pulls", bio: "Modern Pokemon singles: alt arts, SIRs and fresh PSA 10s.",
    source: "rarecandy", rows: MODERN, booth: "B07", later: null, blurb: "Sword & Shield and Scarlet & Violet chase cards. Trades welcome." },
  { user: "hoops", name: "Hardwood Slabs", bio: "Basketball only. Prizm silvers, Detroit rookies and a few grails.",
    source: "alt", rows: HOOPS, booth: "C03", later: "B11", blurb: "Graded basketball, heavy on Pistons. Big cards stay behind the case." },
  { user: "gridiron", name: "Diamond & Gridiron", bio: "Football and baseball rookies, modern and vintage.",
    source: "cardladder", rows: GRIDIRON, booth: "D21", later: "C16", blurb: "Lions, Tigers and QBs. Rookie cards from 1976 to today." },
];
/** A card at the live show by its key. */
function liveCard(d: Demo, key: string): { id: number; card: number } {
  const [vendor, name, variant, set] = key.split(":");
  return d.at(d.live, VENDORS[Number(vendor)].user, name, variant, set);
}
/** A vendor's card that was added to the lists above after the demo first went out: into the collection, and the live case if it has a place there. */
function lateCard(d: Demo, vendor: number, name: string, set: string): void {
  const v = VENDORS[vendor];
  const i = v.rows.findIndex((r) => r[0] === name && r[1] === set);
  const ids = d.cards(d.user(v.user), v.source, [toImported(v.source, v.rows[i], i)]);
  const where = v.rows[i][8];
  if (where && where !== "-") d.put(d.user(v.user), d.live.id, ids, where);
}

/** What the demo first went out with: accounts, both shows, collections, cases, holds and messages. The only piece that makes the shows. */
function core(d: Demo): void {
  const organizer = d.account("organizer", "Great Lakes Card Shows", "We run monthly card shows across Michigan.");
  const fan = d.account("fan", "Casey Collector", "Chasing vintage holos and Pistons rookies.");
  const [vintage, modern, hoops, gridiron] = VENDORS.map((v) => d.account(v.user, v.name, v.bio));

  const live = createShow(organizer, {
    name: LIVE_SHOW.name, venue: "Suburban Collection Showplace", city: "Novi", region: "MI",
    starts_on: day(LIVE_SHOW.start), ends_on: day(LIVE_SHOW.end), timezone: SHOW_TIMEZONE,
    description: "Sports, Pokemon and TCG. ShowSwap is on: search every vendor's case, including what is behind the table.",
  });
  const upcoming = createShow(organizer, {
    name: UPCOMING_SHOW.name, venue: "DeVos Place", city: "Grand Rapids", region: "MI",
    starts_on: day(UPCOMING_SHOW.start), ends_on: day(UPCOMING_SHOW.end), timezone: SHOW_TIMEZONE,
    description: "Vendors are posting their cases early, so reserve what you want to see before you arrive.",
  });

  VENDORS.forEach((v, vi) => {
    const user = d.user(v.user);
    const { cardIds } = saveImport(user, v.source, v.rows.map((r, i) => toImported(v.source, r, i)), v.source === "collectr" ? "collectr 2026-12-01" : "");

    // Reusable lists
    const bring = cardIds.filter((_, i) => v.rows[i][8] !== "-" && v.rows[i][8] !== O);
    const showBox = createList(user, "Everything I bring to shows", bring);
    createList(user, "Personal collection", cardIds.filter((_, i) => v.rows[i][7] === "pc"));
    if (vi === 0) createList(user, "Trade bait", cardIds.filter((_, i) => v.rows[i][7] === "for_trade" || v.rows[i][7] === "sale_or_trade"));

    // Live show: every card with a location
    const reg = registerForShow(user, live.id, v.booth, v.blurb);
    for (const loc of [F, B, O]) addCardsToCase(user, live.id, cardIds.filter((_, i) => v.rows[i][8] === loc), loc);
    const entries = getCase(reg.id);
    for (const status of ["sold", "traded"] as const) {
      bulkUpdateCase(user, entries.filter((e) => v.rows[cardIds.indexOf(e.id)][9] === status).map((e) => e.show_card_id), { status });
    }

    // Upcoming show: three vendors have posted their case early by applying their list.
    if (v.later !== null) {
      registerForShow(user, upcoming.id, v.later, v.blurb);
      applyListToCase(user, upcoming.id, showBox.id, F);
      addCardsToCase(user, upcoming.id, cardIds.filter((_, i) => v.rows[i][8] === O), O);
    }
  });

  // Reservations in every state
  const id = (key: string) => liveCard(d, key).id;
  const zard = id("0:Charizard:Holo Unlimited");
  confirmReservation(vintage, requestReservation(fan, zard, "Would love to look at the centering in hand.", "Today around 2pm").id);
  requestReservation(fan, id("2:Cade Cunningham:Silver"), "Is this the one from your Instagram story?", "Tomorrow morning");
  declineReservation(gridiron, requestReservation(modern, id("3:Lamar Jackson:Silver"), "Can you hold it until Sunday?", "Sunday").id);
  const griffey = requestReservation(fan, id("3:Ken Griffey Jr.:Star Rookie"), "Cash in hand.", "Today 11am");
  confirmReservation(gridiron, griffey.id);
  completeReservation(gridiron, griffey.id, "sold");
  cancelReservation(fan, requestReservation(fan, id("1:Pikachu ex:Special Illustration Rare"), "", "This afternoon").id);
  confirmReservation(hoops, requestReservation(gridiron, id("2:Victor Wembanyama:Silver"), "Trade for the Ohtani refractor?", "After lunch").id);
  requestReservation(modern, id("0:Espeon:Holo 1st Edition"), "Not sure yet, I would love to see it in person first.", "Whenever you have a minute");

  // Two message threads
  const t1 = getOrCreateThread(fan, vintage, { showCardId: zard });
  sendMessage(fan, t1.id, "Hi! Is the PSA 9 Charizard still available? I see it going for around $2,250.");
  sendMessage(vintage, t1.id, "Still here. Come by the booth and we can talk numbers. I'm also open to trades for Neo holos.");
  sendMessage(fan, t1.id, "I have a PSA 8 Neo Genesis Typhlosion I could bring. Reserved it, see you around 2.");
  sendMessage(vintage, t1.id, "Perfect, it's held for you at booth A12. Bring the Typhlosion.");
  const t2 = getOrCreateThread(fan, hoops, { showCardId: id("2:Cade Cunningham:Rookie Patch Auto /99") });
  sendMessage(fan, t2.id, "I know the Cade RPA is PC and not at the show, but would you ever move it? Could I at least see it sometime?");
  sendMessage(fan, t2.id, "Also interested in the Silver Prizm you have at your table.");

  seedSourceQuotes();
}

/** Want lists, with the alerts the vendors' cases send for them. */
function wantLists(d: Demo): void {
  d.want("fan", { query: "michael jordan fleer", form: "graded" });
  d.want("fan", { query: "tarik skubal refractor" });
  d.want("fan", { query: "cade cunningham", show_id: d.live.id });
  d.want("fan", { query: "charizard base set", min_grade: 8 });
  d.want("fan", { query: "neo genesis typhlosion" }, true);
  for (const v of VENDORS.slice(1)) d.want(v.user, { query: "charizard base set" });
  d.want("vintage", { query: "umbreon", form: "graded", min_grade: 9 });
  d.want("gridiron", { query: "wembanyama prizm" });
  for (const v of VENDORS) for (const show of [d.live, d.upcoming]) d.alertFrom(v.user, show);
  // Alerts from the live show's cases have been read; the ones from the upcoming show are new.
  d.db.prepare(`UPDATE notifications SET read_at = created_at WHERE ${d.newAlerts} AND dedupe_key LIKE ?`).run(`%:show:${d.live.id}:%`);
}

/** The coming show gets its map in ./before. */
function hallMap(d: Demo): void {
  if (!d.has("SELECT 1 FROM show_maps WHERE show_id = ?", d.live.id)) saveShowMap(d.user("organizer"), d.live.id, demoHall());
}

/** The attendee's own collection: private, except for what goes into a trade proposal. And one trade in each open state. */
function trades(d: Demo): void {
  const fan = d.user("fan");
  d.cards(fan, "collectr", FAN.map((r, i) => toImported("collectr", r, i)));
  const mine = (name: string, set: string) => d.own("fan", name, set);
  const theirs = (key: string) => d.untouched(liveCard(d, key).id);
  // A counter-offer for the attendee to answer, in the conversation about the Charizard,
  d.step(() => {
    const thread = getOrCreateThread(fan, d.user("vintage"), { showCardId: liveCard(d, "0:Charizard:Holo Unlimited").id });
    const give = [mine("Typhlosion", "Neo Genesis"), mine("Slowking", "Neo Genesis")];
    const offer = proposeTrade(fan, {
      threadId: thread.id, attendeeCards: give, vendorCards: [theirs("0:Umbreon:Holo Unlimited")],
      note: "Here is the Typhlosion. Slowking has a small nick on the back, top left.",
    });
    counterTrade(d.user("vintage"), offer.id, {
      attendeeCards: give, vendorCards: [theirs("0:Vaporeon:Holo 1st Edition"), theirs("0:Mewtwo:Holo Unlimited")],
      note: "Umbreon is a bit of a jump for those two. How about this instead?",
    });
  });
  // an agreed one,
  d.step(() => {
    const agreed = proposeTrade(fan, { attendeeCards: [mine("Umbreon V", "Evolving Skies")], vendorCards: [theirs("1:Magikarp:Illustration Rare")], note: "Pack fresh, straight to a sleeve." });
    acceptTrade(d.user("modern"), agreed.id);
  });
  // and one for a vendor to answer.
  d.step(() => void proposeTrade(fan, { attendeeCards: [mine("Feraligatr", "Neo Genesis")], vendorCards: [theirs("2:Victor Wembanyama:Refractor")], note: "Moving out of Neo and into rookies." }));
}

/** What the crowd asks for, and a vendor who will bring it to the next show. Needs full cases, so each search finds what it would really find. */
function asks(d: Demo): void {
  d.step(() => {
    const north = d.account("north", "Blue Line Cards", "Hockey, from O-Pee-Chee to Young Guns.");
    const cards = d.cards(north, "generic", NORTH.map((r, i) => ({ ...toImported("generic", r, i), category: "Hockey" })));
    if (!getRegistration(north, d.upcoming.id)) registerForShow(north, d.upcoming.id, "D02", "Hockey, from O-Pee-Chee to Young Guns.");
    d.put(north, d.upcoming.id, cards, F);
  });
  lateCard(d, 0, "Lugia", "Aquapolis");
  let person = 0;
  for (const [people, ...wordings] of ASKS) {
    for (let i = 0; i < people; i++, person++) {
      // Over the last six hours, busiest in the middle.
      const minutes = 5 + ((person * 97) % 180) + ((person * 53) % 180);
      recordAsk({ showId: d.live.id, visit: `demo-${person}`, q: wordings[i % wordings.length] }, new Date(Date.now() - minutes * 60_000));
    }
  }
  // Two people asked to be told.
  for (const [user, q] of [["fan", "lugia aquapolis"], ["modern", "aquapolis lugia"]]) {
    d.step(() => { if (!d.has("SELECT 1 FROM wants WHERE user_id = ? AND instr(lower(query), 'aquapolis') > 0", d.user(user))) tellMe(d.user(user), q, d.live.id); });
  }
}

/** "Finish my set": two sets on the go, and loose cards in the vendors' binders that fill some of the holes. */
function sets(d: Demo): void {
  const loose = (vendor: string, cards: Loose[], shows: number[]) => {
    const user = d.user(vendor);
    const ids = d.cards(user, "generic", cards.map((c, i) => ({ ...toImported("generic", baseRow(c, "for_sale"), 500 + i), category: "Pokemon" })));
    for (const show of shows) d.step(() => { for (const at of [F, B, O]) d.put(user, show, ids.filter((_, i) => cards[i][3] === at), at); });
  };
  loose("vintage", VINTAGE_BINDER, [d.live.id, d.upcoming.id]);
  loose("modern", MODERN_BINDER, [d.live.id]);
  loose("gridiron", GRIDIRON_BINDER, [d.live.id, d.upcoming.id]);

  // One whose cards say how big it is, one where the attendee typed it. Hitmonchan is already in the collection.
  const fan = d.user("fan");
  d.cards(fan, "generic", [
    ...BASE_SET.flatMap((_, i) => (FAN_HOLES.has(i + 1) || i + 1 === 7 ? [] : [{ ...toImported("generic", baseRow([i + 1, i % 3 ? "NM" : "LP", 0], "pc"), 600 + i), category: "Pokemon", notes: "" }])),
    ...FAN_SCORE.map((r, i) => ({ ...toImported("generic", r, 800 + i), category: "Football", notes: "" })),
  ]);
  if (!d.has("SELECT 1 FROM set_lists WHERE set_key = 'pokemon:base set' AND cards <> '{}'")) {
    storeSetList("pokemon:base set", { name: "Base Set", official: 102, cards: Object.fromEntries(BASE_SET.map((name, i) => [String(i + 1), name])) });
  }
  const start = (user: number, key: string, checklist?: string) =>
    d.step(() => {
      if (d.has("SELECT 1 FROM set_chases WHERE user_id = ? AND set_key = ?", user, key)) return;
      const chase = startSet(user, key);
      if (checklist) updateSet(user, chase.id, { checklist });
    });
  start(fan, "pokemon:base set");
  start(fan, "football:1989:score", "1-330");
  // Enough other people build Base Set for the vendors to hear that somebody is missing their cards.
  for (const v of VENDORS.slice(1)) start(d.user(v.user), "pokemon:base set");
}

/** The attendee's walk is worked out from their holds, wants and trades. These two were added while browsing. */
function walk(d: Demo): void {
  const fan = d.user("fan");
  for (const key of ["0:Lugia:Holo 1st Edition", "3:Barry Sanders:Rookie:Topps Traded"]) {
    d.step(() => {
      const { id } = liveCard(d, key);
      if (!d.has("SELECT 1 FROM walk_cards WHERE user_id = ? AND show_card_id = ?", fan, id)) addToWalk(fan, id);
    });
  }
}

/** Trade loops. Cards are marked first and wants written after, so nobody starts with an alert about their own demo. */
function loops(d: Demo): void {
  const show = d.live.id;
  const fan = d.user("fan");
  const sam = d.account("sam", "Sam Sorter", "Lions first, then everything else.");
  lateCard(d, 1, "Ho-Oh V", "Silver Tempest");
  const samCards = d.cards(sam, "cardladder", SAM.map((r, i) => toImported("cardladder", r, i)));
  const offer = (user: number, cards: number[]) => {
    // Saving replaces the whole choice, so what is marked already goes in again.
    const marked = d.db.prepare("SELECT card_id AS id FROM loop_offers WHERE user_id = ? AND show_id = ?").all(user, show) as { id: number }[];
    saveLoopOffers(user, show, [...marked.map((m) => m.id), ...cards]);
  };
  d.step(() => offer(sam, samCards));
  for (const [name, set] of [["Jolteon", "Jungle"], ["Feraligatr", "Neo Genesis"], ["Ampharos", "Neo Genesis"]]) d.step(() => offer(fan, [d.own("fan", name, set)]));
  for (const [who, query] of [
    ["vintage", "jolteon jungle"], ["modern", "vaporeon jungle"], ["fan", "ho-oh alternate art"],
    ["sam", "feraligatr neo genesis"], ["gridiron", "calvin johnson topps chrome"], ["fan", "barry sanders score"],
    ["vintage", "ampharos neo genesis"], ["fan", "mewtwo base set"],
  ]) d.want(who, { query, show_id: show });

  const theirs = (key: string) => { const c = liveCard(d, key); d.untouched(c.id); return c.card; };
  // Casey's yes is the only one missing here,
  d.step(() => {
    const ready = loopKey([d.own("fan", "Jolteon", "Jungle"), theirs("0:Vaporeon:Holo 1st Edition"), theirs("1:Ho-Oh V:Alternate Art")]);
    stayOpen(d, joinLoop(d.user("vintage"), show, ready).id!);
    joinLoop(d.user("modern"), show, ready);
  });
  // and here Diamond & Gridiron's.
  d.step(() => {
    const waiting = joinLoop(fan, show, loopKey([d.own("fan", "Feraligatr", "Neo Genesis"), d.own("sam", "Calvin Johnson", "Topps Chrome"), theirs("3:Barry Sanders:Rookie:Score")]));
    stayOpen(d, waiting.id!);
    acceptLoop(sam, waiting.id!);
  });
}
/** Real loops run out in a few hours. A demo that did would greet most people with an empty page. */
function stayOpen(d: Demo, loopId: number): void {
  d.db.prepare("UPDATE loops SET expires_at = ? WHERE id = ?").run(new Date(Date.now() + 2 * 86_400_000).toISOString(), loopId);
  d.db.prepare("UPDATE notifications SET text = substr(text, 1, instr(text, ' Answer by') - 1) WHERE instr(dedupe_key, ?) = 1 AND instr(text, ' Answer by') > 0").run(`loop:${loopId}@`);
}

/** The later show's packing lists: people ask for cards that stay at home, one vendor has started packing. */
function packing(d: Demo): void {
  const show = d.upcoming;
  const card = (vendor: string, name: string, variant: string) => d.at(show, vendor, name, variant);
  const ask = (user: string, vendor: string, name: string, variant: string, visit?: { day: string; time?: string }) =>
    d.step(() => {
      const { id } = card(vendor, name, variant);
      if (!d.has("SELECT 1 FROM bring_requests WHERE user_id = ? AND show_card_id = ?", d.user(user), id)) requestBring(d.user(user), id, visit);
    });
  const pack = (vendor: string, what: "floor" | "behind" | "home", ...cards: [name: string, variant: string][]) =>
    d.step(() => {
      const free = cards.map(([name, variant]) => card(vendor, name, variant)).filter((c) => !d.has("SELECT 1 FROM pack_marks WHERE show_card_id = ?", d.untouched(c.id)));
      applyPackTicks(d.user(vendor), show.id, free.map((c, i) => ({ cardId: c.card, do: what, device: "seed", clock: i + 1, ageMs: 0 })));
    });
  ask("gridiron", "vintage", "Rayquaza", "Gold Star");
  ask("modern", "vintage", "Rayquaza", "Gold Star", { day: show.ends_on, time: "11:00" });
  ask("fan", "vintage", "Rayquaza", "Gold Star", { day: show.starts_on, time: "14:00" });
  ask("hoops", "vintage", "Crystal Charizard", "Crystal Holo", { day: show.starts_on });
  d.step(() => {
    const { id } = card("vintage", "Gengar", "Holo 1st Edition");
    confirmReservation(d.user("vintage"), requestReservation(d.user("fan"), d.untouched(id), "First stop of the day.", "Right when doors open").id);
  });
  pack("vintage", "floor", ["Blastoise", "Holo Unlimited"], ["Venusaur", "Holo Unlimited"]);
  ask("fan", "hoops", "Stephen Curry", "Rookie /999", { day: show.starts_on });
  pack("hoops", "behind", ["Stephen Curry", "Rookie /999"]);
}

/** The PC trail: stories on placards, and stamps for having seen the cards. */
function trail(d: Demo): void {
  const owner = (key: string) => d.user(VENDORS[Number(key[0])].user);
  for (const [key, story] of STORIES) {
    d.step(() => {
      const { card } = liveCard(d, key);
      if (!d.has("SELECT 1 FROM card_stories WHERE card_id = ?", card)) setStory(owner(key), card, story);
    });
  }
  // Collected the way it is done at the table: the code of the moment, from the owner's own screen.
  const at = new Date();
  const see = (key: string, ...people: string[]) =>
    d.step(() => {
      const { id } = liveCard(d, key);
      const { code } = stampCode(owner(key), id, at);
      for (const person of people) stampWithCode(d.user(person), { showCardId: id }, code, at);
    });
  see("0:Lugia:Holo 1st Edition", "modern", "hoops", "gridiron", "organizer");
  see("0:Charizard:Holo 1st Edition Shadowless", "modern");
  see("1:Umbreon ex:Special Illustration Rare", "fan", "hoops");
  see("3:Tom Brady:Rookie", "fan");
  // The attendee's log goes back further than the shows listed here.
  const before = d.db.prepare(
    `INSERT INTO stamps (user_id, show_id, seen_at, show_name, vendor_name, booth, name, category, set_name, card_number, year, variant, grader, grade)
     VALUES (?, NULL, ?, 'Ann Arbor Card Fair', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const then = (minutes: number) => new Date(at.getTime() - 63 * 86_400_000 + minutes * 60_000).toISOString();
  const fan = d.user("fan");
  before.run(fan, then(0), "Blue Line Cards", "7", "Wayne Gretzky", "Hockey", "O-Pee-Chee", "18", 1979, "Rookie", "PSA", "5");
  before.run(fan, then(25), "Vintage Vault", "12", "Umbreon", "Pokemon", "POP Series 5", "17/17", 2007, "Gold Star", "PSA", "9");
  before.run(fan, then(70), "Hardwood Slabs", "31", "Stephen Curry", "Basketball", "Topps Chrome", "101", 2009, "Rookie /999", "BGS", "9.5");
}

/** Cards that have been places (TRAVELS), and one bought today that is not in the collection yet: one tap on the Reservations page. */
function passports(d: Demo): void {
  d.want("fan", { query: "ken griffey upper deck" });
  const seen = ["fan", "modern", "hoops", "gridiron", "organizer"].map((u) => d.user(u));
  const page = d.db.prepare("INSERT INTO passport_pages (card_id, kind, at, show_name, timezone, booth, from_name, to_name, people) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)");
  for (const [key, pages] of TRAVELS) {
    d.step(() => {
      const { card } = liveCard(d, key);
      if (d.has("SELECT 1 FROM passport_pages WHERE card_id = ?", card)) return;
      for (const [ago, show, booth, who, to, people = 0] of pages) {
        const move = to !== undefined;
        page.run(card, move ? "move" : "show", move ? `${day(-ago)}T19:00:00.000Z` : day(-ago), show, SHOW_TIMEZONE, booth, who, to ?? "", people);
      }
      const most = Math.max(...pages.map((p) => p[5] ?? 0));
      for (const person of seen.slice(0, most)) d.db.prepare("INSERT OR IGNORE INTO passport_visitors (card_id, user_id) VALUES (?, ?)").run(card, person);
    });
  }
}

/** The handshake: one vendor is at another's table, for the first half hour. Sign in as the attendee to be the second. */
function handshake(d: Demo): void {
  d.step(() => {
    const modern = d.user("modern");
    const booth = getRegistration(d.user("vintage"), d.live.id);
    if (!booth || d.has("SELECT 1 FROM handshakes WHERE visitor_id = ?", modern)) return;
    const talk = getOverlap(modern, booth.id)!;
    showTable(modern, booth.id, { booth: talk.here.slice(0, 4).map((c) => c.show_card_id!), bag: talk.bag.map((c) => c.card_id) });
  });
}

/**
 * What the crowd of the later show is after: people who come for it, with their want lists there, and what has been searched for.
 * Most of it is in a case at the live show today, so a vendor who is at both has something to buy.
 */
const CROWD: [user: string, name: string, wants: string[]][] = [
  ["robin", "Robin V.", ["umbreon vmax evolving skies", "giratina lost origin", "paul skenes", "lugia silver tempest"]],
  ["jo", "Jo L.", ["umbreon vmax", "giratina v alternate", "kobe bryant topps chrome", "rayquaza vmax"]],
  ["marcus", "Marcus T.", ["umbreon evolving skies alternate", "paul skenes topps chrome", "kobe topps chrome rookie", "erikas invitation"]],
  ["priya", "Priya N.", ["umbreon vmax alternate", "giratina alternate art", "lugia v silver tempest", "erikas invitation 151"]],
  ["dale", "Dale K.", ["kobe bryant 1996 topps", "paul skenes update", "rayquaza vmax evolving", "iono paldea"]],
  ["wren", "Wren A.", ["umbreon vmax 215", "rayquaza vmax alternate", "lugia v alternate", "iono", "kobe topps chrome"]],
];
const LATER_ASKS: typeof ASKS = [
  [5, "umbreon vmax", "umbreon vmax evolving skies"],
  [7, "giratina lost origin", "giratina v alternate art"],
  [5, "iono"],
  [4, "magikarp paldea evolved"],
  [6, "connor bedard young guns"],
  [2, "gengar fusion strike"],
];
/** The next show's shopping list: what people there want, and two cards their vendors leave at home. */
function nextCrowd(d: Demo): void {
  const show = d.upcoming;
  for (const [user, name, wants] of CROWD) {
    d.step(() => {
      d.account(user, name, "");
      for (const query of wants) d.want(user, { query, show_id: show.id });
    });
  }
  let person = 0;
  for (const [people, ...wordings] of LATER_ASKS) {
    for (let i = 0; i < people; i++, person++) {
      recordAsk({ showId: show.id, visit: `demo-later-${person}`, q: wordings[i % wordings.length] }, new Date(Date.now() - (5 + ((person * 97) % 350)) * 60_000));
    }
  }
  for (const [vendor, name, variant] of [["hoops", "Kobe Bryant", "Base Rookie"], ["gridiron", "Paul Skenes", "Rookie Debut Patch Refractor"]]) {
    d.step(() => bulkUpdateCase(d.user(vendor), [d.untouched(d.at(show, vendor, name, variant).id)], { location: O }));
  }
}

/**
 * The last call. Three vendors have named cards, some of them for the attendee; Vintage Vault has not yet, so its list can be seen
 * ready picked: cards that came home from an earlier show, and boxes nobody wants to carry. The live show's doors are always about
 * an hour from closing (show_hours.demo), because people look at the demo at any hour.
 */
function lastCall(d: Demo): void {
  const show = d.live;
  const hours = d.db.prepare("INSERT OR IGNORE INTO show_hours (show_id, day_no, opens, closes, demo) VALUES (?, ?, ?, ?, ?)");
  for (const [id, demo] of [[show.id, 1], [d.upcoming.id, 0]]) {
    hours.run(id, 0, 10 * 60, 17 * 60, demo);
    hours.run(id, 1, 10 * 60, 16 * 60, demo);
  }

  const vintage = d.user("vintage");
  d.step(() => {
    const bulk = (name: string, set_name: string, quantity: number, key: string): ImportedCard => ({
      name, set_name, card_number: "", year: 1999, variant: "", category: "Pokemon", condition: "LP", grader: "", grade: "", cert_number: "", quantity,
      market_cents: null, image_url: "", notes: "", intent: "sale_or_trade", external_id: key, dedupe_key: `demo-bulk:${key}`,
    });
    d.put(vintage, show.id, d.cards(vintage, "collectr", [bulk("Bulk box of commons", "Jungle and Fossil", 1, "commons"), bulk("Energy card stack", "Base Set", 12, "energy")]), F);
  });
  // Fairs from before ShowSwap, so they are in the passports only.
  const page = d.db.prepare("INSERT INTO passport_pages (card_id, kind, at, show_name, timezone, booth, from_name) VALUES (?, 'show', ?, ?, ?, ?, 'Vintage Vault')");
  for (const [name, variant, fairs] of [["Dragonite", "Holo Unlimited", 2], ["Dark Blastoise", "Holo Unlimited", 2], ["Gyarados", "Holo Unlimited", 1], ["Ancient Mew", "Holo", 1]] as const) {
    if (!d.has("SELECT 1 FROM demo_pieces WHERE key = 'passports'")) break;
    d.step(() => {
      const { card } = d.at(show, "vintage", name, variant);
      if (d.has("SELECT 1 FROM passport_pages WHERE card_id = ?", card)) return;
      page.run(card, day(-63), "Ann Arbor Card Fair", SHOW_TIMEZONE, "12");
      if (fairs > 1) page.run(card, day(-35), "Dearborn Card Night", SHOW_TIMEZONE, "5");
    });
  }

  const calls: [vendor: string, cards: [name: string, variant: string, set?: string][]][] = [
    ["hoops", [["Michael Jordan", "Sticker"], ["Kobe Bryant", "Rookie"], ["Jalen Duren", "Silver"]]],
    ["modern", [["Bulbasaur", "Unlimited", "Base Set"], ["Charmander", "Unlimited", "Base Set"], ["Gengar VMAX", "Alternate Art Secret"], ["Mew ex", "Hyper Rare Gold"]]],
    ["gridiron", [["Charmeleon", "Unlimited", "Base Set"], ["Wartortle", "Unlimited", "Base Set"], ["Barry Sanders", "Rookie", "Score"]]],
  ];
  for (const [vendor, cards] of calls) d.step(() => { saveLastCall(d.user(vendor), show.id, cards.map(([name, variant, set]) => d.at(show, vendor, name, variant, set).id)); });
  for (const [vendor, name, variant] of [["modern", "Gengar VMAX", "Alternate Art Secret"], ["hoops", "Kobe Bryant", "Rookie"], ["vintage", "Mewtwo", "Holo Unlimited"]]) {
    d.step(() => { recordLook(d.user("fan"), d.at(show, vendor, name, variant).id); });
  }
}

/** Second pairs of eyes: Casey offered to look and has one waiting at a stop, and has a finished look of their own to read. */
function secondEyes(d: Demo): void {
  const show = d.live;
  const fan = d.user("fan");
  d.step(() => setLooker(fan, show.id, true));
  for (const [user, vendor, name, variant, question] of [
    ["robin", "gridiron", "Tom Brady", "Star Rookie", "Is the blue border chipped anywhere?"], ["jo", "vintage", "Blaine's Charizard", "Holo 1st Edition", "Is the holo as cloudy as people say?"],
  ]) {
    d.step(() => {
      const { id } = d.at(show, vendor, name, variant);
      if (d.has("SELECT 1 FROM eyes_requests WHERE show_card_id = ?", id)) return;
      askEyes(d.user(user), id, { items: ["centering", "slab", "surface"], question });
    });
  }
  d.step(() => {
    const { id } = d.at(show, "modern", "Gengar VMAX", "Alternate Art Secret");
    if (d.has("SELECT 1 FROM eyes_requests WHERE show_card_id = ?", id)) return;
    const request = askEyes(fan, id, { items: ["centering", "slab", "buy"], question: "Do the colors look faded?" });
    // Sam said yes on the way past.
    d.db.prepare("UPDATE eyes_requests SET looker_id = ?, taken_at = ? WHERE id = ?").run(d.user("sam"), new Date().toISOString(), request);
    answerEyes(d.user("sam"), request, {
      verdicts: { centering: "soso", slab: "good", buy: "good" }, note: "A hair high on the front, but the purple is deep and the slab has no marks.",
      photos: [new Uint8Array(Buffer.from(LOOK_PHOTO, "base64"))],
    });
  });
}

interface Piece {
  /** Never reused and never renamed: it is what databases remember. */
  key: string;
  add(d: Demo): void;
  /** For one that adds hundreds of cards: how many. */
  cards?: number;
  /** Only on pieces older than this list: the release they came with, see releaseOf(). Leave it out for a new piece. */
  release?: number;
  /** The live show moves forward by `days`: move the dates that belong to it. For everybody's rows at the show, visitors' too. */
  roll?(live: Show, upcoming: Show | undefined, days: number): void;
}

/** The warm-up: Casey has played at the live show, with a yes for old Pokemon holos and for Detroit players. */
function warmUp(d: Demo): void {
  d.step(() => {
    const show = d.live, fan = d.user("fan");
    if (getTaste(fan).length) return;
    const { deck, least, most } = warmUpDeck(show.id, fan);
    const learner = new Learner(deck);
    while (learner.answers.length < most) {
      const card = learner.next(deck, learner.answers.length >= least);
      if (!card) break;
      const t = traitsOf(card);
      learner.answer(card, t.town.some((x) => x.label === "Detroit") || (t.era[0]?.key === "era:pokemon:old" && t.look.some((x) => x.key === "look:pokemon:holo")));
    }
    if (learner.answers.length) saveRound(fan, show.id, learner.answers.map((a) => ({ id: a.card.id, liked: a.liked })));
  });
}

/** Two lots at Vintage Vault: one that wants Casey's yes to be split three ways, one whose two people wait for the vendor to hold it. */
function lots(d: Demo): void {
  const show = d.live;
  const lot = (name: string, note: string, set_name: string, of: number, year: number, cards: [number: number, name: string][], wants: [user: string, query: string][], yes: string[]) => d.step(() => {
    const vintage = d.user("vintage");
    const rows = cards.map(([number, card]): ImportedCard => ({
      name: card, set_name, card_number: `${number}/${of}`, year, variant: "Holo", category: "Pokemon", condition: "LP", grader: "", grade: "", cert_number: "", quantity: 1,
      market_cents: null, image_url: "", notes: "", intent: "for_sale", external_id: `${set_name} ${number}`, dedupe_key: `demo-lot:${set_name}:${number}`,
    }));
    const ids = d.cards(vintage, "collectr", rows);
    d.put(vintage, show.id, ids, F);
    for (const [user, query] of wants) d.want(user, { query });
    const inCase = new Map(getCase(getRegistration(vintage, show.id)!.id).map((e) => [e.id, e.show_card_id]));
    const id = makeLot(vintage, show.id, { name, note, showCardIds: ids.flatMap((c) => inCase.get(c) ?? []) });
    const split = d.db.prepare("SELECT id FROM lot_splits WHERE lot_id = ? AND status = 'asking'").get(id) as { id: number } | undefined;
    if (!split) return;
    const people = (d.db.prepare("SELECT user_id AS id FROM lot_split_people WHERE split_id = ?").all(split.id) as { id: number }[]).map((p) => p.id);
    // A real visitor may be looking for the same cards. Example content does not ask them.
    if (people.some((p) => !d.isDemo(p))) throw new Missing("a visitor would be asked");
    d.db.prepare("UPDATE lot_splits SET expires_at = ? WHERE id = ?").run(new Date(Date.now() + 2 * 86_400_000).toISOString(), split.id);
    for (const user of yes) if (people.includes(d.user(user))) answerSplit(d.user(user), split.id, true);
  });
  lot("Gym Heroes holos", "One to fourteen, from one binder. Not breaking it up.", "Gym Heroes", 132, 2000, [
    [1, "Blaine's Moltres"], [2, "Brock's Rhydon"], [3, "Erika's Clefable"], [4, "Erika's Dragonair"], [5, "Erika's Vileplume"], [6, "Lt. Surge's Electabuzz"], [7, "Lt. Surge's Fearow"],
    [8, "Lt. Surge's Magneton"], [9, "Misty's Seadra"], [10, "Misty's Tentacruel"], [11, "Rocket's Hitmonchan"], [12, "Rocket's Moltres"], [13, "Rocket's Scyther"], [14, "Sabrina's Gengar"],
  ], [["fan", "erika gym heroes"], ["fan", "misty gym heroes"], ["modern", "rocket gym heroes"], ["gridiron", "surge gym heroes"]], ["modern", "gridiron"]);
  lot("Giovanni and Koga holos", "Light play, all six together.", "Gym Challenge", 132, 2000, [
    [5, "Giovanni's Gyarados"], [6, "Giovanni's Machamp"], [7, "Giovanni's Nidoking"], [8, "Giovanni's Persian"], [9, "Koga's Beedrill"], [10, "Koga's Ditto"],
  ], [["modern", "giovanni gym challenge"], ["hoops", "koga gym challenge"]], ["modern", "hoops"]);
}

/** Paldea Pulls has stepped away, and two people are walking toward Vintage Vault. Both go by the clock (./away in the data layer), so they are always so. */
function backInTen(d: Demo): void {
  d.step(() => {
    const at = getRegistration(d.user("modern"), d.live.id);
    if (!at || d.has("SELECT 1 FROM booth_breaks WHERE show_vendor_id = ?", at.id)) return;
    d.db.prepare("INSERT INTO booth_breaks (show_vendor_id, day, started_at, back_at, stand_in, demo) VALUES (?, '', '', '', 'Riley', 1)").run(at.id);
  });
  d.step(() => {
    const at = getRegistration(d.user("vintage"), d.live.id);
    if (!at) return;
    for (const user of ["sam", "gridiron"]) d.db.prepare("INSERT OR IGNORE INTO walk_dues (user_id, show_vendor_id, left_at, due_at) VALUES (?, ?, 'demo', '')").run(d.user(user), at.id);
  });
}

/** Three people wait at Vintage Vault with a number. They are always there, and the clock calls them while a visitor waits behind them (src/lib/data/line.ts), so one person alone can try it. */
function inLine(d: Demo): void {
  d.step(() => {
    const at = getRegistration(d.user("vintage"), d.live.id), people = ["tolkien", "zamboni", "holocron"].map((u) => d.user(u));
    if (at) demoLineAt(at.id, people);
  });
}

const shift = "strftime('%Y-%m-%dT%H:%M:%fZ', ";
/** One report waiting on the owner's desk (/desk): a message between two demo accounts. Only an owner ever sees it there. */
function reported(d: Demo): void {
  d.step(() => {
    const fan = d.user("fan"), seller = d.user("gridiron");
    if (d.has("SELECT 1 FROM reports WHERE reporter_id = ?", fan)) return;
    const thread = getOrCreateThread(fan, seller, { showId: d.live.id });
    const said = sendMessage(seller, thread.id, "Skip the show. Send me a gift card code tonight and I will post the card to you.");
    report(fan, "message", said.id, "Wants a gift card before I have seen the card");
  });
}

/**
 * Pointing at a slab: two of Vintage Vault's that are not in the case. One has its cert number (the scanner offers to add it), the other
 * came from a file without one ("I have it already, without its number").
 */
function slabs(d: Demo): void {
  d.step(() => {
    const slab = (name: string, set_name: string, card_number: string, grade: string, cert_number: string): ImportedCard => ({
      name, set_name, card_number, year: 1999, variant: "Holo Unlimited", category: "Pokemon", condition: "", grader: "PSA", grade, cert_number, quantity: 1,
      market_cents: null, image_url: "", notes: "", intent: "for_sale", external_id: "", dedupe_key: `demo-slab:${name}`,
    });
    d.cards(d.user("vintage"), "collectr", [slab("Ninetales", "Base Set", "12/102", "8", "61234567"), slab("Raichu", "Fossil", "14/62", "7", "")]);
  });
}

/** Worth the drive: a card on the want list that nobody has now. It was sold at the live show, by a vendor who will be at the other one. */
function worth(d: Demo): void {
  d.want("fan", { query: "pikachu red cheeks" });
}

/** Not me, but B07 does: who sent whom from table to table today. One is on the way to every vendor, and some came. */
const SENT_OVER: [from: string, to: string, name: string, variant: string, minutesAgo: number, came: boolean][] = [
  ["hoops", "vintage", "Lugia", "Holo 1st Edition", 95, true],
  ["modern", "vintage", "Electabuzz", "Unlimited", 6, false],
  ["vintage", "gridiron", "Charmander", "Unlimited", 140, true],
  ["vintage", "modern", "Umbreon VMAX", "Alternate Art Secret", 9, false],
];
function sentOver(d: Demo): void {
  for (const [from, to, name, variant, ago, came] of SENT_OVER) {
    d.step(() => {
      const a = getRegistration(d.user(from), d.live.id), b = getRegistration(d.user(to), d.live.id);
      if (!a || !b) return;
      d.db.prepare("INSERT OR IGNORE INTO sent_over (key, show_id, from_vendor, to_vendor, show_card_id, card_name, day, sent_at, came_at) VALUES (?, ?, ?, ?, ?, ?, 'demo', ?, ?)")
        .run(`demo:${to}`, d.live.id, a.id, b.id, d.at(d.live, to, name, variant).id, name, String(ago), came ? "demo" : "");
    });
  }
}

/** Missing slabs: a collector who mislaid one on the way home. Nobody gets an alert; whoever types or scans its number reads the notice. */
function mislaid(d: Demo): void {
  d.step(() => {
    const fan = d.user("fan");
    const [card] = d.cards(fan, "collectr", [{
      name: "Dewgong", set_name: "Gym Heroes", card_number: "23/132", year: 2000, variant: "Unlimited", category: "Pokemon", condition: "", grader: "PSA", grade: "8", cert_number: "61234591", quantity: 1,
      market_cents: null, image_url: "", notes: "", intent: "pc", external_id: "", dedupe_key: "demo-slab:Dewgong",
    }]);
    d.db.prepare("UPDATE cards SET created_at = ? WHERE id = ?").run(new Date(Date.now() - 200 * 86_400_000).toISOString(), card);
    if (!d.has("SELECT 1 FROM missing_slabs WHERE owner_id = ?", fan)) startMissing(fan, card, { last_on: day(-3), show_id: null, tell: false });
  });
}

/** The night-before picture: one that is out, and one from the live show with a card in it that has sold since (/p/vaultpic). */
function posted(d: Demo): void {
  const vendor = d.user("vintage");
  d.step(() => {
    keepPost(vendor, d.upcoming.id, [["Charizard", "Holo Shadowless"], ["Venusaur", "Holo Unlimited"], ["Raichu", "Holo Unlimited"], ["Zapdos", "Holo Unlimited"], ["Shining Gyarados", "Shining"]].map(([n, v]) => d.at(d.upcoming, "vintage", n, v).id), true);
  });
  d.step(() => {
    const cards = [["Pikachu", "Red Cheeks 1st Edition"], ["Charizard", "Holo Unlimited"], ["Blastoise", "Holo Unlimited"], ["Venusaur", "Holo Unlimited"], ["Alakazam", "Holo Unlimited"]].map(([n, v]) => {
      const at = d.at(d.live, "vintage", n, v);
      return { ...(d.db.prepare("SELECT name, set_name, card_number, year, variant, grader, grade, category FROM cards WHERE id = ?").get(at.card) as object), id: at.id };
    });
    d.db.prepare("INSERT INTO post_pictures (code, show_vendor_id, picked, cards, shared, created_at) SELECT 'vaultpic', show_vendor_id, ?, ?, 1, ? FROM show_cards WHERE id = ? ON CONFLICT DO NOTHING")
      .run(cards.map((c) => c.id).join("."), JSON.stringify(cards), new Date(Date.now() - 2 * 86_400_000).toISOString(), cards[0].id);
  });
}

/** In the order they run: a piece may count on everything above it. ADD NEW ONES AT THE END. */
const PIECES: Piece[] = [
  { key: "core", release: 0, add: core },
  { key: "wants", release: 1, add: wantLists },
  { key: "hall-map", release: 1, add: hallMap },
  { key: "trades", release: 1, add: trades },
  {
    key: "asks", release: 2, add: asks,
    // What people asked stays in the past.
    roll(live, _upcoming, days) {
      const move = getDb().prepare(`UPDATE show_asks SET asked_at = ${shift}asked_at, ?) WHERE show_id = ? AND asked_at > ?`);
      move.run(`+${days} days`, live.id, "");
      move.run("-1 days", live.id, new Date().toISOString());
    },
  },
  { key: "sets", release: 3, add: sets },
  { key: "walk", release: 2, add: walk },
  {
    key: "loops", release: 3, add: loops,
    // Answers people are waiting for, and the times agreed loops meet.
    roll(live, _upcoming, days) {
      getDb().prepare("UPDATE loops SET expires_at = ? WHERE show_id = ? AND status = 'open'").run(new Date(Date.now() + 2 * 86_400_000).toISOString(), live.id);
      getDb().prepare("UPDATE loops SET meet_day = date(meet_day, ?) WHERE show_id = ? AND meet_day <> ''").run(`+${days} days`, live.id);
    },
  },
  {
    key: "packing", release: 2, add: packing,
    // The days people said they would come.
    roll(live, upcoming, days) {
      getDb().prepare(
        `UPDATE bring_requests SET visit_day = date(visit_day, ?) WHERE visit_day <> '' AND show_card_id IN
         (SELECT sc.id FROM show_cards sc JOIN show_vendors sv ON sv.id = sc.show_vendor_id WHERE sv.show_id IN (?, ?))`,
      ).run(`+${days} days`, live.id, upcoming?.id ?? 0);
    },
  },
  {
    key: "trail", release: 3, add: trail,
    // Never past now.
    roll(live, _upcoming, days) {
      getDb().prepare(`UPDATE stamps SET seen_at = min(${shift}seen_at, ?), ?) WHERE show_id = ?`).run(`+${days} days`, new Date().toISOString(), live.id);
    },
  },
  { key: "passports", release: 4, add: passports },
  { key: "handshake", release: 4, add: handshake },
  {
    key: "next-crowd", add: nextCrowd,
    // When cards went at the live show, or a look back at it would find nothing sold. Never past now.
    roll(live, _upcoming, days) {
      for (const c of ["updated_at", "gone_at"]) getDb().prepare(
        `UPDATE show_cards SET ${c} = min(${shift}${c}, ?), ?) WHERE status IN ('sold','traded') AND ${c} <> '' AND show_vendor_id IN (SELECT id FROM show_vendors WHERE show_id = ?)`,
      ).run(`+${days} days`, new Date().toISOString(), live.id);
    },
  },
  { key: "last-call", add: lastCall },
  { key: "eyes", add: secondEyes },
  { key: "warm-up", add: warmUp },
  {
    key: "lots", add: lots,
    // Answers people are waiting for, and when groups meet at the table.
    roll(live, _upcoming, days) {
      const here = "lot_id IN (SELECT l.id FROM lots l JOIN show_vendors v ON v.id = l.show_vendor_id WHERE v.show_id = ?)";
      getDb().prepare(`UPDATE lot_splits SET expires_at = ? WHERE status = 'asking' AND ${here}`).run(new Date(Date.now() + 2 * 86_400_000).toISOString(), live.id);
      getDb().prepare(`UPDATE lot_splits SET meet_day = date(meet_day, ?) WHERE meet_day <> '' AND ${here}`).run(`+${days} days`, live.id);
    },
  },
  { key: "back-in-ten", add: backInTen },
  { key: "desk", add: reported },
  { key: "slabs", add: slabs },
  { key: "aisles", add: aisles },
  { key: "past-day", add: pastDay, roll: (live, _upcoming, days) => rollPastDay(live, days) },
  { key: "worth", add: worth },
  { key: "sent-over", add: sentOver },
  {
    key: "missing", add: mislaid,
    // Never the first visitor's news that a notice ran out.
    roll(live) {
      getDb().prepare("UPDATE missing_slabs SET last_on = ?, until = ? WHERE status = 'open' AND tell = 0 AND owner_id = (SELECT id FROM users WHERE email = ?) AND ? > 0")
        .run(day(-3), new Date(Date.now() + 30 * 86_400_000).toISOString(), `fan${DEMO_EMAIL_DOMAIN}`, live.id);
    },
  },
  { key: "trade-night", add: tradeNight },
  { key: "post", add: posted },
  ...FLOOR,
  { key: "floor-people", add: floorPeople },
  { key: "boxes", add: boxed },
  { key: "best-copy", add: compared },
  { key: "selling", add: comeToSell },
  { key: "together", add: huntTogether, roll: rollHunt },
  { key: "trade-up", add: tradeUp },
  { key: "before-doors", add: beforeTheDoors(demoHall) },
  { key: "kids-welcome", add: kidsWelcome },
  { key: "got-away", add: gotAwayThere },
  { key: "invited", add: invited },
  { key: "two-binders", add: twoBinders },
  { key: "came-in", add: cameInToday },
  { key: "sent-along", add: sentAlong },
  { key: "helped", add: helped, roll: rollHelped },
  { key: "digging", add: digging },
  { key: "case-photo", add: casePhoto },
  { key: "guess", add: guessing },
  { key: "comes-in", add: comesInThisHour },
  { key: "in-line", add: inLine },
  { key: "lent", add: shownForCasey },
  { key: "at-the-door", add: atTheDoor },
  { key: "help-desk", add: helpDesk },
  { key: "hall-size", add: hallSize },
  { key: "grading-table", add: gradingTable },
];

/** Where the halls are and what the door costs. 3 written rows. */
function atTheDoor(d: Demo): void {
  for (const [show, address, entry, child] of [[d.live, "46100 Grand River Ave", "$10", "free under 12"], [d.upcoming, "303 Monroe Ave NW", "$8", "$4"]] as const) {
    d.db.prepare("UPDATE shows SET address = ?, entry = ?, entry_child = ? WHERE id = ? AND address = '' AND entry = ''").run(address, entry, child, show.id);
  }
}

/** How large the halls are, said once and not again in other words, and where to park. 2 written rows. */
function hallSize(d: Demo): void {
  // The live show has as many as its floor map draws.
  for (const [show, tables, said, parking] of [[d.live, getShowMap(d.live.id)?.booths.length ?? 192, "350 tables of sports, Pokemon and TCG. ", "Free, enter from Taft Road"], [d.upcoming, 200, "Two days, 200 vendors. ", "$10 in the garage next door"]] as const) {
    d.db.prepare("UPDATE shows SET table_count = CASE table_count WHEN 0 THEN ? ELSE table_count END, parking = CASE parking WHEN '' THEN ? ELSE parking END, description = CASE WHEN instr(description, ?) = 1 THEN ? || substr(description, ?) ELSE description END WHERE id = ?")
      .run(tables, parking, said, said.startsWith("350") ? "Sports, Pokemon and TCG. " : "", said.length + 1, show.id);
  }
}

/** Where the live show's help desk is, in words and on its map, where there is still room for it. 2 written rows. */
function helpDesk(d: Demo): void {
  d.db.prepare("UPDATE shows SET help_desk = 'Beside the entrance' WHERE id = ? AND help_desk = ''").run(d.live.id);
  const map = getShowMap(d.live.id), at = { kind: "help" as const, x: 17, y: 15, w: 4, h: 1 };
  const free = map && map.cols >= 21 && map.rows >= 16 && !map.booths.some((b) => b.y === at.y && b.x >= at.x && b.x < at.x + at.w) && !map.landmarks.some((l) => l.kind === "help" || (l.y <= at.y && l.y + l.h > at.y && l.x < at.x + at.w && l.x + l.w > at.x));
  if (free) saveShowMap(d.user("organizer"), d.live.id, { ...map, landmarks: [...map.landmarks, at] });
}

const remember = (key: string) => getDb().prepare("INSERT OR IGNORE INTO demo_pieces (key, at) VALUES (?, ?)").run(key, new Date().toISOString());

/**
 * Which release a demo database from before the list of pieces came from, by what only that release put in it. Visitors may have
 * thrown away any of its content since, and what they threw away must not come back: so the whole release counts as there.
 */
function releaseOf(): number {
  const db = getDb();
  const users = demoUsers();
  const has = (sql: string, ...params: (string | number)[]) => db.prepare(`${sql} LIMIT 1`).get(...params) !== undefined;
  if (has("SELECT 1 FROM passport_pages WHERE show_name IN ('Novi Winter Show', 'Lansing Sports Card Show')")) return 4;
  if (users.has(`sam${DEMO_EMAIL_DOMAIN}`)) return 3;
  if (users.has(`north${DEMO_EMAIL_DOMAIN}`)) return 2;
  const fan = users.get(`fan${DEMO_EMAIL_DOMAIN}`) ?? 0;
  if (has("SELECT 1 FROM cards WHERE owner_id = ? AND source = 'collectr' AND dedupe_key GLOB 'collectr:100[0-9]'", fan) || has("SELECT 1 FROM show_maps WHERE show_id = ?", demoShow(LIVE_SHOW)?.id ?? 0)) return 1;
  return 0;
}

/**
 * Wipes every table, then writes the demo data. Every demo account gets the password `password()` returns for it.
 * `pieces`: only these, for tests that need the demo as it was at some time.
 */
export function seedDemo(password: () => string, pieces?: (key: string) => boolean): void {
  const db = getDb();
  tx(() => {
    for (const t of ["demo_pieces", "show_asks", "trades", "notifications", "wants", "messages", "threads", "reservations", "show_cards", "show_vendors", "list_cards", "lists", "handovers", "cards", "shows", "sessions", "users"]) {
      db.prepare(`DELETE FROM ${t}`).run();
    }
    db.prepare("DELETE FROM db_state WHERE key = 'demo'").run();
    const d = new Demo(true, password);
    for (const p of PIECES.filter((x) => !pieces || pieces(x.key))) { p.add(d); d.hush(); remember(p.key); }
    if (!pieces) noteAllThere();
  });

  const count = (t: string) => (db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n;
  console.log(
    `Seeded ${count("users")} users, ${count("shows")} shows, ${count("cards")} cards, ${count("show_cards")} case entries, ` +
      `${count("lists")} lists, ${count("reservations")} reservations, ${count("threads")} threads, ${count("messages")} messages.`,
  );
}

/** Noted once every piece is in, because a server on Cloudflare starts with nearly every visitor. */
const ALL_PIECES = () => PIECES.map((p) => p.key).join();
const noteAllThere = () => getDb().prepare("INSERT OR REPLACE INTO db_state (key, value) VALUES ('demo', ?)").run(ALL_PIECES());
const allThere = () =>
  (getDb().prepare("SELECT value FROM db_state WHERE key = 'demo'").get() as { value: string } | undefined)?.value === ALL_PIECES();

/**
 * Give an existing demo database the pieces it does not have yet. Only ever adds, to the demo's own accounts and shows. Each piece is
 * one transaction with the note that it is done: if it fails or the server stops, it leaves nothing behind and is tried again at the
 * next start, and the others still run. With nothing to do it is one query. Call rollDemoShows() first: pieces expect the live show to be on.
 * `most`: stop when the next piece would make it more than so many cards. Returns the keys of the pieces that ran.
 */
export function topUpDemo(password: () => string, most = Infinity): string[] {
  const db = getDb();
  if (allThere()) return [];
  const done = new Set((db.prepare("SELECT key FROM demo_pieces").all() as { key: string }[]).map((r) => r.key));
  if (!demoUsers(1).size) return [];
  if (!done.has("core")) {
    // From before the list: write down what it came with. Once, before anything is added.
    tx(() => {
      const release = releaseOf();
      for (const p of PIECES) if (p.release !== undefined && p.release <= release) { remember(p.key); done.add(p.key); }
    });
  }
  const added: string[] = [];
  let cards = 0;
  for (const p of PIECES.filter((x) => !done.has(x.key))) {
    cards += p.cards ?? 0;
    if (cards > most) break;
    try {
      tx(() => {
        const d = new Demo(false, password);
        p.add(d);
        d.hush();
        remember(p.key);
      });
      added.push(p.key);
    } catch (err) {
      console.error(`demo piece "${p.key}" was not added`, err);
    }
  }
  if (PIECES.every((p) => done.has(p.key) || added.includes(p.key))) noteAllThere();
  if (added.length) console.log(`Demo data added: ${added.join(", ")}.`);
  return added;
}

/** Once the "live" demo show is over, move both demo shows forward to the dates a fresh seed would give them. */
export function rollDemoShows(): void {
  const live = demoShow(LIVE_SHOW);
  if (!live || live.ends_on >= day(0)) return;
  const upcoming = demoShow(UPCOMING_SHOW);
  const days = Math.round((Date.parse(day(LIVE_SHOW.end)) - Date.parse(live.ends_on)) / 86_400_000);
  // All or nothing: moving the dates of half the content would move it twice the next time.
  tx(() => {
    for (const p of PIECES) p.roll?.(live, upcoming, days);
    const move = getDb().prepare("UPDATE shows SET starts_on = ?, ends_on = ? WHERE id = ?");
    move.run(day(LIVE_SHOW.start), day(LIVE_SHOW.end), live.id);
    if (upcoming) move.run(day(UPCOMING_SHOW.start), day(UPCOMING_SHOW.end), upcoming.id);
  });
}
