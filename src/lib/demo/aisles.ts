// The demo show with a full floor: seventeen more tables with a few cards each, and people walking between them (./seed.ts, piece "aisles").
import { addToWalk, getRegistration, registerForShow, ValidationError } from "@/lib/data";
import type { ImportedCard } from "@/lib/importers/types";
import type { Demo } from "./kit";

type Pick = [name: string, set: string, number: string, year: number, variant: string, grade: string, market: number];
interface Table { user: string; name: string; booth: string; blurb: string; category: string; cards: Pick[] }

const TABLES: Table[] = [
  { user: "corner", name: "Corner Lot Wax", booth: "A05", blurb: "Baseball from the fifties and sixties.", category: "Baseball", cards: [
    ["Roberto Clemente", "1965 Topps", "160", 1965, "", "PSA 5", 210], ["Al Kaline", "1959 Topps", "360", 1959, "", "VG", 32], ["Bob Gibson", "1968 Topps", "100", 1968, "", "PSA 7", 95]] },
  { user: "tolkien", name: "Second Breakfast Cards", booth: "A20", blurb: "Magic singles, old frame and new.", category: "Magic", cards: [
    ["Rhystic Study", "Prophecy", "45", 2000, "", "NM", 38], ["Sylvan Library", "Legends", "", 1994, "", "LP", 60], ["The One Ring", "Tales of Middle-earth", "246", 2023, "Extended Art", "NM", 85]] },
  { user: "millennium", name: "Millennium Shelf", booth: "B03", blurb: "Yu-Gi-Oh, first print where we can.", category: "Yu-Gi-Oh", cards: [
    ["Blue-Eyes White Dragon", "Starter Deck Kaiba", "SDK-001", 2002, "Ultra Rare", "PSA 7", 240], ["Red-Eyes Black Dragon", "Legend of Blue Eyes", "LOB-070", 2002, "Ultra Rare", "LP", 90], ["Mirror Force", "Metal Raiders", "MRD-138", 2002, "Ultra Rare", "NM", 45]] },
  { user: "grandline", name: "Grand Line Singles", booth: "B10", blurb: "One Piece, English and Japanese.", category: "One Piece", cards: [
    ["Roronoa Zoro", "Romance Dawn", "OP01-025", 2022, "Alternate Art", "PSA 10", 160], ["Nami", "Romance Dawn", "OP01-016", 2022, "Alternate Art", "NM", 140], ["Trafalgar Law", "Paramount War", "OP05-069", 2023, "Super Rare", "NM", 25]] },
  { user: "kickoff", name: "Kickoff Cards", booth: "C08", blurb: "Soccer, World Cup stickers to Chrome.", category: "Soccer", cards: [
    ["Jude Bellingham", "Topps Chrome Bundesliga", "33", 2021, "Refractor", "PSA 10", 110], ["Lamine Yamal", "Topps Chrome UEFA", "64", 2024, "Refractor", "NM", 95], ["Erling Haaland", "Topps Chrome UEFA", "74", 2020, "", "PSA 9", 70]] },
  { user: "paddock", name: "Paddock Pass Cards", booth: "C11", blurb: "Formula 1 and nothing else.", category: "Racing", cards: [
    ["Lewis Hamilton", "Topps Chrome Formula 1", "1", 2020, "Refractor", "PSA 10", 420], ["Lando Norris", "Topps Chrome Formula 1", "18", 2020, "", "PSA 9", 130], ["Oscar Piastri", "Topps Chrome Formula 1", "52", 2023, "Checker Flag", "NM", 40]] },
  { user: "inkwell", name: "Inkwell Lorcana", booth: "D04", blurb: "Lorcana enchanteds and foils.", category: "Lorcana", cards: [
    ["Elsa, Spirit of Winter", "The First Chapter", "207/204", 2023, "Enchanted", "NM", 620], ["Mickey Mouse, Brave Little Tailor", "The First Chapter", "115/204", 2023, "Foil", "NM", 30], ["Stitch, Rock Star", "The First Chapter", "23/204", 2023, "Foil", "NM", 28]] },
  { user: "squared", name: "Squared Circle Cards", booth: "D14", blurb: "Wrestling, from Wonderama to Prizm.", category: "Wrestling", cards: [
    ["Bret Hart", "Classic WWF", "1", 1990, "", "NM", 6], ["Roman Reigns", "Prizm WWE", "104", 2022, "Silver", "PSA 10", 60], ["Rhea Ripley", "Prizm WWE", "38", 2022, "Silver", "NM", 35]] },
  { user: "octagon", name: "Octagon Rookies", booth: "F05", blurb: "UFC rookies and autographs.", category: "UFC", cards: [
    ["Georges St-Pierre", "Topps UFC", "50", 2009, "", "PSA 9", 75], ["Alex Pereira", "Prizm UFC", "150", 2023, "Silver", "NM", 45], ["Jon Jones", "Topps UFC Knockout", "88", 2010, "", "PSA 8", 90]] },
  { user: "lucille", name: "Lucille’s Attic", booth: "F12", blurb: "Non-sport: Mars, monsters and Garbage Pail Kids.", category: "Non-sport", cards: [
    ["Adam Bomb", "Garbage Pail Kids Series 1", "8a", 1985, "Glossy", "PSA 7", 380], ["Destroying a Dog", "Mars Attacks", "36", 1962, "", "VG", 190], ["Nasty Nick", "Garbage Pail Kids Series 1", "1a", 1985, "Matte", "LP", 160]] },
  { user: "marvels", name: "Marvels in Plastic", booth: "F18", blurb: "Marvel Masterpieces and inserts of the nineties.", category: "Marvel", cards: [
    ["Wolverine", "Marvel Masterpieces", "94", 1992, "", "PSA 10", 85], ["Spider-Man", "Marvel Universe Holograms", "MH1", 1990, "Hologram", "NM", 30], ["Venom", "Fleer Ultra X-Men", "12", 1995, "", "NM", 9]] },
  { user: "courtside", name: "Courtside W", booth: "G03", blurb: "Women’s basketball, all of it.", category: "Basketball", cards: [
    ["Sabrina Ionescu", "Prizm WNBA", "87", 2020, "Silver", "PSA 10", 95], ["A’ja Wilson", "Donruss WNBA", "96", 2019, "Rated Rookie", "NM", 120], ["Aliyah Boston", "Prizm WNBA", "134", 2023, "Silver", "NM", 45]] },
  { user: "flesh", name: "Rathe Traders", booth: "G08", blurb: "Flesh and Blood, cold foils behind the table.", category: "Flesh and Blood", cards: [
    ["Command and Conquer", "Arcane Rising", "ARC159", 2020, "Rainbow Foil", "NM", 95], ["Enlightened Strike", "Welcome to Rathe", "WTR159", 2019, "Rainbow Foil", "NM", 60], ["Art of War", "Arcane Rising", "ARC160", 2020, "", "NM", 40]] },
  { user: "holocron", name: "Holocron Hoard", booth: "G17", blurb: "Star Wars Unlimited and old Topps.", category: "Star Wars", cards: [
    ["Darth Vader, Dark Lord of the Sith", "Spark of Rebellion", "10", 2024, "Showcase", "NM", 480], ["Luke Skywalker", "Topps Star Wars", "1", 1977, "", "PSA 6", 210], ["Boba Fett, Collecting the Bounty", "Spark of Rebellion", "15", 2024, "Hyperspace", "NM", 14]] },
  { user: "tigerstripe", name: "Tiger Stripe Sports", booth: "H04", blurb: "Detroit baseball in long boxes.", category: "Baseball", cards: [
    ["Alan Trammell", "1978 Topps", "707", 1978, "", "PSA 7", 55], ["Lou Whitaker", "1978 Topps", "704", 1978, "", "NM", 12], ["Jack Morris", "1978 Topps", "703", 1978, "", "EX", 9]] },
  { user: "dollarbox", name: "Five Row Monster Box", booth: "H13", blurb: "Long boxes to dig through.", category: "Baseball", cards: [
    ["Fernando Valenzuela", "1981 Topps", "302", 1981, "", "NM", 6], ["Tony Gwynn", "1983 Topps", "482", 1983, "", "PSA 8", 60], ["Ryne Sandberg", "1983 Topps", "83", 1983, "", "NM", 18]] },
  { user: "gridlock", name: "Northville Card Closet", booth: "H21", blurb: "One collection, forty years of football.", category: "Football", cards: [
    ["Earl Campbell", "1979 Topps", "390", 1979, "", "PSA 7", 70], ["Billy Sims", "1981 Topps", "100", 1981, "", "NM", 5], ["Lem Barney", "1968 Topps", "50", 1968, "", "VG", 10]] },
];
const GRADED = /^(PSA) (\d+)$/;
/** How much people want to go there: rows F and G fill up near the doors, rows B and C are busy, row H is on hardly anybody's list. Not written out: 2. */
const PULL: Record<string, number> = {
  A05: 1.5, A12: 3, A20: 1.5, B07: 3, C03: 3, D04: 1.5, D14: 1.5, D21: 1.5, F05: 9, F12: 9, F18: 1.5, G03: 9, G08: 9, G17: 1.5, H04: 0.05, H13: 0.05, H21: 0.05,
};
const WALKERS = 84;

