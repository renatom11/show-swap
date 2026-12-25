"use client";

import { useActionState, useEffect, useState, type ReactNode } from "react";
import { useAloud } from "@/components/aloud";
import { Button, Input, Notice, Panel, SubmitButton, Textarea } from "@/components/ui";
import { addTradeCard, sendTrade, type AddedCard, type TradeActionState } from "../actions";
import { CardPicker, type PickerCard } from "./CardPicker";
import { GivesMore, ReferenceNote, SideTotal, TradeCardRow } from "./TradeSide";

export interface TradeBuilderProps {
  showId: number;
  threadId: number | null;
  counterId: number | null;
  /** Started from the list two people look at together (src/lib/data/handshake.ts): which one, and its page. */
  table?: { id: number; back: string };
  give: PickerCard[];
  get: PickerCard[];
  selectedGive: number[];
  selectedGet: number[];
  otherName: string;
  iAmVendor: boolean;
  maxCards: number;
  /** 0: they take no words from new people. */
  maxNote: number;
  /** Shown when "You give" / "You get" has nothing to pick from. Under the line for a card of their own, unless they pick from their case. */
  emptyGive: ReactNode;
  emptyGet: ReactNode;
  giveHint?: string;
  getHint?: string;
}

/** With so few in My cards, the one they mean may well not be there yet. */
const FEW = 6;
/** Pick the cards on both sides, add a note, send. There is no field for money: that is settled at the table. */
export function TradeBuilder(p: TradeBuilderProps) {
  const [state, action] = useActionState<TradeActionState, FormData>(sendTrade, {});
  const [give, setGive] = useState(p.selectedGive);
  const [get, setGet] = useState(p.selectedGet);
  const [note, setNote] = useState("");
  const [typed, setTyped] = useState(""), [more, setMore] = useState(false);
  // A card that is not in My cards yet: one line, and it is picked. Nothing else on the page changes.
  const [added, add, adding] = useAloud<AddedCard, FormData>(async (prev, sent) => {
    const got = await addTradeCard(prev, sent);
    if (got.card) { setGive((list) => [...list, got.card!]); setTyped(""); setMore(false); }
    return got;
  }, {});
  const [picking, setPicking] = useState<"give" | "get" | null>(null);
  // The link that led here is gone, and the focus with it: on from the title.
  useEffect(() => {
    const title = document.querySelector<HTMLElement>("main h1");
    if (!title || document.activeElement !== document.body) return;
    title.tabIndex = -1;
    title.focus({ preventScroll: true });
  }, []);
  const toggle = (id: number) => (list: number[]) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  const same = (a: number[], b: number[]) => a.length === b.length && a.every((x) => b.includes(x));
  const unchanged = p.counterId !== null && same(give, p.selectedGive) && same(get, p.selectedGet);
  const missing = !give.length ? "Pick at least one card to give." : !get.length ? "Pick at least one card to get." : unchanged ? "Change at least one card to send this back." : null;
  const sides = {
    give: { cards: p.give, selected: give, onToggle: (id: number) => setGive(toggle(id)) },
    get: { cards: p.get, selected: get, onToggle: (id: number) => setGet(toggle(id)) },
  };
  const valuesOf = (cards: PickerCard[], ids: number[]) => cards.filter((c) => ids.includes(c.id)).map((c) => c.value);
  const theirs = p.iAmVendor ? `Cards ${p.otherName} has ${p.counterId === null ? "shown you" : "offered"}` : `${p.otherName}’s case`;
  const mine = p.iAmVendor ? "Your case" : "Your collection";

  const line = (
    <div className="space-y-3">
      <Input
        form="add-card" name="card" label="Which card do you want to give?" placeholder="Pikachu Base Set, near mint" autoComplete="off" enterKeyHint="done" maxLength={200} value={typed} onChange={(e) => setTyped(e.target.value)}
        hint="Its name is enough. It goes into My cards, which only you can see." error={added.error && typed ? `${added.error.replace(/\.$/, "")}.` : undefined}
      />
      <Button type="submit" form="add-card" block aria-busy={adding} aria-disabled={adding || undefined} onClick={(e) => { if (adding) e.preventDefault(); }}>{adding ? "Adding…" : "Add this card"}</Button>
    </div>
  );
  return (
    <>
      <form id="add-card" action={add} className="hidden"><input type="hidden" name="show" value={p.showId} /></form>
      <form action={action} className="space-y-5">
        {p.threadId !== null && <input type="hidden" name="thread" value={p.threadId} />}
        {p.counterId !== null && <input type="hidden" name="counter" value={p.counterId} />}
        {p.table && <input type="hidden" name="table" value={p.table.id} />}
        {p.table && <input type="hidden" name="back" value={p.table.back} />}
        {p.counterId === null && p.iAmVendor && <input type="hidden" name="vendor" value="1" />}
        {give.map((id) => <input key={id} type="hidden" name="give" value={id} />)}
        {get.map((id) => <input key={id} type="hidden" name="get" value={id} />)}
        <div className="grid gap-4 md:grid-cols-2">
          <Side title="You get" {...sides.get} empty={p.emptyGet} pickLabel={`Pick from ${p.iAmVendor ? "their cards" : "their case"}`} onPick={() => setPicking("get")} />
          <Side
            mine title="You give" {...sides.give} empty={p.iAmVendor ? p.emptyGive : <>{line}{p.emptyGive}</>} pickLabel={`Pick from ${p.iAmVendor ? "your case" : "your collection"}`} onPick={() => setPicking("give")}
            below={p.iAmVendor || p.give.length > FEW ? null : more ? <div className="mt-4">{line}</div> : <Button variant="ghost" className="mt-1 px-0!" onClick={() => setMore(true)}>Add a card that is not there yet</Button>}
          />
        </div>
        {!give.length || !get.length ? <ReferenceNote values={[...valuesOf(p.get, get), ...valuesOf(p.give, give)]} /> : null}
        {p.maxNote > 0 && <Textarea
          label={`Note to ${p.otherName}`}
          name="note"
          optional
          rows={2}
          maxLength={p.maxNote}
          placeholder="Condition, or when you can come by"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />}
        {give.length > 0 && get.length > 0 && <GivesMore give={valuesOf(p.give, give)} get={valuesOf(p.get, get)} />}
        {state.error && <Notice tone="error">{state.error}.</Notice>}
        {missing ? (
          <div className="space-y-2">
            <Button block disabled>{p.counterId === null ? "Send proposal" : "Send counter-offer"}</Button>
            <p className="text-center text-sm text-muted">{missing}</p>
          </div>
        ) : (
          <SubmitButton block data-about={p.otherName} pendingLabel="Sending…">{p.counterId === null ? "Send proposal" : "Send counter-offer"}</SubmitButton>
        )}
        {!p.iAmVendor && (
          <p className="text-sm text-muted">{p.otherName} sees only the cards you put in this proposal. The rest of your collection stays private.</p>
        )}
      </form>
      {picking && (
        <CardPicker
          key={picking}
          title={picking === "give" ? mine : theirs}
          hint={picking === "give" ? p.giveHint : p.getHint}
          max={p.maxCards}
          mine={picking === "give"}
          {...sides[picking]}
          onClose={() => setPicking(null)}
        />
      )}
    </>
  );
}

