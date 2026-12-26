"use client";

import { SameDay } from "@/components/SameDay";
import Link from "@/components/Link";
import { useEffect, useRef, useState, useTransition } from "react";
import { CardRow } from "@/components/CardTile";
import { cx } from "@/components/cx";
import { plural } from "@/components/format";
import type { MarketValueData } from "@/components/MarketValue";
import { Got, dropSale } from "@/components/told/Got";
import { PaidHere } from "@/components/told/PaidHere";
import { Button, Input, Notice, Panel, Select } from "@/components/ui";
import type { BackMark, BoughtWhere, NoValue, Promised, Went } from "@/lib/data";
import type { Card } from "@/lib/types";
import { bulkAddToList, bulkAddToShow, bulkDelete, bulkIntent, goneAction, lookAgainAction, looksRightAction, oneFewerAction, putBackAction, quickEditCard } from "../actions";
import { sellPickedAction } from "@/app/shows/[slug]/sell/actions";
import { MissingForValue } from "./MissingForValue";
import { HowMany } from "./HowMany";
import { SoldIt, UndoSold } from "./SoldIt";
import { promisedMark, promisedWords, wentWords } from "../_lib/went";
import { INTENT_OPTIONS, LOCATION_OPTIONS, MAX_COUNT, type ActionResult } from "../_lib/options";

export type CollectionCard = Pick<
  Card,
  | "id" | "name" | "category" | "set_name" | "card_number" | "year" | "variant" | "condition" | "grader" | "grade"
  | "cert_number" | "quantity" | "image_url" | "notes" | "intent"
> & { /** Where they bought it at a show. */ bought?: BoughtWhere; /** Somebody says that it was given back (src/lib/data/given-back.ts). */ back?: BackMark; sourceLabel: string; /** Why buyers do not read the note as it is. */ noteOff?: string; /** What their file says about it, which only they see. */ fileNote?: string; /** Where their file says it lies, "Bin 12". */ place?: string; /** Looked at after an import: the show whose case it lies in, and what the file said that nobody could read. */ at?: string; unread?: string; /** Sold or traded, it or some of its copies. */ went?: Went; /** In an agreed trade. */ promised?: Promised; /** No value yet: what is missing to find one, null for nothing. */ gap?: NoValue["gap"]; looked?: NoValue["looked"] };

export interface CollectionListProps {
  /** Whose cards. */
  who: number;
  /** Shows that are open today, by slug. */
  open: readonly string[];
  cards: CollectionCard[];
  /** Every card of this view, for "Select all" past the page. `more`: there are more than can be picked at once. */
  all?: number[]; more?: boolean;
  /** These are the ones that "Looks right" is about. */
  look?: boolean;
  /** Headline market value per card id, loaded once by the page. */
  values: Record<number, MarketValueData | null>;
  lists: { id: number; name: string }[];
  /** Shows the vendor is registered for that have not ended. */
  shows: { id: number; name: string }[];
  /** The show they are at, with cards in a bag and not in a case. */
  sellAt?: { id: number; name: string } | null;
}

type Mode = "intent" | "list" | "show" | "delete" | null;

