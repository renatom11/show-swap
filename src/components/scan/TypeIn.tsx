"use client";

import { useId, useState, type ReactNode } from "react";
import { cardGradeLine, cardSetName } from "@/components/format";
import { LEAST_TYPED, matchTyped, normCert, type HasCert } from "@/lib/scan/cert";
import type { Card } from "@/lib/types";

const SHOWN = 6;
type Slab = HasCert & Pick<Card, "name" | "set_name" | "year" | "variant" | "grade" | "condition">;

export interface TypeInProps<T extends Slab> {
  cards: readonly T[];
  keyOf: (card: T) => number;
  onPick: (card: T) => void;
  /** Whose cards these are: "your cards". */
  whose: string;
  /** Nothing matches, and it is long enough to be a whole number. */
  none?: (typed: string) => ReactNode;
  /** A word more about one of the results. */
  note?: (card: T) => string;
}

/** The way in without a camera: the last digits on the label, compared with what is already on the phone. */
export function TypeIn<T extends Slab>({ cards, keyOf, onPick, whose, none, note }: TypeInProps<T>) {
  const id = useId();
  const [typed, setTyped] = useState("");
  const digits = typed.replace(/[^A-Za-z0-9]/g, "");
  const found = matchTyped(cards, typed);
  const pick = (card: T) => { setTyped(""); onPick(card); };
  return (
    <form role="search" onSubmit={(e) => { e.preventDefault(); if (found.length === 1) pick(found[0]); }} className="mt-3">
      <label htmlFor={id} className="mb-1 block text-sm font-bold">Or type the last 4 digits of the cert number</label>
      <input
        id={id} value={typed} onChange={(e) => setTyped(e.target.value)} inputMode="numeric" autoComplete="off" enterKeyHint="go" maxLength={24} placeholder="3456"
        className="type-number h-13 w-full rounded-lg border-2 border-line-strong bg-surface px-3 text-xl tracking-wider text-ink placeholder:text-muted hover:border-ink"
      />
      <div aria-live="polite">
        {digits.length >= LEAST_TYPED && (found.length > 0 ? (
          <ul className="mt-2 divide-y divide-line overflow-hidden rounded-xl border-2 border-line-strong bg-surface">
            {found.slice(0, SHOWN).map((c) => (
              <li key={keyOf(c)}>
                <button type="button" onClick={() => pick(c)} className="flex min-h-14 w-full items-center justify-between gap-3 px-3 py-2 text-left -outline-offset-3 hover:bg-sunken">
                  <span className="min-w-0 leading-tight">
                    <b className="wrap-anywhere">{c.name}</b> <span className="type-number text-muted">{cardGradeLine(c)}</span>
                    <span className="block text-sm text-muted wrap-anywhere">{[cardSetName(c), c.variant, note?.(c)].filter(Boolean).join(" · ")}</span>
                  </span>
                  <span className="type-number shrink-0">{c.cert}</span>
                </button>
              </li>
            ))}
            {found.length > SHOWN && <li className="px-3 py-2 text-sm text-muted">{found.length - SHOWN} more. Type another digit.</li>}
          </ul>
        ) : (
          <div className="mt-2 rounded-xl border-2 border-dashed border-line-strong px-3 py-3">
            <p>None of {whose} has a cert number that ends in <b className="type-number">{digits}</b>.</p>
            {normCert(digits).length >= 6 && none?.(typed)}
          </div>
        ))}
      </div>
    </form>
  );
}
