// What a second pair of eyes can be asked to check, and the few answers a thumb can give. Pure: shared by the forms and the server.
import type { Card } from "@/lib/types";

export type EyesItem = "corners" | "centering" | "surface" | "lines" | "slab" | "cert" | "buy";
/** good, soso and bad only pick the color. Everybody may say they could not tell: a guess is worse. */
export type Verdict = "good" | "soso" | "bad" | "unsure";

export interface ItemInfo {
  /** On the list to pick from, and as the row of the report card. */
  label: string;
  /** Told to the person who looks. */
  how: string;
  answers: Partial<Record<Verdict, string>>;
}
const UNSURE = "Couldn’t tell";
export const ITEMS: Record<EyesItem, ItemInfo> = {
  corners: { label: "Corners", how: "All four, front and back if you can.", answers: { good: "Sharp", soso: "A little wear", bad: "Worn", unsure: UNSURE } },
  centering: { label: "Centering", how: "Compare the borders left and right, top and bottom.", answers: { good: "Looks even", soso: "A bit off", bad: "Clearly off", unsure: UNSURE } },
  surface: { label: "Surface scratches", how: "Tilt it, or move until the light runs across it.", answers: { good: "None I can see", soso: "Light ones", bad: "Easy to see", unsure: UNSURE } },
  lines: { label: "Print lines", how: "Straight lines in the holo or the color.", answers: { good: "None I can see", soso: "Faint", bad: "Easy to see", unsure: UNSURE } },
  slab: { label: "Cracks in the slab", how: "Look at the corners and edges of the case.", answers: { good: "No damage", soso: "Scuffed", bad: "Cracked", unsure: UNSURE } },
  cert: { label: "Cert number", how: "Read it off the label and compare.", answers: { good: "Matches", bad: "Does not match", unsure: UNSURE } },
  buy: { label: "Would you buy it?", how: "For yourself, as it lies there.", answers: { good: "Yes", soso: "I’d think about it", bad: "No", unsure: UNSURE } },
};
export const VERDICTS: readonly Verdict[] = ["good", "soso", "bad", "unsure"];

export const MAX_ITEMS = 3;
export const MAX_QUESTION = 140;
export const MAX_NOTE = 280;
export const MAX_PHOTOS = 3;
/** Pictures are gone after this. */
export const PHOTO_DAYS = 14;
/** Somebody who said "I'll look" has this long before others are asked again. */
export const LOOK_MINUTES = 15;

/** What makes sense to ask about this card, the most telling first. */
export function itemsFor(card: Pick<Card, "grader" | "cert_number" | "intent">): EyesItem[] {
  const buy: EyesItem[] = card.intent === "pc" ? [] : ["buy"];
  if (!card.grader) return ["corners", "centering", "surface", "lines", ...buy];
  return ["slab", ...(card.cert_number.trim() ? (["cert"] as const) : []), "centering", "corners", "surface", "lines", ...buy];
}

const isItem = (key: string): key is EyesItem => Object.hasOwn(ITEMS, key);
export const readItems = (text: string): EyesItem[] => text.split(",").filter(isItem);

export type Verdicts = Partial<Record<EyesItem, Verdict>>;
export function readVerdicts(text: string): Verdicts {
  const out: Verdicts = {};
  for (const part of text.split(",")) {
    const [key, verdict] = part.split(":");
    if (isItem(key) && Object.hasOwn(ITEMS[key].answers, verdict)) out[key] = verdict as Verdict;
  }
  return out;
}
export const writeVerdicts = (v: Verdicts): string => Object.entries(v).map(([k, a]) => `${k}:${a}`).join(",");

/** "corners, centering and the cert number": for a sentence. */
export function itemsText(items: readonly EyesItem[]): string {
  const words: Record<EyesItem, string> = {
    corners: "corners", centering: "centering", surface: "scratches", lines: "print lines", slab: "cracks in the slab", cert: "the cert number", buy: "whether you would buy it",
  };
  const w = items.map((i) => words[i]);
  return w.length < 2 ? w.join("") : `${w.slice(0, -1).join(", ")} and ${w[w.length - 1]}`;
}
