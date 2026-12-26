import type { ReactNode } from "react";
import { BoothTag } from "@/components/BoothTag";
import { cardGradeLine } from "@/components/format";
import type { BadgeTone } from "@/components/ui";
import type { ReservationView } from "@/lib/data";
import { noAnswer, reservationState } from "../_lib/state";

/** Yes and no differ by a sign too, not by colour alone. */
const SIGN: Partial<Record<BadgeTone, string>> = { sale: "✓", trade: "✓", sold: "✕" };

/** Several cards that somebody asked one table for in one go, for that person: what became of each in a few lines, and the holds themselves (`children`) one tap away. */
export function AskedTogether({ holds, open, children }: { holds: readonly ReservationView[]; /** Something in there is for them to do. */ open?: boolean; children: ReactNode }) {
  const [first] = holds, states = [...Map.groupBy(holds, (r) => reservationState(r, "requester").label)], [[only]] = states;
  // Two of one name are told apart.
  const nameOf = (r: ReservationView) => [r.name, holds.some((o) => o !== r && o.name === r.name) && (cardGradeLine(r) || r.card_number)].filter(Boolean).join(" ");
  return (
    <details open={open || undefined} className="group rounded-xl border-2 border-line-strong bg-surface" data-asked-together>
      <summary className="flex cursor-pointer list-none items-start gap-3 p-3 -outline-offset-3 md:p-4 [&::-webkit-details-marker]:hidden">
        <span className="flex min-w-0 flex-1 flex-wrap items-start gap-3">
          <span className="flex flex-col items-start gap-1"><BoothTag booth={first.booth} was={first.was_at} /></span>
          <span className="min-w-0 flex-1 basis-40 leading-snug">
            <b className="type-title block text-lg wrap-anywhere">{holds.length} cards{states.length === 1 && `, ${only.charAt(0).toLowerCase()}${only.slice(1)}`}</b>
            <span className="block text-sm text-muted wrap-anywhere">{first.vendor_name}, {first.show_name}</span>
            {states.map(([label, rows]) => {
              const sign = SIGN[reservationState(rows[0], "requester").tone];
              return (
                <span key={label} className="mt-1.5 block wrap-anywhere" data-state={label}>
                  {states.length > 1 && <b>{sign && <span aria-hidden="true">{sign} </span>}{label}: </b>}{rows.map(nameOf).join(", ")}
                </span>
              );
            })}
            {holds.some((r) => r.status === "pending") && states.length === 1 && <span className="mt-1.5 block text-sm">Not kept for you yet. {noAnswer(first)}</span>}
            <span className="mt-1.5 block font-bold underline decoration-2 underline-offset-4 group-open:hidden">See each card</span>
          </span>
        </span>
        <span aria-hidden="true" className="text-xl leading-none group-open:rotate-180">⌄</span>
      </summary>
      <div className="p-3 pt-0 md:p-4 md:pt-0">{children}</div>
    </details>
  );
}
