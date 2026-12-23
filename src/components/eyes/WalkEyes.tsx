import { ActionForm } from "@/app/cards/_components/ActionForm";
import { lookerAction, offerAction } from "@/app/eyes/actions";
import { EyeIcon } from "@/components/icons";
import { Button, SubmitButton } from "@/components/ui";
import type { WalkEyes as Eyes } from "@/lib/data";
import { itemsText } from "@/lib/eyes/items";

/** The small extra on the stop they are about to make: one card, for somebody who is not there. */
export function EyesOnStop({ eyes, className = "" }: { eyes: Eyes; className?: string }) {
  const { offer: o, taken } = eyes;
  if (taken) {
    return (
      <div className={className}>
        <p className="font-bold wrap-anywhere">You said you’d look at the {taken.name}{taken.booth && ` at ${taken.booth}`} for somebody.</p>
        <Button href={`/eyes/${taken.id}`} size="sm" className="mt-2">Say what you see</Button>
      </div>
    );
  }
  if (!o) return null;
  const booth = o.booth || o.card.vendor_name;
  const lead = o.how === "at" ? `While you’re at ${booth}:` : o.how === "past" ? `On the way you walk right past ${booth}:` : `${booth} is a few steps from ${o.from}:`;
  return (
    <section aria-label="A look for somebody else" className={className}>
      <p className="flex gap-2.5 text-lg leading-snug">
        <EyeIcon className="mt-0.5 size-5 shrink-0" />
        <span className="min-w-0 wrap-anywhere"><b>{lead}</b> someone far away is dreaming about the {o.card.name}. Take a look for them?</span>
      </p>
      <p className="mt-1 text-sm text-muted">{o.items.length ? `They ask about ${itemsText(o.items)}${o.has_question ? ", and have one question" : ""}.` : "They have one question about it."} It takes a minute.</p>
      {o.after_it && <p className="mt-1 text-sm font-semibold">You’re after this card yourself. That’s fine: they will read it next to your answer.</p>}
      <ActionForm action={offerAction.bind(null, o.id)} className="mt-2 flex flex-wrap items-center gap-2">
        <SubmitButton name="op" value="yes" size="sm">I’ll take a look</SubmitButton>
        <SubmitButton name="op" value="no" size="sm" variant="ghost">Not this time</SubmitButton>
      </ActionForm>
    </section>
  );
}

/** Offering, and taking it back. At the foot of the walk. */
export function LookerSwitch({ showId, on }: { showId: number; on: boolean }) {
  return (
    <ActionForm action={lookerAction.bind(null, showId, !on)} className="mt-8 rounded-xl border border-line bg-surface p-4">
      <p className="font-bold">{on ? "You offered to look at a card for someone if you’re passing" : "I’ll look at a card for someone if I’m passing"}</p>
      <p className="mt-0.5 text-sm text-muted">{on ? "You see one here when it is on your way. No alerts." : "People who can’t be here ask for a second pair of eyes. You only see one when that booth is on your way."}</p>
      <SubmitButton variant={on ? "ghost" : "secondary"} size="sm" className={on ? "-ml-3" : "mt-3"} pendingLabel="Saving…">{on ? "Stop asking me" : "Count me in"}</SubmitButton>
    </ActionForm>
  );
}
