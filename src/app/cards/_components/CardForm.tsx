"use client";

import { useActionState, useEffect, useRef, useState, type ReactNode } from "react";
import { OpensAtHash } from "@/components/OpensInView";
import { Button, Input, Notice, Radio, Select, SubmitButton, Textarea } from "@/components/ui";
import type { Card } from "@/lib/types";
import { notSoldAction, removeCard, saveCard, type CardFormState } from "../actions";
import { INTENT_OPTIONS } from "../_lib/options";
import type { TypedCard } from "@/lib/tables/line";

const GRADERS = ["", "PSA", "BGS", "CGC", "SGC", "TAG"];

export interface CardFormProps {
  /** Leave out to add a new card. */
  card?: Card;
  /** Read off a slab (my-shows/[slug]/scan): filled in for a new card. `show` is where to go back to. */
  slab?: { cert: string; grader: string; show: string };
  /** The show whose case this was opened from: saving goes back there. */
  fromCase?: string;
  /** Said with its details, e.g. where they came from. */
  about?: ReactNode;
  /** Why buyers do not read the note as it is. */
  noteOff?: string;
  /** The note in their file, which only they see. */
  fileNote?: string;
  /** They came to fill in what is missing: "category", "set", "number" or "condition" is the field to be in. */
  fill?: string;
}

