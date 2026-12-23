// How a card without a photo is drawn, worked out from its details: CardFace draws it on a page, src/lib/post-art in a picture.
import type { Card } from "@/lib/types";

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

// First match wins, so specific names come before general ones.
const HUES: Array<[RegExp, number]> = [
  [/pok[eé]mon/i, 25],
  [/basketball|nba/i, 48],
  [/baseball|mlb/i, 262],
  [/football|nfl/i, 145],
  [/hockey|nhl/i, 225],
  [/soccer|futbol/i, 165],
  [/magic|mtg/i, 300],
  [/yu-?gi/i, 75],
  [/one ?piece/i, 8],
  [/lorcana/i, 285],
];
function categoryHue(category: string): number {
  return HUES.find(([re]) => re.test(category))?.[1] ?? hash(category.toLowerCase()) % 360;
}

const FOIL = /holo|foil|refractor|prizm|silver|gold|rainbow|chrome|shiny|1st/i;
export const GRADERS: Record<string, string> = { PSA: "#c01f2e", BGS: "#8a7434", CGC: "#1d5fb0", SGC: "#14201b" };

export function monogram(name: string): string {
  const words = name.replace(/[^\p{L}\p{N}\s]/gu, "").split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0].slice(0, 2);
  return (words[0][0] + words[1][0]).toUpperCase();
}

/** Lightness, chroma, hue: what oklch() takes. */
export type Lch = readonly [number, number, number];
export interface FaceLook { dark: Lch; mid: Lch; light: Lch; border: string; pattern: number; foil: boolean }
export const FACE_PATTERNS = 6;

export function faceLook(card: Pick<Card, "name" | "set_name" | "card_number" | "category" | "variant">): FaceLook {
  const h = hash(`${card.name}|${card.set_name}|${card.card_number}`);
  const hue = categoryHue(card.category || card.set_name);
  // Drift the hue and lightness per card so a page of one category still has range.
  const drift = hue + (h % 57) - 28;
  const depth = 0.4 + ((h >>> 8) % 12) / 100;
  return {
    dark: [0.27, 0.075, hue], mid: [depth, 0.13, drift], light: [depth + 0.26, 0.15, drift + 28],
    border: /pok[eé]mon/i.test(card.category) ? "#f2cf45" : "#f5f5ef", pattern: (h >>> 13) % FACE_PATTERNS, foil: FOIL.test(card.variant),
  };
}