function numbers(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a * 1_103_515_245 + 12_345) % 2_147_483_648;
    return a / 2_147_483_648;
  };
}

export function aisles(d: Demo): void {
  for (const t of TABLES) d.step(() => {
    const user = d.account(t.user, t.name, t.blurb);
    const ids = d.cards(user, "generic", t.cards.map(([name, set_name, card_number, year, variant, grade, market], i): ImportedCard => {
      const slab = GRADED.exec(grade);
      return {
        name, set_name, card_number, year, variant, category: t.category, condition: slab ? "" : grade, grader: slab?.[1] ?? "", grade: slab?.[2] ?? "",
        cert_number: "", quantity: 1, market_cents: market * 100, image_url: "", notes: "", intent: i === 1 ? "sale_or_trade" : "for_sale", external_id: `${t.user}-${i}`, dedupe_key: `aisles:${t.user}:${i}`,
      };
    }));
    if (!getRegistration(user, d.live.id)) registerForShow(user, d.live.id, t.booth, t.blurb);
    d.put(user, d.live.id, ids, "on_floor");
  });

  d.step(() => {
    const show = d.live.id;
    if (d.has("SELECT 1 FROM demo_walkers WHERE show_id = ?", show)) return;
    const tables = [...TABLES.map((t) => [t.user, t.booth]), ["vintage", "A12"], ["modern", "B07"], ["hoops", "C03"], ["gridiron", "D21"]].flatMap(([user, booth]) => {
      const reg = getRegistration(d.user(user), show);
      return reg ? [{ id: reg.id, pull: PULL[booth] ?? 2 }] : [];
    });
    if (tables.length < 8) throw new ValidationError("not enough tables to walk between");
    const roll = numbers(20_26);
    const add = d.db.prepare("INSERT INTO demo_walkers (show_id, n, stops, ahead) VALUES (?, ?, ?, ?)");
    for (let n = 0; n < WALKERS; n++) {
      const left = [...tables];
      const stops: number[] = [];
      for (let k = 4 + Math.floor(roll() * 4); k > 0; k--) {
        let r = roll() * left.reduce((a, t) => a + t.pull, 0);
        const i = Math.max(0, left.findIndex((t) => (r -= t.pull) < 0));
        stops.push(left[i].id);
        left.splice(i, 1);
      }
      add.run(show, n, JSON.stringify(stops), Math.floor(roll() * 1000));
    }
  });

  // Casey's walk goes past a full table and some that are not, so there is something to put off.
  for (const [vendor, card, variant] of [["flesh", "Command and Conquer", "Rainbow Foil"], ["inkwell", "Elsa, Spirit of Winter", "Enchanted"], ["tolkien", "The One Ring", "Extended Art"]]) d.step(() => {
    const fan = d.user("fan");
    const { id } = d.at(d.live, vendor, card, variant);
    if (!d.has("SELECT 1 FROM walk_cards WHERE user_id = ? AND show_card_id = ?", fan, id)) addToWalk(fan, id);
  });
}
