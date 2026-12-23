// "Before the doors": the coming show as it would look at twenty past eight on its first morning (show_hours.demo = 2, src/lib/data/
// before-state.ts), because the show that is on has its doors open at any hour. Tables that had not said what they buy say it now, at
// both shows, and a few say what they think of dealers who come by early. 38 written rows.
import { addToWalk, saveBuying, saveShowMap, setDealerDoors } from "@/lib/data";
import type { FloorMap } from "@/lib/floormap";
import type { Buying } from "@/lib/sell/kinds";
import type { Demo } from "./kit";

const SAYS: Record<string, Partial<Buying>> = {
  rookies: { kinds: ["basketball"], names: ["Pistons", "Cade Cunningham", "Cooper Flagg"], line: "2018 class and up. Pistons rookies before anybody else’s." },
  honolulu: { kinds: ["football"], names: ["Lions", "Barry Sanders"], line: "Lions, any year, any shape. Other quarterbacks if they are slabbed." },
  north: { kinds: ["hockey"], names: ["Red Wings", "Yzerman"], line: "Hockey, old and new. I drive home with an empty box if I have to." },
  corner: { kinds: ["sport:old"], names: ["Kaline"], form: "raw", line: "Fifties and sixties baseball. Creases are fine, trimming is not." },
  tigerstripe: { kinds: ["baseball"], names: ["Tigers"], line: "Detroit baseball, from Kaline to Skubal." },
  kickoff: { kinds: ["soccer"], line: "World Cup years and anything Chrome." },
  gridlock: { kinds: ["football"], names: ["Barry Sanders"], line: "Football before 2000. I am filling the last pages of forty years." },
  courtside: { kinds: ["basketball"], names: ["WNBA", "Caitlin Clark"], line: "Women’s basketball. Nobody else asks, so ask me." },
  octagon: { kinds: ["ufc"], line: "UFC rookies and autographs, raw or slabbed." },
  inkwell: { kinds: ["lorcana"], names: ["Enchanted"], line: "Lorcana enchanteds and cold foils. Sets one to four first." },
  paddock: { kinds: ["racing"], line: "Formula 1. Chrome, Sapphire, and the first year of anybody." },
  ortegas: { kinds: ["one piece", "lorcana", "pokemon:new"], form: "slab", when: "quiet", line: "The kids run the One Piece and Lorcana side. Slabs, please." },
};
/** Three of the people who have a card from Vintage Vault on their walk want one that Binder & Box brings. */
const PEOPLE = ["robin", "marcus", "dale"], THEY_WANT = "pikachu 30th celebration", SAVED = [["Alakazam", "Reverse Holo"], ["Charizard", "Holo Shadowless"], ["Shining Gyarados", "Shining"]];
const DOORS: [who: string, welcome: string, line: string][] = [["slabwall", "yes", "Deal on lots until 9"], ["rookies", "yes", "Come by early, the coffee is on me"], ["tokyo", "no", ""]];

export const beforeTheDoors = (hall: () => FloorMap) => (d: Demo): void => {
  for (const [who, says] of Object.entries(SAYS)) {
    d.step(() => {
      const id = d.user(who);
      if (!d.has("SELECT 1 FROM buying_lines WHERE user_id = ?", id)) saveBuying(id, { says });
    });
  }
  PEOPLE.forEach((who, i) => {
    d.want(who, { query: THEY_WANT, show_id: d.upcoming.id });
    d.step(() => addToWalk(d.user(who), d.at(d.upcoming, "vintage", SAVED[i][0], SAVED[i][1]).id));
  });
  d.step(() => { if (!d.has("SELECT 1 FROM show_maps WHERE show_id = ?", d.upcoming.id)) saveShowMap(d.user("organizer"), d.upcoming.id, hall()); });
  for (const [who, welcome, line] of DOORS) {
    d.step(() => {
      const show = d.upcoming, id = d.user(who);
      if (!d.has("SELECT 1 FROM dealer_doors x JOIN show_vendors sv ON sv.id = x.show_vendor_id WHERE sv.show_id = ? AND sv.user_id = ?", show.id, id)) setDealerDoors(id, show.id, { welcome, line });
    });
  }
  // Times that somebody has changed are theirs: then it is an ordinary show.
  d.step(() => { d.db.prepare("UPDATE show_hours SET demo = 2 WHERE show_id = ? AND day_no = 0 AND demo = 0 AND opens = 600 AND closes = 1020").run(d.upcoming.id); });
};
