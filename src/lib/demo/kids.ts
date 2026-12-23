// "Kids' hunt": five tables at the show that is on say that they are glad to see kids. Five written rows.
import { setKidsLine } from "@/lib/data";
import type { Demo } from "./kit";

const SAYS: [who: string, line: string][] = [
  ["ortegas", "A free card for every kid"], ["dollarbox", "Dollar box for kids"], ["theo", "Ask me about my first card"], ["marvels", "Show me your favorite card"], ["sleeves", "Pick a sticker, any sticker"],
];
export const kidsWelcome = (d: Demo): void => {
  for (const [who, line] of SAYS) {
    d.step(() => {
      const id = d.user(who), reg = d.db.prepare("SELECT id, kids FROM show_vendors WHERE show_id = ? AND user_id = ?").get(d.live.id, id) as { id: number; kids: string } | undefined;
      if (reg && !reg.kids) setKidsLine(id, reg.id, line);
    });
  }
};
