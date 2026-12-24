// "Dig here": what four demo vendors say is in the boxes they do not list, and the numbers Casey is missing from Evolving Skies. Five rows.
import { addMissingList, saveDigBox } from "@/lib/data";
import type { DigSort } from "@/lib/dig/boxes";
import type { Demo } from "./kit";

const BOXES: Record<string, { key: string; name: string; kind?: "binder"; says: string; sort: DigSort; from?: string }> = {
  dollarbox: { key: "white", name: "White box", says: "Unified Minds, Evolving Skies, Fusion Strike, Silver Tempest, 151", sort: "set", from: "white" },
  reverse: { key: "reverse", name: "Black binder", kind: "binder", says: "Evolving Skies, Brilliant Stars, Obsidian Flames", sort: "name" },
  vintage: { key: "commons", name: "Red box", says: "Base Set, Jungle, Fossil, Neo Genesis", sort: "set" },
  gridiron: { key: "floor", name: "", says: "1989 Score, 80s baseball, 90s football", sort: "none" },
};

export function digging(d: Demo): void {
  for (const [who, box] of Object.entries(BOXES)) {
    d.step(() => {
      const user = d.user(who);
      if (!d.has("SELECT 1 FROM dig_boxes WHERE user_id = ?", user)) saveDigBox(user, box);
    });
  }
  d.step(() => {
    const fan = d.user("fan");
    if (!d.has("SELECT 1 FROM set_chases WHERE user_id = ? AND set_key = 'pokemon:evolving skies'", fan)) addMissingList(fan, { name: "Evolving Skies", numbers: "4, 17, 23-30, 41, 52, 58, 66, 73, 80, 97, 104, 118, 126, 139, 142, 155" });
  });
}