export function CardForm({ card, slab, fromCase, about, fill, fileNote, noteOff }: CardFormProps) {
  const [state, action] = useActionState<CardFormState, FormData>(saveCard.bind(null, card?.id ?? null), {});
  const fold = useRef<HTMLDetailsElement>(null);
  // Somebody who writes the whole card in the first field gets it sorted into the others, with a tap. Never by itself.
  const [whole, setWhole] = useState<(TypedCard & { category: string }) | null>(null), form = useRef<HTMLFormElement>(null);
  // The field that is wrong, wherever on this long form it is.
  useEffect(() => { if (state.errors) form.current?.querySelector<HTMLElement>("[aria-invalid]")?.focus(); }, [state]);
  const readName = async (text: string) => {
    if (card || text.trim().split(/\s+/).length < 2) return setWhole(null);
    const { readWhole } = await import("@/lib/tables/whole"), r = readWhole(text, 200);
    setWhole(r.set_name || r.card_number || r.year || r.condition || r.grade || r.variant || r.copies || r.sport ? r : null);
  };
  const fillIn = () => {
    const fields = form.current?.elements;
    if (!whole || !fields) return;
    for (const [name, said] of Object.entries({ ...whole, quantity: whole.copies, notes: whole.flaw })) {
      const field = fields.namedItem(name) as HTMLInputElement | HTMLSelectElement | null;
      // What they have filled in themselves stays.
      if (field && said && (name === "name" || !field.value || (name === "quantity" && field.value === "1"))) field.value = String(said);
    }
    setWhole(null);
  };
  /** The link to it ends in #fill: the page opens at the field, below the bar and with its label. */
  const at = (field: string) => (fill === field ? { id: "fill", autoFocus: true, style: { scrollMarginTop: "calc(var(--header-h) + 5rem)" } } : {});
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
        <Textarea label="Note buyers see" name="notes" defaultValue={v.notes} optional maxLength={2000} rows={3} error={noteOff} hint={fileNote ? `Shown on the card’s page. Your file says “${fileNote}”: only you see that, unless you write it here.` : "Shown on the card’s page. Do not put what you paid here."} />
    </>
  );
  const buttons = (
        <div className="flex flex-wrap gap-3">
          <SubmitButton pendingLabel="Saving…">{card ? "Save card" : "Add card"}</SubmitButton>
          <Button href={slab?.show ? `/my-shows/${slab.show}/scan` : fromCase ? `/my-shows/${fromCase}` : "/cards"} variant="secondary">Cancel</Button>
        </div>
  );
  const details = (
    <>
        <Input label="Card name" name="name" defaultValue={v.name} required maxLength={200} placeholder="Charizard" hint="The player, character or card title." onBlur={(e) => void readName(e.target.value)} />
        {whole && (
          <button type="button" onClick={fillIn} data-whole className="min-h-11 w-full rounded-lg border border-line-strong bg-surface px-3 py-2 text-left leading-snug wrap-anywhere">
            <span className="font-bold underline underline-offset-4">Fill in the fields from this line</span>
            <span className="block text-sm">{[whole.name, whole.sport, whole.set_name, whole.year, whole.card_number && `#${whole.card_number}`, whole.variant, whole.grade ? `${whole.grader} ${whole.grade}` : whole.condition].filter(Boolean).join(" · ")}</span>
          </button>
        )}
        <div className="grid grid-cols-2 gap-4">
          <Input label="Category" name="category" defaultValue={v.category} optional maxLength={80} placeholder="Pokemon" className="col-span-2" {...at("category")} />
          <Input label="Set" name="set_name" {...at("set")} defaultValue={v.set_name} optional maxLength={200} placeholder="Base Set" className="col-span-2" />
          <Input label="Year" name="year" defaultValue={v.year} optional inputMode="numeric" maxLength={4} placeholder="1999" />
          <Input label="Card number" name="card_number" {...at("number")} defaultValue={v.card_number} optional maxLength={40} placeholder="4/102" />
          <Input label="Variant" name="variant" defaultValue={v.variant} optional maxLength={120} placeholder="Holo, Silver Prizm" className="col-span-2" />
        </div>

        <fieldset className="space-y-4 rounded-xl border border-line p-4">
          <legend className="type-title px-1 text-lg">Condition</legend>
          <div className="grid grid-cols-2 gap-4">
            <Select label="Grader" name="grader" defaultValue={v.grader} options={graders.map((g) => ({ value: g, label: g || "Not graded" }))} />
            <Input label="Grade" name="grade" defaultValue={v.grade} optional maxLength={20} placeholder="10" error={state.errors?.grade} />
            <Input label="Cert number" name="cert_number" defaultValue={v.cert_number} optional maxLength={40} />
            <Input label="Raw condition" name="condition" {...at("condition")} defaultValue={v.condition} optional maxLength={80} placeholder="Near mint" />
          </div>
        </fieldset>
        <Input label="Quantity" name="quantity" defaultValue={v.quantity} inputMode="numeric" maxLength={6} className={state.errors?.quantity ? "max-w-xs" : "max-w-40"} error={state.errors?.quantity} />
        <Input label="Photo link" name="image_url" type="url" defaultValue={v.image_url} optional maxLength={1000} placeholder="https://" hint="Photos on TCGplayer, eBay, Collectr, Alt, Card Ladder or Rare Candy show on the card. One on any other site becomes a link to tap. Without one we draw the card." />
    </>
  );
  // What a card needs to be found and to get a value. Where that is missing, the fields are what they came for.
  const known = Boolean(card?.name && card.set_name && card.card_number);
  const line = card && [card.set_name, card.card_number && `#${card.card_number.replace(/^#/, "")}`, card.year, card.variant, card.grader ? `${card.grader} ${card.grade}`.trim() : card.condition].filter(Boolean).join(" · ");
  return (
    // A field that is wrong and out of sight would stop the button without a word.
    <form ref={form} action={action} onInvalidCapture={() => { if (fold.current) fold.current.open = true; }}>
      {fromCase && <input type="hidden" name="case" value={fromCase} />}
      {slab?.show && <input type="hidden" name="scan" value={slab.show} />}
      {state.error && <Notice tone="error" className="mb-5">{state.error}</Notice>}
      {/* The key remounts the fields with the returned values as their defaults. */}
      <div key={state.values ? JSON.stringify(state.values) : "saved"} className="space-y-5">
        {card ? (
          <>
            {choices}{buttons}
            <details ref={fold} open={Boolean(fill) || !known || Boolean(state.error)} className="group rounded-xl border border-line bg-surface">
              <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-4 py-2 leading-snug [&::-webkit-details-marker]:hidden">
                <span className="min-w-0"><h2 className="font-bold">Its details</h2><span className="block text-sm text-muted wrap-anywhere">{line || "Set, number, grade"}</span></span>
                <span aria-hidden="true" className="text-xl leading-none transition-transform group-open:rotate-180">⌄</span>
              </summary>
              <div className="space-y-5 border-t border-line p-4">{about}{details}{buttons}</div>
            </details>
          </>
        ) : <>{details}{choices}{buttons}</>}
      </div>
    </form>
  );
}

/** Marked sold in a case that is not there any more. */
export function NotSoldForm({ cardId, one }: { cardId: number; one: boolean }) {
  const [state, action] = useActionState<CardFormState, FormData>(notSoldAction.bind(null, cardId), {});
  return (
    <form action={action}>
      {state.error && <p className="font-bold text-danger-text" role="alert">{state.error}</p>}
      Was that a mistake? <button type="submit" className="min-h-11 text-left font-bold underline decoration-2 underline-offset-4">{one ? "One was not sold after all" : "I still have it"}</button>
    </form>
  );
}

export function DeleteCardForm({ card }: { card: Pick<Card, "id" | "name"> }) {
  const [state, action] = useActionState<CardFormState, FormData>(removeCard.bind(null, card.id), {});
  return (
    <details id="delete" className="rounded-xl border border-line bg-surface p-4">
      {/* From "Typed by mistake? Delete it": open, with the question on the screen. */}
      <OpensAtHash />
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
