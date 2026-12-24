// "Guess the grade": six slabs with a covered label at five tables of the live show, so that a visitor reaches the five slabs from which "your eye"
// says something, with one table to spare. How others guessed is a natural spread: mostly a little too high. Twelve rows.
import { coverSlab, coveredCards, getCase, getRegistration } from "@/lib/data";
import { readCovers } from "@/lib/data/covers";
import type { Tally } from "@/lib/guess/eye";
import type { Demo } from "./kit";

/** Whose table, name, set, grade, and what people said. */
const COVERED: [vendor: string, name: string, set: string, grade: string, said: Tally][] = [
  ["vintage", "Dark Charizard", "Team Rocket", "7", { 5: 1, 6: 2, 7: 6, 8: 9, 9: 3 }],
  ["vintage", "Umbreon", "Neo Discovery", "8", { 7: 3, 8: 8, 9: 6, 10: 1 }],
  ["corner", "Bob Gibson", "1968 Topps", "7", { 5: 4, 6: 7, 7: 5, 8: 2 }],
  ["hoops", "Kobe Bryant", "Skybox Premium", "8", { 7: 1, 8: 5, 8.5: 1, 9: 8, 10: 4 }],
  ["millennium", "Blue-Eyes White Dragon", "Starter Deck Kaiba", "7", { 6: 2, 7: 3, 8: 5, 9: 2 }],
  ["gridiron", "Peyton Manning", "Topps Chrome", "9", { 7: 1, 8: 4, 9: 7, 10: 6 }],
];

export function guessing(d: Demo): void {
  for (const who of new Set(COVERED.map(([v]) => v))) d.step(() => {
    const vendor = d.user(who), show = d.live, reg = getRegistration(vendor, show.id);
    // A visitor who signed in as this vendor has covered one, or ended them all: that is theirs.
    if (!reg || reg.covers) return;
    const lies = getCase(reg.id), said: Record<string, Tally> = {};
    for (const [, name, set, grade, tally] of COVERED.filter(([v]) => v === who)) {
      const card = lies.find((c) => c.name === name && c.set_name === set && c.grader === "PSA" && c.grade === grade && c.status === "available" && c.location === "on_floor");
      if (!card) continue;
      coverSlab(vendor, card.show_card_id);
      const now = getRegistration(vendor, show.id)!, cover = readCovers(now.covers).find((c) => c.show_card_id === card.show_card_id);
      if (cover && coveredCards(now).has(card.show_card_id)) said[cover.key] = tally;
    }
    if (Object.keys(said).length) d.db.prepare("INSERT OR REPLACE INTO guess_tables (show_vendor_id, said) VALUES (?, ?)").run(reg.id, JSON.stringify(said));
  });
}
