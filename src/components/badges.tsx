import { Badge, type BadgeTone } from "@/components/ui/Badge";
import type { CardLocation, Intent, ShowCardStatus } from "@/lib/types";

const INTENT: Record<Intent, { tone: BadgeTone; text: string }> = {
  for_sale: { tone: "sale", text: "For sale" },
  for_trade: { tone: "trade", text: "For trade" },
  sale_or_trade: { tone: "both", text: "Sale or trade" },
  pc: { tone: "pc", text: "PC: not for sale, ask to see" },
};
export interface IntentBadgeProps {
  intent: Intent;
  className?: string;
}
export function IntentBadge({ intent, className }: IntentBadgeProps) {
  return <Badge tone={INTENT[intent].tone} className={className}>{INTENT[intent].text}</Badge>;
}

export const LOCATION_SHORT: Record<CardLocation, string> = {
  on_floor: "At the table",
  behind_case: "Behind the case",
  off_site: "Not at the show",
};
export interface LocationBadgeProps {
  location: CardLocation;
  className?: string;
}
/** The dot fills up the closer the card is to your hands, so it reads without color. */
export function LocationBadge({ location, className }: LocationBadgeProps) {
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs leading-4 font-bold ${className ?? ""}`}>
      <LocationDot location={location} />
      {LOCATION_SHORT[location]}
    </span>
  );
}
export function LocationDot({ location, className = "size-3" }: LocationBadgeProps) {
  return (
    <svg viewBox="0 0 12 12" className={`${className} shrink-0`} aria-hidden="true">
      <circle cx="6" cy="6" r="4.75" fill={location === "on_floor" ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.75" />
      {location === "behind_case" && <path d="M6 1.25a4.75 4.75 0 0 0 0 9.5z" fill="currentColor" />}
    </svg>
  );
}

const STATUS: Record<ShowCardStatus, { tone: BadgeTone; text: string }> = {
  available: { tone: "neutral", text: "Available" },
  reserved: { tone: "reserved", text: "On hold" },
  sold: { tone: "sold", text: "Sold" },
  traded: { tone: "sold", text: "Traded" },
};
export const isHeldFor = (status: ShowCardStatus, mine: "held" | "asked" | undefined): boolean => mine === "held" && status === "reserved";
export const ASKED = "You asked, no answer yet";
export interface StatusBadgeProps {
  /** What whoever reads it has asked for on this card (myHolds in @/lib/data). Nobody else is told. */
  mine?: "held" | "asked";
  status: ShowCardStatus;
  className?: string;
}
export function StatusBadge({ status, className, mine }: StatusBadgeProps) {
  if (isHeldFor(status, mine)) return <Badge tone="sale" className={className} icon={<span aria-hidden="true">✓</span>}>Held for you</Badge>;
  return <Badge tone={STATUS[status].tone} className={className}>{STATUS[status].text}</Badge>;
}
