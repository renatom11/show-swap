// "Boxes nobody lists": what is on the dividers, said once, so that people who are missing cards from those sets come and dig.
import { randomUUID } from "node:crypto";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import { plural } from "@/components/format";
import { KeepTyped } from "@/components/typed";
import { Checkbox, Input, Radio, SubmitButton, Textarea } from "@/components/ui";
import { MAX_DIG_BOXES, MAX_DIG_NAME, SORTS, saysWords, sortWords, type DigBox } from "@/lib/dig/boxes";
import type { boxesToSay } from "@/lib/data";
import { digBoxAction, sayBoxAction } from "./actions";
import { StartsOpen } from "./StartsOpen";

/** `keep`: what is typed and not saved stays on this phone under this name, for as long as `of` is what is saved. */
function BoxFields({ box, id, keep, of }: { box?: DigBox; id: string; keep: string; of: string }) {
  return (
    <ActionForm action={digBoxAction.bind(null, id)} className="space-y-4">
      <Textarea label="What is on the dividers?" name="says" required rows={2} maxLength={2000} defaultValue={box?.says.join(", ")} placeholder="Evolving Skies, Neo Genesis, 90s basketball" hint="Sets, or a sport and its years. No prices." />
      <fieldset>
        <legend className="font-bold">How is it sorted? <span className="font-normal text-muted">(optional)</span></legend>
        {SORTS.map(([v, label]) => <Radio key={v} name="sort" value={v} defaultChecked={box?.sort === v} label={label} />)}
      </fieldset>
      <Input label="What does it look like?" optional name="name" maxLength={MAX_DIG_NAME} defaultValue={box?.name} placeholder="White box" hint="So people can ask for it." autoComplete="off" />
      <Checkbox name="binder" value="1" defaultChecked={box?.kind === "binder"} label="It is a binder" />
      <KeepTyped id={keep} of={of} />
      <SubmitButton pendingLabel="Saving…">Save</SubmitButton>
    </ActionForm>
  );
}

export function NobodyLists({ who, showId, boxes, offers, className }: { who: number; showId: number; boxes: readonly DigBox[]; offers: ReturnType<typeof boxesToSay>; className?: string }) {
  return (
    <section id="nobody-lists" aria-labelledby="nobody-title" className={className}>
      <h2 id="nobody-title" className="type-title text-xl md:text-2xl">Boxes nobody lists</h2>
      <p className="mt-1 mb-3 leading-snug">Too many cards to list? Say what is on the dividers. People missing cards from those sets are sent to your table to dig.</p>
      {boxes.length > 0 && (
        <ul className="mb-3 divide-y divide-line rounded-xl border border-line bg-surface">
          {boxes.map((b) => (
            <li key={b.key}>
              <details className="group">
                <summary className="flex min-h-14 list-none items-center gap-3 px-4 py-2 [&::-webkit-details-marker]:hidden">
                  <span className="min-w-0 flex-1 leading-snug wrap-anywhere"><b>{b.name || (b.kind === "binder" ? "Binder" : "Box")}</b>: {saysWords(b.says)}, {sortWords(b)}</span>
                  <span className="shrink-0 font-bold underline decoration-2 underline-offset-4 group-open:hidden">Change</span>
                </summary>
                <div className="border-t border-line p-4"><BoxFields box={b} id={b.key} keep={`${who}:box:${b.key}`} of={JSON.stringify(b)} /><ActionForm action={digBoxAction.bind(null, b.key)} className="mt-2"><SubmitButton name="op" value="drop" variant="ghost" className="-ml-3">Take it off my page</SubmitButton></ActionForm></div>
              </details>
            </li>
          ))}
        </ul>
      )}
      {offers.map((o) => (
        <ActionForm key={o.from} action={sayBoxAction.bind(null, showId, o.from)} className="mb-3 rounded-xl border border-line bg-surface p-4">
          <p className="mb-2 leading-snug wrap-anywhere"><b>{o.name}</b>, from your boxes above: {plural(o.cards, "listed card")} from {saysWords(o.box.says)}. More in it than you listed?</p>
          <SubmitButton variant="secondary" pendingLabel="Saving…">Put it on my page<span className="sr-only">: {o.name}</span></SubmitButton>
          {!o.box.name && <p className="mt-2 text-sm text-muted">Its name stays with you, because it says a price.</p>}
        </ActionForm>
      ))}
      {boxes.length < MAX_DIG_BOXES && (
        <StartsOpen open={!boxes.length && !offers.length} className="rounded-xl border border-line bg-surface">
          <summary className="min-h-12 px-4 py-3 font-bold">{boxes.length || offers.length ? "Another box" : "Your box"}</summary>
          <div className="border-t border-line p-4"><BoxFields id={randomUUID().slice(0, 18)} keep={`${who}:box:new`} of={String(boxes.length)} /></div>
        </StartsOpen>
      )}
    </section>
  );
}
