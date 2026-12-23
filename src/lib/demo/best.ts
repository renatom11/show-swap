// "The best copy": Casey has held two of the three raw Charizard ex 228/197 at the show and has one to go. One row.
import { CLEAN, blank, setMark, type Look } from "@/lib/best/look";
import { keyOf } from "@/lib/best/round";
import { getCaseEntries, saveLooks } from "@/lib/data";
import type { Demo } from "./kit";

const CARD = ["Charizard ex", "Hyper Rare", "Obsidian Flames"] as const;
const SEEN: Record<string, Partial<Look>> = {
  // Two soft corners and a mark on the surface in front, white on the back.
  modern: { front: { ...setMark(setMark(setMark(CLEAN, 0, 1), 2, 1), 4, 1), lr: 58, tb: 52 }, back: setMark(setMark(CLEAN, 6, 1), 7, 1), note: "Says it came out of a binder last year." },
  ortegas: { front: { ...CLEAN, off: 1 }, back: setMark(setMark(CLEAN, 7, 1), 8, 1), note: "They thought it was worse than it is. Look at the back again under a light." },
};

export function compared(d: Demo): void {
  d.step(() => {
    const fan = d.user("fan"), show = d.live;
    // Somebody playing Casey has started already.
    if (d.has("SELECT 1 FROM copy_looks WHERE user_id = ? AND show_id = ?", fan, show.id)) return;
    const now = Date.now();
    const looks = Object.entries(SEEN).flatMap(([who, look], i) => {
      const [e] = getCaseEntries([d.at(show, who, CARD[0], CARD[1], CARD[2]).id]);
      return e ? [[e.show_card_id, { ...blank(keyOf(e) ?? "", e.vendor_name, e.booth), ...look, at: now - (30 - i * 12) * 60_000 }]] : [];
    });
    saveLooks(fan, show.id, Object.fromEntries(looks));
  });
}