function Side({ mine, title, cards, selected, onToggle, empty, pickLabel, onPick, below }: {
  mine?: boolean; title: string; cards: PickerCard[]; selected: number[]; onToggle: (id: number) => void; empty: ReactNode; pickLabel: string; onPick: () => void; below?: ReactNode;
}) {
  const picked = selected.flatMap((id) => cards.find((c) => c.id === id) ?? []);
  return (
    <Panel as="section" title={title} className="flex flex-col">
      {cards.length === 0 ? empty : (
        <>
          <ul className="space-y-3">
            {picked.map((c) => (
              <li key={c.id}>
                <TradeCardRow
                  card={c}
                  value={c.value}
                  mine={mine}
                  action={
                    <button type="button" onClick={() => onToggle(c.id)} aria-label={`Remove ${c.name}`} className="-my-1 -mr-2 grid size-11 shrink-0 place-items-center rounded-lg hover:bg-sunken">
                      <svg viewBox="0 0 12 12" className="size-3.5" aria-hidden="true"><path d="m1 1 10 10M11 1 1 11" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
                    </button>
                  }
                />
              </li>
            ))}
          </ul>
          <SideTotal values={picked.map((c) => c.value)} mine={mine} />
          <div className={picked.length ? "mt-4" : ""}>
            <Button variant={picked.length ? "secondary" : "primary"} block onClick={onPick}>{picked.length ? "Add or change cards" : pickLabel}</Button>
          </div>
          {below}
        </>
      )}
    </Panel>
  );
}
