import { cx } from "@/components/cx";
import { betweenWords } from "@/lib/boxes/plan";
import type { Place } from "@/lib/boxes/types";

/** Where one card is, for the vendor only: the box and row first, large enough to read at arm's length, then what the fingers look for. */
export function PlaceText({ place: p, big, className }: { place: Place; big?: boolean; className?: string }) {
  const between = betweenWords(p, p.aside);
  // With the card in your hand it is no news that it is one of 57.
  const say = p.aside && p.sort === "none" ? "" : p.say;
  return (
    <div className={cx("min-w-0 leading-snug wrap-anywhere", className)} data-place>
      {p.aside && <p className="text-sm font-bold">Kept aside, not in the box. It goes back here:</p>}
      <p className={big ? "type-title text-xl leading-tight" : "font-bold"}>{p.name}{say && <>: {say.charAt(0).toLowerCase()}{say.slice(1)}</>}</p>
      {(p.part || between) && <p className={big ? "mt-0.5 text-lg leading-snug" : undefined}>{p.part}{p.part && between && ", "}{between && (p.part ? between : between.charAt(0).toUpperCase() + between.slice(1))}</p>}
      {between !== "" && p.among > 1 && <p className="text-sm text-muted">One of {p.among.toLocaleString("en-US")} cards in that spot.</p>}
      {p.doubt && <p className="text-sm text-muted">{p.doubt}</p>}
      {p.shaky && <p className="text-sm font-bold text-reserved-fg">This box may be out of order.</p>}
    </div>
  );
}
