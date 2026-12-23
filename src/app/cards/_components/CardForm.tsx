"use client";

import { useActionState } from "react";
import { Button, Input, Notice, Radio, Select, SubmitButton, Textarea } from "@/components/ui";
import type { Card } from "@/lib/types";
import { removeCard, saveCard, type CardFormState } from "../actions";
import { INTENT_OPTIONS } from "../_lib/options";

const GRADERS = ["", "PSA", "BGS", "CGC", "SGC", "TAG"];

export interface CardFormProps {
  /** Leave out to add a new card. */
  card?: Card;
  /** Read off a slab (my-shows/[slug]/scan): filled in for a new card. `show` is where to go back to. */
  slab?: { cert: string; grader: string; show: string };
  /** The show whose case this was opened from: saving goes back there. */
  fromCase?: string;
}

export function CardForm({ card, slab, fromCase }: CardFormProps) {
  const [state, action] = useActionState<CardFormState, FormData>(saveCard.bind(null, card?.id ?? null), {});
  const saved: Record<string, string> = {
    name: card?.name ?? "", category: card?.category ?? "", set_name: card?.set_name ?? "", card_number: card?.card_number ?? "",
    year: card?.year ? String(card.year) : "", variant: card?.variant ?? "", condition: card?.condition ?? "", grader: card?.grader ?? slab?.grader ?? "",
    grade: card?.grade ?? "", cert_number: card?.cert_number ?? slab?.cert ?? "", quantity: String(card?.quantity ?? 1),
    image_url: card?.image_url ?? "",
    notes: card?.notes ?? "", intent: card?.intent ?? "for_sale",
  };
  // After an error the action sends back what was typed, so nothing has to be entered twice.
  const v = state.values ?? saved;
  const graders = v.grader && !GRADERS.includes(v.grader) ? [...GRADERS, v.grader] : GRADERS;
  // The two things a vendor comes here to change on a card they have already.
  const choices = (
    <>
        <fieldset className="rounded-xl border border-line p-4">
          <legend className="type-title px-1 text-lg">This card is</legend>
          {INTENT_OPTIONS.map((o) => (
            <Radio key={o.value} name="intent" value={o.value} label={o.label} hint={o.hint} defaultChecked={v.intent === o.value} />
          ))}
          <p className="mt-3 border-t border-line pt-3 text-sm text-muted">
            There is no price to set. ShowSwap shows what the card is going for on the market, and you name your price in person.
          </p>
        </fieldset>
        <Textarea label="Note buyers see" name="notes" defaultValue={v.notes} optional maxLength={2000} rows={3} hint="Shown on the card’s public page. Do not put what you paid here." />
    </>
  );
  const buttons = (
        <div className="flex flex-wrap gap-3">
          <SubmitButton pendingLabel="Saving…">{card ? "Save card" : "Add card"}</SubmitButton>
          <Button href={slab?.show ? `/my-shows/${slab.show}/scan` : fromCase ? `/my-shows/${fromCase}` : "/cards"} variant="secondary">Cancel</Button>
        </div>
  );
  return (
    <form action={action}>
      {fromCase && <input type="hidden" name="case" value={fromCase} />}
      {slab?.show && <input type="hidden" name="scan" value={slab.show} />}
      {state.error && <Notice tone="error" className="mb-5">{state.error}</Notice>}
      {/* The key remounts the fields with the returned values as their defaults. */}
      <div key={state.values ? JSON.stringify(state.values) : "saved"} className="space-y-5">
        {card && <>{choices}{buttons}<h2 className="type-title border-t border-line pt-6 text-xl">Its details</h2></>}
        <Input label="Card name" name="name" defaultValue={v.name} required maxLength={200} placeholder="Charizard" hint="The player, character or card title." />
        <div className="grid grid-cols-2 gap-4">
          <Input label="Category" name="category" defaultValue={v.category} optional maxLength={80} placeholder="Pokemon" className="col-span-2" />
          <Input label="Set" name="set_name" defaultValue={v.set_name} optional maxLength={200} placeholder="Base Set" className="col-span-2" />
          <Input label="Year" name="year" defaultValue={v.year} optional inputMode="numeric" maxLength={4} placeholder="1999" />
          <Input label="Card number" name="card_number" defaultValue={v.card_number} optional maxLength={40} placeholder="4/102" />
          <Input label="Variant" name="variant" defaultValue={v.variant} optional maxLength={120} placeholder="Holo, Silver Prizm" className="col-span-2" />
        </div>

        <fieldset className="space-y-4 rounded-xl border border-line p-4">
          <legend className="type-title px-1 text-lg">Condition</legend>
          <div className="grid grid-cols-2 gap-4">
            <Select label="Grader" name="grader" defaultValue={v.grader} options={graders.map((g) => ({ value: g, label: g || "Not graded" }))} />
            <Input label="Grade" name="grade" defaultValue={v.grade} optional maxLength={20} placeholder="10" />
            <Input label="Cert number" name="cert_number" defaultValue={v.cert_number} optional maxLength={40} />
            <Input label="Raw condition" name="condition" defaultValue={v.condition} optional maxLength={80} placeholder="Near mint" />
          </div>
        </fieldset>

        {!card && choices}
        <Input label="Quantity" name="quantity" defaultValue={v.quantity} inputMode="numeric" maxLength={6} className="max-w-40" />
        <Input label="Photo link" name="image_url" type="url" defaultValue={v.image_url} optional maxLength={1000} placeholder="https://" hint="Photos on TCGplayer, eBay, Collectr, Alt, Card Ladder or Rare Candy show on the card. One on any other site becomes a link to tap. Without one we draw the card." />
        {buttons}
      </div>
    </form>
  );
}

export function DeleteCardForm({ card }: { card: Pick<Card, "id" | "name"> }) {
  const [state, action] = useActionState<CardFormState, FormData>(removeCard.bind(null, card.id), {});
  return (
    <details className="rounded-xl border border-line bg-surface p-4">
      <summary className="font-bold text-danger-text">Delete this card</summary>
      <form action={action} className="mt-3 space-y-3">
        {state.error && <Notice tone="error">{state.error}</Notice>}
        <p>
          This removes {card.name} from your collection, your lists and every show case it is in. Holds people have asked for on it are dropped. It cannot be undone.
        </p>
        <SubmitButton variant="danger" pendingLabel="Deleting…">Yes, delete it</SubmitButton>
      </form>
    </details>
  );
}
