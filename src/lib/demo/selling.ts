// "Who here would buy this?": twelve vendors have said what they buy, in their own voice, and five people brought something to sell.
// Written rows: 12 for the vendors, and two for each list (the row and its index).
import { addSellLine, addToSell, saveBuying } from "@/lib/data";
import type { Buying } from "@/lib/sell/kinds";
import type { Demo } from "./kit";

const SAYS: Record<string, Partial<Buying> & { counts?: true }> = {
  vintage: { kinds: ["pokemon:old"], names: ["Neo Genesis", "1st Edition"], line: "WOTC holos, any condition. Played is fine, just don’t clean them first.", counts: true },
  modern: { kinds: ["pokemon:new"], names: ["Umbreon", "Evolving Skies"], line: "Eeveelutions all day. Bring me the alt arts you are tired of looking at.", counts: true },
  gridiron: { kinds: ["football", "baseball"], names: ["Lions", "Tigers"], line: "Lions and Tigers first. Rookies and autos of anybody else, I will look.", when: "quiet", counts: true },
  hoops: { kinds: ["basketball"], names: ["Pistons"], form: "slab", line: "Slabs only. If you have Cade in a 10, come see me before you see anyone else." },
  grandline: { kinds: ["one piece"], sealed: true, line: "One Piece, English or Japanese, singles and sealed. I still need leaders." },
  oldrod: { kinds: ["pokemon:old", "pokemon:mid"], names: ["Aquapolis", "Skyridge"], line: "e-Reader and EX era. The more creases, the longer the story." },
  slabwall: { kinds: ["pokemon:old", "pokemon:new", "one piece"], form: "slab", line: "PSA, BGS, CGC. No raw, please, I have nowhere to put it." },
  dollarbox: { kinds: ["pokemon:new", "basketball", "football"], bulk: true, form: "raw", when: "closing", line: "Bulk by the box. Come before closing with a hand truck, I am not kidding." },
  reverse: { kinds: ["pokemon:new"], bulk: true, form: "raw", line: "Reverse holos and set fillers. I like a binder I can sit down with." },
  tokyo: { kinds: ["pokemon:jp"], line: "Japanese only, art rares and up." },
  tolkien: { kinds: ["magic"], names: ["Lord of the Rings"], line: "Old frame, foils, and anything with a hobbit on it." },
  zamboni: { kinds: ["hockey"], names: ["Young Guns", "Red Wings"], line: "Young Guns. Wings go to the front of the line." },
};
/** What Casey would let go today: mostly Pokemon, and something that nobody at this show deals in. */
const CASEY = { cards: ["Typhlosion", "Feraligatr", "Jolteon", "Hitmonchan", "Ampharos", "Umbreon V", "Lapras"], line: "A binder of Sword and Shield holos" };
const OTHERS: [who: string, line: string][] = [["dee", "A shoebox of WOTC commons and a few holos"], ["malik", "Vintage Pokemon, mostly Jungle and Fossil"], ["paloma", "Two boxes of Sword and Shield bulk"], ["yuki", "Sword and Shield alt arts"]];

export function comeToSell(d: Demo): void {
  for (const [who, { counts, ...says }] of Object.entries(SAYS)) {
    d.step(() => {
      const id = d.user(who);
      if (!d.has("SELECT 1 FROM buying_lines WHERE user_id = ?", id)) saveBuying(id, { says, counts: counts === true });
    });
  }
  d.step(() => {
    const fan = d.user("fan");
    if (d.has("SELECT 1 FROM selling_lists WHERE user_id = ? AND show_id = ?", fan, d.live.id)) return;
    addSellLine(fan, d.live.id, CASEY.line);
    addToSell(fan, d.live.id, CASEY.cards.flatMap((name) => { const c = d.db.prepare("SELECT id FROM cards WHERE owner_id = ? AND name = ? AND intent <> 'pc' ORDER BY id LIMIT 1").get(fan, name) as { id: number } | undefined; return c ? [c.id] : []; }));
  });
  for (const [who, line] of OTHERS) {
    d.step(() => {
      const id = d.user(who);
      if (!d.has("SELECT 1 FROM selling_lists WHERE user_id = ? AND show_id = ?", id, d.live.id)) addSellLine(id, d.live.id, line);
    });
  }
}
