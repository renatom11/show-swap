import type { CSSProperties } from "react";
import { CardPhoto } from "@/components/CardPhoto";
import { cx } from "@/components/cx";
import { cardSetName } from "@/components/format";
import { photoSrc } from "@/lib/photo-hosts";
import type { Card } from "@/lib/types";

export type CardFaceData = Pick<
  Card,
  "name" | "set_name" | "card_number" | "year" | "variant" | "grader" | "grade" | "category" | "image_url"
>;
export interface CardFaceProps {
  card: CardFaceData;
  /** Leaves the small print off, for thumbnails under about 80px. */
  compact?: boolean;
  className?: string;
}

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

const W = "rgb(255 255 255 / 0.17)";
const PATTERNS: Array<{ image: string; size?: string }> = [
  { image: `repeating-conic-gradient(from 5deg at 50% 60%, ${W} 0 9deg, transparent 9deg 18deg)` },
  { image: `radial-gradient(circle, rgb(255 255 255 / 0.26) 27%, transparent 30%)`, size: "9cqw 9cqw" },
  { image: `repeating-linear-gradient(122deg, ${W} 0 7cqw, transparent 7cqw 15cqw)` },
  { image: `repeating-radial-gradient(circle at 50% 50%, ${W} 0 5cqw, transparent 5cqw 11cqw)` },
  { image: `repeating-linear-gradient(45deg, ${W} 0 1.4cqw, transparent 1.4cqw 11cqw), repeating-linear-gradient(-45deg, ${W} 0 1.4cqw, transparent 1.4cqw 11cqw)` },
  { image: `linear-gradient(155deg, ${W} 34%, transparent 34.5% 58%, ${W} 58.5%)` },
];

const FOIL = /holo|foil|refractor|prizm|silver|gold|rainbow|chrome|shiny|1st/i;
const GRADERS: Record<string, string> = { PSA: "#c01f2e", BGS: "#8a7434", CGC: "#1d5fb0", SGC: "#14201b" };

function monogram(name: string): string {
  const words = name.replace(/[^\p{L}\p{N}\s]/gu, "").split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0].slice(0, 2);
  return (words[0][0] + words[1][0]).toUpperCase();
}

function Printed({ card, compact }: { card: CardFaceData; compact?: boolean }) {
  const h = hash(`${card.name}|${card.set_name}|${card.card_number}`);
  const hue = categoryHue(card.category || card.set_name);
  // Drift the hue and lightness per card so a page of one category still has range.
  const drift = hue + (h % 57) - 28;
  const depth = 0.4 + ((h >>> 8) % 12) / 100;
  const pattern = PATTERNS[(h >>> 13) % PATTERNS.length];
  const style = {
    "--face-dark": `oklch(0.27 0.075 ${hue})`,
    "--face-mid": `oklch(${depth} 0.13 ${drift})`,
    "--face-light": `oklch(${depth + 0.26} 0.15 ${drift + 28})`,
    "--face-border": /pok[eé]mon/i.test(card.category) ? "#f2cf45" : "#f5f5ef",
    "--face-pattern": pattern.image,
    "--face-pattern-size": pattern.size,
  } as CSSProperties;
  const number = card.card_number.replace(/^#/, "");
  return (
    <div className="face" style={style}>
      <div className="face-inner">
        {!compact && <div className="face-name type-number"><span>{card.name}</span></div>}
        <div className={cx("face-art", FOIL.test(card.variant) && "face-foil")}>
          <span className="face-mono">{monogram(card.name)}</span>
        </div>
        {!compact && (
          <div className="face-foot">
            <span className="line-clamp-2 min-w-0">{cardSetName(card)}</span>
            {number && <span className="type-number shrink-0">{number}</span>}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * The card itself at 5:7: its photo, or a face printed from its details (in a slab when graded).
 * Decorative: always put the card's name in text beside it.
 */
export function CardFace({ card, compact, className }: CardFaceProps) {
  const photo = photoSrc(card.image_url);
  return (
    <div className={cx("face-box", className)} aria-hidden="true">
      <div className="face-stage">
        {card.grader ? (
          <div className="slab" style={{ "--grader": GRADERS[card.grader.toUpperCase()] } as CSSProperties}>
            <div className="slab-label type-number">
              <span>{card.grader}</span>
              <b>{card.grade}</b>
            </div>
            <Printed card={card} compact={compact} />
          </div>
        ) : (
          <div className="face-raw">
            <Printed card={card} compact={compact} />
          </div>
        )}
      </div>
      {photo && <CardPhoto key={photo} src={photo} />}
    </div>
  );
}