export function CollectionList({ who, open, cards, all, more, look, values, lists, shows, sellAt }: CollectionListProps) {
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [editing, setEditing] = useState<number | null>(null);
  const [mode, setMode] = useState<Mode>(null);
  const [result, setResult] = useState<ActionResult | null>(null);
  const [ask, setAsk] = useState<{ question: string; left: string; n: number; ids: number[] } | null>(null);
  const [pending, start] = useTransition();
  const [listChoice, setListChoice] = useState(lists[0] ? String(lists[0].id) : "new");
  const [listName, setListName] = useState("");
  const [showChoice, setShowChoice] = useState(shows[0] ? String(shows[0].id) : "");
  const [location, setLocation] = useState("on_floor");

  // The whole list went, and the page is short now: Undo is where they look.
  const told = useRef<HTMLDivElement>(null), bare = cards.length === 0;
  useEffect(() => { if (result && bare) told.current?.scrollIntoView({ block: "center" }); }, [result, bare]);

  // Cards that left the page (filter, delete) drop out of the selection.
  const ids = all ?? cards.map((c) => c.id), selected = ids.filter((id) => picked.has(id));
  const allPicked = selected.length === ids.length && ids.length > 0;

  // A question that is open is about what was ticked then.
  const pick = (next: Set<number>) => { setPicked(next); setAsk(null); };
  const toggle = (id: number) => {
    const next = new Set(picked);
    if (!next.delete(id)) next.add(id);
    pick(next);
  };

  const gone = (ids: number[], sure = false) => run(async () => {
    const { ask, ...r } = await goneAction(ids, sure);
    setAsk(ask ? { ...ask, ids } : null);
    return ask ? null : r;
  });
  const run = (fn: () => Promise<ActionResult | null>) =>
    start(async () => {
      let r: ActionResult | null;
      try {
        r = await fn();
      } catch {
        r = { ok: false, message: "Could not reach ShowSwap. Check your connection and try again." };
      }
      setResult(r);
      if (r?.ok) {
        setPicked(new Set());
        setMode(null);
        setListName("");
      }
    });

  return (
    <div>
      {cards.length > 0 && <Panel
        padded={false}
        title={
          <label className="flex min-h-11 cursor-pointer items-center gap-3 text-base">
            <input
              type="checkbox" className="size-5 accent-primary" checked={allPicked}
              onChange={() => pick(allPicked ? new Set() : new Set(ids))}
            />
            <span>{allPicked ? "Clear selection" : !all ? `Select all ${cards.length} on this page` : `Select ${more ? "the first" : "all"} ${ids.length.toLocaleString("en-US")}`}</span>
          </label>
        }
      >
        <ul className="divide-y divide-line">
          {cards.map((card) => (
            <li key={card.id} className={cx(picked.has(card.id) && "bg-sunken")}>
              <CardRow
                card={card}
                value={values[card.id]}
                own
                status={card.went?.as ?? undefined}
                promised={promisedMark(card.promised, card.quantity)}
                href={`/cards/${card.id}`}
                leading={
                  <label className="-m-2 flex size-11 cursor-pointer items-center justify-center">
                    <input
                      type="checkbox" className="size-5 accent-primary" aria-label={`Select ${card.name}`}
                      checked={picked.has(card.id)} onChange={() => toggle(card.id)}
                    />
                  </label>
                }
              />
              {/* The name leads to the card and all its details. */}
              {editing !== card.id && (
                <div className="-mt-3 flex flex-wrap items-center gap-x-4 pr-3 pb-1 pl-3 text-sm text-muted md:-mt-2 md:pr-4 md:pl-[7.25rem]">
                  <button type="button" className="flex min-h-11 items-center font-bold text-ink underline decoration-line-strong decoration-2 underline-offset-4 hover:decoration-ink" aria-label={`Change ${card.name}`} onClick={() => setEditing(card.id)}>Change</button>
                  <span className="min-w-0 wrap-anywhere">{[wentWords(card.went, card.quantity) || (card.quantity !== 1 && `Qty ${card.quantity}`), card.place, card.cert_number && `cert ${card.cert_number}`, card.sourceLabel].filter(Boolean).join(" · ")}</span>
                  {card.bought && card.went?.as !== "traded" && <PaidHere who={who} where={card.bought} line sold={card.went?.as ? "all" : card.went?.sold ? "some" : undefined} open={open} />}
                  {card.back && <Link href={card.back.href} className="flex min-h-11 items-center font-bold text-ink underline decoration-2 underline-offset-4 wrap-anywhere">{card.back.words}</Link>}
                  {card.promised && !card.went?.as && <Link href={card.promised.href} className="flex min-h-11 items-center font-bold text-ink underline decoration-2 underline-offset-4 wrap-anywhere">{promisedWords(card.promised)}</Link>}
                  {card.gap !== undefined && <MissingForValue id={card.id} name={card.name} gap={card.gap} looked={card.looked} />}
                  {card.at && <b className="min-w-0 basis-full pb-1 text-ink wrap-anywhere">In your case at {card.at}</b>}
                  {card.unread && (
                    <span className="min-w-0 basis-full text-ink wrap-anywhere">{card.unread}{" "}
                      <button type="button" disabled={pending} className="inline-flex min-h-11 items-center font-bold underline decoration-line-strong decoration-2 underline-offset-4" aria-label={`${card.name} looks right`} onClick={() => run(() => looksRightAction([card.id]))}>Looks right</button>
                    </span>
                  )}
                  {look && card.unread && COUNTED.test(card.unread) && <HowMany card={card} least={/Sold at/.test(card.unread) ? 0 : 1} onDone={setResult} />}
                  {card.notes && <span className="line-clamp-2 min-w-0 basis-full pb-1 text-ink">Note: {card.notes}</span>}
                  {card.noteOff && <b className="min-w-0 basis-full pb-1 text-ink">{card.noteOff}</b>}
                  {card.fileNote && <span className="line-clamp-2 min-w-0 basis-full pb-1">Only you see: {card.fileNote}</span>}
                </div>
              )}
              {editing === card.id && (
                <QuickEdit card={card} who={who} count={look} onCancel={() => setEditing(null)} onDone={(r) => { setResult(r); if (r.ok) setEditing(null); }} />
              )}
            </li>
          ))}
        </ul>
      </Panel>}

      {(selected.length > 0 || result) && (
        <div ref={told} className="sticky bottom-[calc(var(--tabs-h)+0.5rem+env(safe-area-inset-bottom))] z-30 mt-4 space-y-2 md:bottom-4">
          {result && (
            <Notice tone={result.ok ? "success" : result.same ? "info" : "error"} className="flex flex-wrap items-center justify-between gap-x-3 shadow-case">
              {result.same ? <SameDay ask={result.same} disabled={pending} onAnswer={(a) => (a.do === "there" && result.same!.n === result.same!.of ? setResult(null) : run(() => bulkAddToShow(selected, Number(showChoice), location, a)))} className="w-full" /> : <span className="min-w-0 flex-1 basis-36 wrap-anywhere">{result.message}</span>}
              {result.sold && <UndoSold {...result.sold} onDone={(r) => { if (r.ok && result.again) dropSale(who, result.again); setResult(r); }} />}
              {result.fewer && <button type="button" disabled={pending} className="min-h-11 shrink-0 font-bold underline decoration-2 underline-offset-4" onClick={() => run(() => oneFewerAction(result.fewer!.id, result.fewer!.n, true))}>Undo</button>}
              {result.gone && <button type="button" disabled={pending} className="min-h-11 shrink-0 font-bold underline decoration-2 underline-offset-4" onClick={() => run(() => putBackAction(result.gone!))}>{result.gone.length === 1 ? "Put it back" : `Put all ${result.gone.length.toLocaleString("en-US")} back`}</button>}
              {result.looked && <button type="button" disabled={pending} className="min-h-11 shrink-0 font-bold underline decoration-2 underline-offset-4" onClick={() => run(() => lookAgainAction(result.looked!))}>Undo</button>}
              <button type="button" className="shrink-0 underline underline-offset-4" onClick={() => setResult(null)}>Dismiss</button>
              {result.again && <span className="basis-full"><Got who={who} where={result.again} at={result.again.at} open={open} /></span>}
            </Notice>
          )}
          {selected.length > 0 && (
            <section aria-label="Actions for selected cards" className="rounded-xl border-2 border-ink bg-surface p-3 shadow-case">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <p className="font-bold">{plural(selected.length, "card")} selected</p>
                <button type="button" className="text-sm underline underline-offset-4" onClick={() => { pick(new Set()); setMode(null); }}>
                  Clear
                </button>
                <div className="grid w-full grid-cols-[repeat(auto-fit,minmax(3.5rem,1fr))] gap-2 md:ml-auto md:flex md:w-auto">
                  {([["intent", "Mark as"], ["list", "To list"], ["show", "To show"], ["delete", "Delete"]] as const).map(([m, label]) => (
                    <Button
                      key={m} size="sm" variant={mode === m ? "primary" : "secondary"} aria-expanded={mode === m} className="px-1.5! md:px-3!"
                      onClick={() => { setMode(mode === m ? null : m); setAsk(null); }}
                    >
                      {label}
                    </Button>
                  ))}
                </div>
              </div>

              {/* What this list is for: it stays while one of the others is open. */}
              {look && <Button className="mt-3" block variant={mode ? "secondary" : "primary"} disabled={pending} onClick={() => run(() => looksRightAction(selected))}>{selected.length === 1 ? "Looks right" : `Looks right, all ${selected.length.toLocaleString("en-US")}`}</Button>}

              {mode === "intent" && ask && (
                <div role="group" aria-label={ask.question} className="mt-3 border-t border-line pt-3">
                  <p className="font-bold wrap-anywhere">{ask.question}</p>
                  {ask.left && <p className="mt-1 text-sm wrap-anywhere">{ask.left}</p>}
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button size="sm" disabled={pending} onClick={() => gone(ask.ids, true)}>{pending ? "One moment…" : ask.n === 1 ? "Yes, it is gone" : `Yes, ${ask.n.toLocaleString("en-US")} are gone`}</Button>
                    <Button size="sm" variant="secondary" onClick={() => setAsk(null)}>Keep them</Button>
                  </div>
                </div>
              )}
              {mode === "intent" && !ask && (
                <div className="mt-3 grid grid-cols-2 gap-2 border-t border-line pt-3 md:grid-cols-4">
                  {INTENT_OPTIONS.map((o) => (
                    <Button key={o.value} size="sm" variant="secondary" disabled={pending} onClick={() => run(() => bulkIntent(selected, o.value))}>
                      {o.label}
                    </Button>
                  ))}
                  <Button size="sm" variant="secondary" className="col-span-2 md:col-span-1" disabled={pending} onClick={() => gone(selected)}>Sold or gone</Button>
                </div>
              )}

              {mode === "list" && (
                <form
                  className="mt-3 grid gap-3 border-t border-line pt-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] md:items-end"
                  onSubmit={(e) => {
                    e.preventDefault();
                    run(() => bulkAddToList(selected, listChoice === "new" ? { newName: listName } : { id: Number(listChoice) }));
                  }}
                >
                  <Select
                    label="List" value={listChoice} onChange={(e) => setListChoice(e.target.value)}
                    options={[...lists.map((l) => ({ value: String(l.id), label: l.name })), { value: "new", label: "New list…" }]}
                  />
                  {listChoice === "new" && (
                    <Input label="Name of the new list" value={listName} onChange={(e) => setListName(e.target.value)} placeholder="Show stock" maxLength={80} required />
                  )}
                  <Button type="submit" disabled={pending}>{pending ? "Adding…" : "Add to list"}</Button>
                </form>
              )}

              {mode === "show" && (
                shows.length === 0 ? (
                  <p className="mt-3 border-t border-line pt-3">
                    You are not signed up for a show yet. <Link className="font-bold underline underline-offset-4" href="/my-shows">Find a show to join</Link>, then add cards to your case.
                  </p>
                ) : (
                  <form
                    className="mt-3 grid gap-3 border-t border-line pt-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] md:items-end"
                    onSubmit={(e) => {
                      e.preventDefault();
                      run(() => bulkAddToShow(selected, Number(showChoice), location));
                    }}
                  >
                    <Select label="Show" value={showChoice} onChange={(e) => setShowChoice(e.target.value)} options={shows.map((s) => ({ value: String(s.id), label: s.name }))} />
                    <Select label="Where will they be?" value={location} onChange={(e) => setLocation(e.target.value)} options={LOCATION_OPTIONS.map((o) => ({ value: o.value, label: o.label }))} />
                    <Button type="submit" disabled={pending}>{pending ? "Adding…" : "Add to case"}</Button>
                  </form>
                )
              )}

              {mode === "show" && sellAt && (
                <div className="mt-3 border-t border-line pt-3">
                  <Button variant="secondary" disabled={pending} onClick={() => run(() => sellPickedAction(sellAt.id, selected))}>See who at {sellAt.name} would buy {selected.length === 1 ? "it" : "them"}</Button>
                </div>
              )}

              {mode === "delete" && (
                <div className="mt-3 border-t border-line pt-3">
                  <p>Delete {plural(selected.length, "card")} from your collection? They also leave your lists and show cases, and any holds on them are dropped.</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button variant="danger" size="sm" disabled={pending} onClick={() => run(() => bulkDelete(selected))}>
                      {pending ? "Deleting…" : `Delete ${plural(selected.length, "card")}`}
                    </Button>
                    <Button variant="secondary" size="sm" onClick={() => setMode(null)}>Keep them</Button>
                  </div>
                </div>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
}

/** What src/lib/importers/engine.ts says of a quantity that nobody can read. */
const COUNTED = /Saved as \d+\./;
function QuickEdit({ card, who, count, onCancel, onDone }: { card: CollectionCard; who: number; /** With how many there are: the import could not read it all. */ count?: boolean; onCancel: () => void; onDone: (r: ActionResult) => void }) {
  const [intent, setIntent] = useState<string>(card.intent);
  const [notes, setNotes] = useState(card.notes);
  const [many, setMany] = useState(String(card.quantity));
  const [pending, start] = useTransition();
  const [error, setError] = useState(card.noteOff ?? "");
  return (
    <form
      className="grid gap-3 border-t border-line bg-sunken px-3 py-3 md:grid-cols-[13rem_minmax(0,1fr)_auto] md:items-start md:px-4"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          let r: ActionResult;
          try {
            r = await quickEditCard(card.id, { intent, notes, ...(count && many !== String(card.quantity) && { quantity: Number(many) }) });
          } catch {
            r = { ok: false, message: "Could not reach ShowSwap. Check your connection and try again." };
          }
          if (r.ok) onDone({ ok: true, message: `Saved ${card.name}` });
          else setError(r.message);
        });
      }}
    >
      <Select
        label="This card is" value={intent} onChange={(e) => setIntent(e.target.value)}
        options={INTENT_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
      />
      {count && <Input label="How many?" type="number" inputMode="numeric" min={1} max={MAX_COUNT} step={1} required value={many} onChange={(e) => setMany(e.target.value)} />}
      <Input label="Note buyers see" optional value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} error={error || undefined} />
      {card.fileNote && (
        <p className="text-sm wrap-anywhere md:col-span-3">
          Only you see this, from your file: “{card.fileNote}”{" "}
          {notes !== card.fileNote && <button type="button" className="min-h-11 font-bold underline decoration-2 underline-offset-4" onClick={() => setNotes(card.fileNote!)}>Let buyers read it</button>}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2 md:mt-[1.625rem]">
        <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save"}</Button>
        <Button variant="secondary" onClick={onCancel}>Close</Button>
        <Button variant="ghost" href={`/cards/${card.id}`}>All details</Button>
      </div>
      <SoldIt card={card} who={who} onDone={onDone} />
    </form>
  );
}
