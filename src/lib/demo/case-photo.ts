// Vintage Vault took a photo of its glass case: a dot on every card in it but one, and two people ask what that one is. Eight rows, one of them the picture.
import { askSpot, getCase, getRegistration, saveCasePhoto } from "@/lib/data";
import { FULL } from "@/lib/casephoto/spot";
import type { CaseEntry } from "@/lib/types";
import type { FaceCard } from "@/lib/post-art/face";
import { glassCase } from "./glass-case";
import { Missing, type Demo } from "./kit";

/** From the back of the case to its front: name, and what tells it from another copy. */
const ROWS = [
  "Charizard|PSA 9;Blastoise|PSA 8;Scyther|PSA 9;*;Umbreon|PSA 8;Gengar|PSA 9;Venusaur|PSA 9;Pikachu|PSA 8;Typhlosion|PSA 9",
  "Alakazam|;Mewtwo|;Gyarados|;Dragonite|;Dark Blastoise|;Sabrina's Gengar|;Ancient Mew|;Snorlax|;Vaporeon|PSA 8",
  "Erika's Dragonair|;Misty's Seadra|;Rocket's Moltres|;Lt. Surge's Fearow|;Brock's Rhydon|;Giovanni's Machamp|;Blaine's Moltres|;Giovanni's Nidoking|;Erika's Clefable|;Rocket's Scyther|",
].map((r) => r.split(";"));
/** In the photo, and in nobody's list. */
const UNKNOWN: FaceCard = { name: "Hitmonchan", set_name: "Base Set", card_number: "7/102", year: 1999, variant: "Holo Unlimited", grader: "PSA", grade: "9", category: "Pokemon" };

export function casePhoto(d: Demo): void {
  let ask: { photo: number; x: number; y: number } | undefined;
  d.step(() => {
    const vendor = d.user("vintage"), show = d.live, reg = getRegistration(vendor, show.id);
    if (!reg || d.has("SELECT 1 FROM case_photos WHERE show_vendor_id = ?", reg.id)) return;
    const left = getCase(reg.id).filter((c) => c.location === "on_floor").sort((a, b) => a.show_card_id - b.show_card_id);
    // Somebody may have taken one out since: then the others move together.
    const rows = ROWS.map((row) => row.flatMap((what): (CaseEntry | null)[] => {
      if (what === "*") return [null];
      const [name, grade] = what.split("|"), i = left.findIndex((c) => c.name === name && [c.grader, c.grade].filter(Boolean).join(" ") === grade);
      return i < 0 ? [] : left.splice(i, 1);
    })).filter((r) => r.length > 4);
    if (rows.length < 2) throw new Missing("hardly a card of the photo is left");
    const { bytes, at } = glassCase(rows.map((r) => r.map((c) => c ?? UNKNOWN))), id = saveCasePhoto(vendor, show.id, bytes);
    const spots = rows.flatMap((r, i) => r.map((c, j) => ({ c, x: Math.round(at[i][j].x * FULL), y: Math.round(at[i][j].y * FULL) })));
    d.db.prepare("UPDATE case_photos SET dots = ? WHERE id = ?").run(JSON.stringify(spots.flatMap(({ c, x, y }) => (c ? [[c.show_card_id, c.id, x, y]] : []))), id);
    const what = spots.find((s) => !s.c);
    if (what) ask = { photo: id, x: what.x, y: what.y };
  });
  for (const who of ["priya", "oscar"]) d.step(() => { if (ask) askSpot(d.user(who), ask.photo, ask); });
  // The question is on the vendor's page. The demo's bell rings for what its visitors do.
  if (ask) d.db.prepare("DELETE FROM notifications WHERE user_id = ? AND kind = 'photo'").run(d.user("vintage"));
}
