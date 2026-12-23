// What the page and its buttons both need: one person's day with their ticks applied, drawn. Server only.
import { drawPoster, drawPreview } from "@/lib/day-art/poster";
import { isEmpty, readChoices, type Choices, type DayFacts } from "@/lib/day/facts";
import { dayWords, nthLine } from "@/lib/day/words";
import { chosenDay, getDayShare, type DayPage } from "@/lib/data";

/** The day in the address of the page: "all" is the whole show. */
export const dayParam = (day: string) => day || "all";
export const fromParam = (day: string) => (day === "all" ? "" : day);

export interface Drawing {
  /** SVG. Null: they ticked everything off. */
  poster: string | null;
  /** The same lying down, for link previews. */
  preview: string | null;
  /** What is on it, for somebody who cannot see it. */
  alt: string;
  /** Their public page shows exactly this. */
  onPage: boolean;
}
export const altText = (f: DayFacts) => {
  const { headline, lines } = dayWords(f);
  return [`A poster of a day at ${f.show.name}, ${f.show.when}.`, headline, ...lines, nthLine(f) && `${nthLine(f)}.`, f.person].filter(Boolean).join(" ");
};
export function draw(userId: number, page: DayPage, input: Choices): Drawing {
  const facts = chosenDay(userId, page.facts, readChoices(input));
  if (isEmpty(facts)) return { poster: null, preview: null, alt: "", onPage: false };
  const share = getDayShare(userId, page.show.id, page.side, page.day);
  return { poster: drawPoster(facts), preview: drawPreview(facts), alt: altText(facts), onPage: !!share && JSON.stringify(share.facts) === JSON.stringify(facts) };
}
