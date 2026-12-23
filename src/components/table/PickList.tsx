"use client";

import { useState } from "react";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import { showTableAction } from "@/app/shows/[slug]/vendors/[showVendorId]/table/actions";
import { TradeCardRow } from "@/app/trades/_components/TradeSide";
import { cx } from "@/components/cx";
import { plural } from "@/components/format";
import { SubmitButton } from "@/components/ui";
import type { TalkCard } from "@/lib/data";

const keyOf = (c: TalkCard) => (c.show_card_id === null ? `bag:${c.card_id}` : `booth:${c.show_card_id}`);

/** Before anything is shown: every card with the very words the vendor will read, each with its own tick. */
export function PickList({ showVendorId, vendorName, sides, off }: {
  showVendorId: number; vendorName: string; sides: { title: string; cards: TalkCard[] }[];
  /** Left unticked: what they had taken out of the list they are showing now. */
  off: string[];
}) {
  const all = sides.flatMap((s) => s.cards).map(keyOf);
  const [out, setOut] = useState<string[]>(off);
  const on = all.filter((k) => !out.includes(k)).length;
  return (
    <ActionForm action={showTableAction.bind(null, showVendorId)}>
      <div className="grid items-start gap-4 md:grid-cols-2">
        {sides.filter((s) => s.cards.length > 0).map((s) => (
          <fieldset key={s.title} className="min-w-0 overflow-hidden rounded-xl border border-line bg-surface">
            <legend className="sr-only">{s.title}</legend>
            <p aria-hidden="true" className="type-title border-b border-line px-4 py-3 text-lg">{s.title}</p>
            <ul className="divide-y divide-line">
              {s.cards.map((c) => {
                const key = keyOf(c);
                const ticked = !out.includes(key);
                return (
                  <li key={key}>
                    <label className="flex cursor-pointer items-start gap-3 px-4 py-3 has-focus-visible:outline-3 has-focus-visible:-outline-offset-3 has-focus-visible:outline-focus">
                      <input
                        type="checkbox" name={c.show_card_id === null ? "bag" : "booth"} value={c.show_card_id ?? c.card_id} checked={ticked}
                        onChange={() => setOut(ticked ? [...out, key] : out.filter((k) => k !== key))} className="mt-2 size-6 shrink-0 accent-primary outline-none"
                      />
                      <span className={cx("min-w-0 flex-1", !ticked && "opacity-55")}>
                        <TradeCardRow card={c} value={c.value}><span className="mt-1 block text-sm font-semibold">{ticked ? `“${c.tells}”` : "Not shown"}</span></TradeCardRow>
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </fieldset>
        ))}
      </div>
      <div className="sticky bottom-[calc(var(--tabs-h)+env(safe-area-inset-bottom))] z-10 -mx-4 mt-4 border-t border-line bg-bg px-4 py-3 md:bottom-0 md:mx-0 md:px-0">
        <SubmitButton block pendingLabel="Showing…">
          {on === 0 ? "Tick a card to show it" : `Show ${vendorName} ${on === all.length && on > 1 ? `these ${on} cards` : plural(on, "card")}`}
        </SubmitButton>
      </div>
    </ActionForm>
  );
}
