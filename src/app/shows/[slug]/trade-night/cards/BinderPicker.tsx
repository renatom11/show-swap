"use client";

import { useActionState, useMemo, useState } from "react";
import type { FormState } from "@/app/cards/_lib/options";
import { CardFace, type CardFaceData } from "@/components/CardFace";
import { cx } from "@/components/cx";
import { cardGradeLine, cardSetLine, plural } from "@/components/format";
import { Button, Input, Notice, SubmitButton } from "@/components/ui";
import { cardSearchText, normalizeText } from "@/lib/db/text";

const PAGE = 40;
export type BinderCard = CardFaceData & { id: number; condition: string; along: boolean; trade: boolean };

/** Your own cards, the ones that are along first. No values here: that is for the trade itself. */
export function BinderPicker({ cards, max, action }: { cards: BinderCard[]; max: number; action: (prev: FormState, form: FormData) => Promise<FormState> }) {
  const [state, submit] = useActionState(action, {});
  const [on, setOn] = useState(() => new Set(cards.filter((c) => c.along).map((c) => c.id)));
  const [q, setQ] = useState("");
  const [shown, setShown] = useState(PAGE);
  const texts = useMemo(() => cards.map((c) => cardSearchText({ ...c, cert_number: "" })), [cards]);
  const tokens = normalizeText(q).split(" ").filter(Boolean);
  const found = tokens.length ? cards.filter((_, i) => tokens.every((t) => texts[i].includes(` ${t}`))) : cards;
  const toggle = (id: number) => setOn((was) => {
    const next = new Set(was);
    if (!next.delete(id)) next.add(id);
    return next;
  });
  return (
    <form action={submit} className="mt-4">
      {[...on].map((id) => <input key={id} type="hidden" name="card" value={id} />)}
      <div className="mb-3 flex flex-wrap gap-3">
        <Button variant="secondary" size="sm" onClick={() => setOn(new Set(cards.filter((c) => c.trade).slice(0, max).map((c) => c.id)))}>All I marked for trade</Button>
        <Button variant="secondary" size="sm" onClick={() => setOn(new Set())}>None</Button>
      </div>
      {cards.length > 12 && <Input aria-label="Search your cards" type="search" autoComplete="off" placeholder="Search your cards" value={q} onChange={(e) => { setQ(e.target.value); setShown(PAGE); }} onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} className="mb-3" />}
      <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
        {found.slice(0, shown).map((c) => (
          <li key={c.id}>
            <label className={cx("flex cursor-pointer items-center gap-3 px-4 py-2.5 has-focus-visible:outline-3 has-focus-visible:-outline-offset-3 has-focus-visible:outline-focus", on.has(c.id) ? "bg-sunken" : "hover:bg-sunken")}>
              <input type="checkbox" checked={on.has(c.id)} disabled={on.size >= max && !on.has(c.id)} onChange={() => toggle(c.id)} className="size-6 shrink-0 accent-primary outline-none" />
              <span className="w-10 shrink-0"><CardFace card={c} compact /></span>
              <span className="min-w-0 flex-1 leading-snug">
                <span className="block font-bold wrap-anywhere">{c.name}</span>
                <span className="block text-sm text-muted wrap-anywhere">{[cardGradeLine(c), cardSetLine(c)].filter(Boolean).join(" · ")}</span>
              </span>
            </label>
          </li>
        ))}
        {found.length === 0 && <li className="px-4 py-8 text-center text-muted">No card matches that.</li>}
      </ul>
      {found.length > shown && <Button variant="secondary" block className="mt-3" onClick={() => setShown(shown + PAGE)}>Show more ({plural(found.length - shown, "card")} left)</Button>}
      <div className="sticky bottom-[calc(var(--tabs-h)+env(safe-area-inset-bottom))] z-10 -mx-4 mt-4 border-t border-line bg-bg px-4 py-3 md:bottom-0">
        {state.error && <Notice tone="error" className="mb-3">{state.error}</Notice>}
        <SubmitButton size="lg" block pendingLabel="Saving…">{on.size ? `Bring ${on.size === 1 ? "this card" : `these ${on.size}`}` : "Bring no cards"}</SubmitButton>
      </div>
    </form>
  );
}
