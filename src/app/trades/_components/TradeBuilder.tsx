"use client";

import { useActionState, useEffect, useState, type ReactNode } from "react";
import { Button, Notice, Panel, SubmitButton, Textarea } from "@/components/ui";
import { sendTrade, type TradeActionState } from "../actions";
import { CardPicker, type PickerCard } from "./CardPicker";
import { GivesMore, ReferenceNote, SideTotal, TradeCardRow } from "./TradeSide";

export interface TradeBuilderProps {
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
  /** Shown in place of an empty "You give" / "You get" side with nothing to pick from. */
  emptyGive: ReactNode;
  emptyGet: ReactNode;
  giveHint?: string;
  getHint?: string;
}

/** Pick the cards on both sides, add a note, send. There is no field for money: that is settled at the table. */
export function TradeBuilder(p: TradeBuilderProps) {
  const [state, action] = useActionState<TradeActionState, FormData>(sendTrade, {});
  const [give, setGive] = useState(p.selectedGive);
  const [get, setGet] = useState(p.selectedGet);
  const [note, setNote] = useState("");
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

  return (
    <>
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
          <Side mine title="You give" {...sides.give} empty={p.emptyGive} pickLabel={`Pick from ${p.iAmVendor ? "your case" : "your collection"}`} onPick={() => setPicking("give")} />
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

function Side({ mine, title, cards, selected, onToggle, empty, pickLabel, onPick }: {
  mine?: boolean; title: string; cards: PickerCard[]; selected: number[]; onToggle: (id: number) => void; empty: ReactNode; pickLabel: string; onPick: () => void;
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
        </>
      )}
    </Panel>
  );
}
