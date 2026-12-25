"use client";

import { useActionState, useMemo, useState, useTransition } from "react";
import type { FormState } from "@/app/cards/_lib/options";
import { TradeCardRow } from "@/app/trades/_components/TradeSide";
import { cx } from "@/components/cx";
import { plural } from "@/components/format";
import { Badge, Button, Input, Notice, SubmitButton } from "@/components/ui";
import type { LoopOption } from "@/lib/data";
import { cardSearchText, normalizeText } from "@/lib/db/text";

const PAGE = 30;

export interface OfferPickerProps {
  options: (LoopOption & { /** To tell two of the same apart. */ note?: string })[];
  max: number;
  action: (prev: FormState, form: FormData) => Promise<FormState>;
  /** The button, when it is not about three-way trades. `none`: nothing is ticked, and then there is nothing to send. */
  words?: { none: string; some: string[] };
  /** A card that is not in My cards yet: it goes there, and is ticked here. */
  add?: (line: string) => Promise<{ id?: number; error?: string }>;
}

/** Outside the form that sends the ticks: nothing else on the page changes. */
function AddOne({ add, open, onAdded }: { add: NonNullable<OfferPickerProps["add"]>; open: boolean; onAdded: (id: number) => void }) {
  const [line, setLine] = useState(""), [error, setError] = useState(""), [pending, start] = useTransition();
  const field = (
    <form
      className="space-y-3" data-add-one
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          let r: { id?: number; error?: string };
          try { r = await add(line); } catch { r = { error: "Could not reach ShowSwap, so that was not saved. Try again." }; }
          setError(r.error ?? "");
          if (r.id) { setLine(""); onAdded(r.id); }
        });
      }}
    >
      <Input label="Add a card" value={line} onChange={(e) => setLine(e.target.value)} maxLength={120} autoComplete="off" enterKeyHint="done" placeholder="Mewtwo Base Set 10/102 PSA 8" hint="Name, set, number and grade, as on the card. It goes in My cards and is ticked here." error={error || undefined} />
      <Button type="submit" variant="secondary" disabled={pending || !line.trim()}>{pending ? "Adding…" : "Add and tick it"}</Button>
    </form>
  );
  return open ? <div className="mt-5">{field}</div> : <details className="mt-3"><summary className="flex min-h-11 w-fit cursor-pointer items-center font-bold underline decoration-2 underline-offset-4">Not in My cards yet? Add one</summary>{field}</details>;
}
/** Your own cards, the ones that would do something here first. The first time those are ticked already, and not sent. */
export function OfferPicker({ options: given, max, action, words, add }: OfferPickerProps) {
  const [state, submit] = useActionState(action, {});
  /** Added just now: at the top, where they can be seen. */
  const [added, setAdded] = useState<number[]>([]), [none] = useState(given.length === 0);
  const options = useMemo(() => (added.length ? [...given].sort((a, b) => added.indexOf(b.id) - added.indexOf(a.id)) : given), [given, added]);
  const first = !options.some((o) => o.marked);
  const useful = (o: LoopOption) => !o.unavailable && (o.gets !== null || o.wanted > 0);
  const [on, setOn] = useState(() => new Set(options.filter((o) => (first ? useful(o) : o.marked)).slice(0, max).map((o) => o.id)));
  const [q, setQ] = useState("");
  const [shown, setShown] = useState(PAGE);
  const texts = useMemo(() => options.map((o) => cardSearchText({ ...o, cert_number: "" })), [options]);
  const tokens = normalizeText(q).split(" ").filter(Boolean);
  const found = tokens.length ? options.filter((_, i) => tokens.every((t) => texts[i].includes(` ${t}`))) : options;
  const toggle = (id: number) => setOn((was) => {
    const next = new Set(was);
    if (!next.delete(id)) next.add(id);
    return next;
  });

  return (
    <>
    {add && <AddOne add={add} open={none} onAdded={(id) => { setAdded([...added, id]); setOn((was) => (was.size < max ? new Set(was).add(id) : was)); setQ(""); }} />}
    {options.length > 0 && <form action={submit} className="mt-5">
      {[...on].map((id) => <input key={id} type="hidden" name="card" value={id} />)}
      {first && !words && on.size > 0 && <p className="mb-3 font-bold">Somebody here is looking for the ticked ones. Nothing is shared until you save.</p>}
      {options.length > 12 && (
        <Input aria-label="Search your cards" type="search" autoComplete="off" placeholder="Search your cards" value={q} onChange={(e) => { setQ(e.target.value); setShown(PAGE); }} onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} className="mb-3" />
      )}
      <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
        {found.slice(0, shown).map((o) => {
          const ticked = on.has(o.id);
          return (
            <li key={o.id}>
              <label className={cx("flex cursor-pointer items-center gap-3 px-4 py-3 has-focus-visible:outline-3 has-focus-visible:-outline-offset-3 has-focus-visible:outline-focus", ticked ? "bg-sunken" : "hover:bg-sunken", o.unavailable && "cursor-not-allowed opacity-70")}>
                <input type="checkbox" checked={ticked} disabled={(Boolean(o.unavailable) || on.size >= max) && !ticked} onChange={() => toggle(o.id)} className="size-6 shrink-0 accent-primary outline-none" />
                <span className="min-w-0 flex-1">
                  <TradeCardRow card={o} value={o.value} mine faded={Boolean(o.unavailable)}>
                    {o.note && <span className="block text-sm">{o.note}</span>}
                    {(o.unavailable || useful(o)) && (
                      <span className="mt-1 flex flex-wrap gap-1.5">
                        {o.unavailable ? <Badge tone="sold">{`This card ${o.unavailable}`}</Badge>
                          : o.gets !== null ? <Badge tone="sale">{`Could get you ${o.gets || "a card you want"}`}</Badge>
                          : <Badge tone="trade">{`${plural(o.wanted, "person", "people")} here ${o.wanted === 1 ? "wants" : "want"} it`}</Badge>}
                      </span>
                    )}
                  </TradeCardRow>
                </span>
              </label>
            </li>
          );
        })}
        {found.length === 0 && <li className="px-4 py-8 text-center text-muted">No card matches that.</li>}
      </ul>
      {found.length > shown && <Button variant="secondary" block className="mt-3" onClick={() => setShown(shown + PAGE)}>Show more ({plural(found.length - shown, "card")} left)</Button>}
      <div className="sticky bottom-[calc(var(--tabs-h)+env(safe-area-inset-bottom))] z-10 -mx-4 mt-4 border-t border-line bg-bg px-4 py-3 md:bottom-0">
        {state.error && <Notice tone="error" className="mb-3">{state.error}</Notice>}
        <SubmitButton size="lg" block pendingLabel="Saving…">{words ? (on.size ? words.some[Math.min(on.size, words.some.length) - 1].replace("#", String(on.size)) : words.none) : on.size ? `I’d trade ${on.size === 1 ? "this card" : `these ${on.size}`} here` : "Trade nothing at this show"}</SubmitButton>
      </div>
    </form>}
    </>
  );
}
