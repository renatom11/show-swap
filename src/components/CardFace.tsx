import type { CSSProperties } from "react";
import { CardPhoto } from "@/components/CardPhoto";
import { cx } from "@/components/cx";
import { cardSetName } from "@/components/format";
import { GRADERS, faceLook, monogram, type Lch } from "@/lib/card-face";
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

const W = "rgb(255 255 255 / 0.17)";
const PATTERNS: Array<{ image: string; size?: string }> = [
  { image: `repeating-conic-gradient(from 5deg at 50% 60%, ${W} 0 9deg, transparent 9deg 18deg)` },
  { image: `radial-gradient(circle, rgb(255 255 255 / 0.26) 27%, transparent 30%)`, size: "9cqw 9cqw" },
  { image: `repeating-linear-gradient(122deg, ${W} 0 7cqw, transparent 7cqw 15cqw)` },
  { image: `repeating-radial-gradient(circle at 50% 50%, ${W} 0 5cqw, transparent 5cqw 11cqw)` },
  { image: `repeating-linear-gradient(45deg, ${W} 0 1.4cqw, transparent 1.4cqw 11cqw), repeating-linear-gradient(-45deg, ${W} 0 1.4cqw, transparent 1.4cqw 11cqw)` },
  { image: `linear-gradient(155deg, ${W} 34%, transparent 34.5% 58%, ${W} 58.5%)` },
];

function Printed({ card, compact }: { card: CardFaceData; compact?: boolean }) {
  const look = faceLook(card);
  const pattern = PATTERNS[look.pattern];
  const oklch = ([l, c, h]: Lch) => `oklch(${l} ${c} ${h})`;
  const style = {
    "--face-dark": oklch(look.dark),
    "--face-mid": oklch(look.mid),
    "--face-light": oklch(look.light),
    "--face-border": look.border,
    "--face-pattern": pattern.image,
    "--face-pattern-size": pattern.size,
  } as CSSProperties;
  const number = card.card_number.replace(/^#/, "");
  return (
    <div className="face" style={style}>
      <div className="face-inner">
        {!compact && <div className="face-name type-number"><span>{card.name}</span></div>}
        <div className={cx("face-art", look.foil && "face-foil")}>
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
  // A picture of the card as printed, and not of this slab: it goes in the slab, or the grade would be covered up.
  const stock = photo !== null && /^https:\/\/[^/]*\b(tcgdex\.net|tcgplayer\.com)\//.test(photo);
  return (
    <div className={cx("face-box", className)} aria-hidden="true">
      <div className="face-stage">
        {card.grader ? (
          <div className="slab" style={{ "--grader": GRADERS[card.grader.toUpperCase()] } as CSSProperties}>
            <div className="slab-label type-number">
              <span>{card.grader}</span>
              <b>{card.grade === "Authentic" ? "Auth" : card.grade}</b>
            </div>
            {stock ? (
              <div className="relative">
                <Printed card={card} compact={compact} />
                <CardPhoto key={photo} src={photo} />
              </div>
            ) : <Printed card={card} compact={compact} />}
          </div>
        ) : (
          <div className="face-raw">
            <Printed card={card} compact={compact} />
          </div>
        )}
      </div>
      {photo && !(stock && card.grader) && <CardPhoto key={photo} src={photo} />}
    </div>
  );
}
