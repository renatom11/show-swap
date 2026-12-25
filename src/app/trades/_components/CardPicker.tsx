"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { cx } from "@/components/cx";
import { plural } from "@/components/format";
import type { MarketValueData } from "@/components/MarketValue";
import { Badge, Button, Input } from "@/components/ui";
import type { TradeOption } from "@/lib/data";
import { cardSearchText, normalizeText } from "@/lib/db/text";
import { TradeCardRow } from "./TradeSide";

export type PickerCard = TradeOption & { value: MarketValueData | null };

const PAGE = 40;

/** Same rules as the site's search: words match from their start, numbers match whole. */
function matches(text: string, tokens: string[]): boolean {
  return tokens.every((t) => text.includes(/^\d+(\.\d+)?$/.test(t) ? ` ${t} ` : ` ${t}`));
}

export interface CardPickerProps {
  title: string;
  cards: PickerCard[];
  selected: number[];
  max: number;
  onToggle: (id: number) => void;
  onClose: () => void;
  /** Said under the title, for example why a card is not in the list. */
  hint?: string;
  /** The cards are theirs who picks. */
  mine?: boolean;
}
/**
 * A sheet with one big row per card. On a phone the search box and Done sit at the bottom, under the thumb, and a short
 * list of results rests right above them so the keyboard does not cover it. With large text (fewer than 19rem on a line) only these two stay
 * put: the title scrolls away with the cards, the search box has a line of its own, and a card's picture stands under its box to tick.
 */
export function CardPicker({ title, cards, selected, max, onToggle, onClose, hint, mine }: CardPickerProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [q, setQ] = useState("");
  const [shown, setShown] = useState(PAGE);
  const texts = useMemo(() => cards.map((c) => cardSearchText(c)), [cards]);
  const tokens = normalizeText(q).split(" ").filter(Boolean);
  const found = tokens.length ? cards.filter((_, i) => matches(texts[i], tokens)) : cards;
  const full = selected.length >= max;

  useEffect(() => {
    const el = dialog.current;
    if (el && !el.open) el.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-label={title}
      onClose={onClose}
      onClick={(e) => { if (e.target === e.currentTarget) dialog.current?.close(); }}
      className="m-0 mt-auto max-h-none w-full max-w-none @container/pick overflow-hidden rounded-t-2xl bg-surface text-ink backdrop:bg-black/60 md:m-auto md:max-w-xl md:rounded-2xl"
    >
      <div className="flex h-[92dvh] flex-col md:h-[80dvh] @max-[19rem]/pick:h-[98dvh] @max-[19rem]/pick:overflow-y-auto @max-[19rem]/pick:overscroll-contain @max-[19rem]/pick:scroll-pb-60">
        <header className="flex items-start justify-between gap-3 border-b border-line px-4 py-3 @max-[19rem]/pick:py-2">
          <div className="min-w-0">
            <h2 className="type-title text-xl">{title}</h2>
            {hint && <p className="text-sm text-muted">{hint}</p>}
          </div>
          <p className="type-number shrink-0 pt-0.5 text-lg @max-[19rem]/pick:sr-only" aria-live="polite">{selected.length} picked</p>
        </header>
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain @max-[19rem]/pick:shrink-0 @max-[19rem]/pick:basis-auto @max-[19rem]/pick:overflow-visible">
          <ul className="mt-auto divide-y divide-line md:mt-0">
            {found.slice(0, shown).map((c) => {
              const on = selected.includes(c.id);
              return (
                <li key={c.id}>
                  <label className={cx("relative flex cursor-pointer items-center gap-3 px-4 py-3 @max-[19rem]/pick:items-start @max-[19rem]/pick:py-2 has-focus-visible:outline-3 has-focus-visible:-outline-offset-3 has-focus-visible:outline-focus", on ? "bg-sale-bg text-sale-fg" : "hover:bg-sunken", c.unavailable && "cursor-not-allowed opacity-70")}>
                    <input
                      type="checkbox"
                      checked={on}
                      disabled={!!c.unavailable || (full && !on)}
                      onChange={() => onToggle(c.id)}
                      className="size-6 shrink-0 accent-primary outline-none"
                    />
                    <span className="min-w-0 flex-1">
                      <TradeCardRow card={c} value={c.value} mine={mine} faded={!!c.unavailable}>
                        {(c.unavailable || c.tag) && (
                          <span className="mt-1 block"><Badge tone={c.unavailable ? "sold" : "neutral"}>{c.unavailable ? `This card ${c.unavailable}` : c.tag}</Badge></span>
                        )}
                      </TradeCardRow>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
          {found.length === 0 && <p className="px-4 py-8 text-center text-muted">{cards.length ? "No card matches that." : "There are no cards to pick here."}</p>}
          {found.length > shown && (
            <div className="p-4"><Button variant="secondary" block onClick={() => setShown(shown + PAGE)}>Show more ({plural(found.length - shown, "card")} left)</Button></div>
          )}
        </div>
        <footer className="space-y-2 border-t border-line bg-surface px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] @max-[19rem]/pick:sticky @max-[19rem]/pick:bottom-0 @max-[19rem]/pick:pt-2">
          {full && <p className="text-sm font-semibold">That is the most one side can have: {max} cards.</p>}
          <div className="flex items-end gap-2 @max-[19rem]/pick:flex-wrap @max-[19rem]/pick:items-center">
            {cards.length > 6 && (
              <Input
                aria-label="Search these cards"
                type="search"
                enterKeyHint="done"
                autoComplete="off"
                placeholder="Search name, set, grade"
                value={q}
                onChange={(e) => { setQ(e.target.value); setShown(PAGE); }}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } }}
                className="flex-1 @max-[19rem]/pick:basis-full @max-[19rem]/pick:[&_input]:h-9 @max-[19rem]/pick:[&_input]:px-2"
              />
            )}
            <p aria-hidden="true" className="type-number hidden min-w-0 flex-1 text-lg @max-[19rem]/pick:block">{selected.length} picked</p>
            <Button onClick={() => dialog.current?.close()} className={cx("@max-[19rem]/pick:h-9 @max-[19rem]/pick:min-h-0", cards.length <= 6 && "w-full @max-[19rem]/pick:w-auto")}>Done</Button>
          </div>
        </footer>
      </div>
    </dialog>
  );
}
