import type { ReactNode } from "react";
import { cx } from "@/components/cx";
import { cardGradeLine, cardSetLine } from "@/components/format";
import type { Card } from "@/lib/types";

export interface PlacardProps {
  card: Pick<Card, "name" | "year" | "set_name" | "card_number" | "variant" | "grader" | "grade" | "condition">;
  /** The owner's words. */
  story: string;
  owner: string;
  number?: number;
  /** Heading level for the card's name. */
  as?: "h1" | "h2" | "h3" | "p";
  size?: "sm" | "lg";
  className?: string;
  children?: ReactNode;
}
/** The label on the wall beside an exhibit: what it is, what its owner says about it, whose it is. */
export function Placard({ card, story, owner, number, as: Name = "h2", size = "sm", className, children }: PlacardProps) {
  const lg = size === "lg";
  const what = [cardSetLine(card), cardGradeLine(card)].filter(Boolean).join(" · ");
  return (
    <div className={cx("placard rounded-sm", lg ? "p-5 md:p-7" : "p-4", className)}>
      {number !== undefined && <p className="type-number text-sm tracking-wide text-[#6b6349]">Exhibit {number}</p>}
      <Name className={cx("wrap-anywhere", lg ? "type-display text-heading md:text-4xl" : "type-title text-lg")}>{card.name}</Name>
      {what && <p className={cx("mt-1 text-[#55503d] wrap-anywhere", lg ? "text-base" : "text-sm")}>{what}</p>}
      {story && (
        <blockquote className={cx("border-l-4 border-[#d8b54a] pl-3 leading-snug wrap-anywhere", lg ? "mt-5 text-xl font-semibold md:text-2xl md:leading-snug" : "mt-3 font-semibold")}>
          “{story}”
        </blockquote>
      )}
      <p className={cx("text-sm text-[#55503d]", lg ? "mt-5" : "mt-3")}>From the collection of <b className="text-[#1b1f1c]">{owner}</b></p>
      {children}
    </div>
  );
}
