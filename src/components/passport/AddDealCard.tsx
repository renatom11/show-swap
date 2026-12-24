import Link from "@/components/Link";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import { claimDealAction } from "@/app/handover/actions";
import { SubmitButton } from "@/components/ui";
import type { DealCard } from "@/lib/data";
import { PutOut } from "./PutOut";

/** After a finished reservation, trade or loop: the card goes straight into the receiver's collection, and out on their table if they have one. */
export function AddDealCard({ cards, className }: { cards: readonly DealCard[]; className?: string }) {
  if (!cards.length) return null;
  return (
    <ul className={`space-y-3 ${className ?? ""}`}>
      {cards.map((d) => (
        <li key={d.deal}>
          {d.card_id !== null ? (
            <Link href={`/cards/${d.card_id}`} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4 wrap-anywhere">{d.name} is in your cards</Link>
          ) : (
            <ActionForm action={claimDealAction.bind(null, d.deal)}>
              <SubmitButton pendingLabel="Adding…" className="max-w-full">Add {d.name} to my cards</SubmitButton>
            </ActionForm>
          )}
          {d.place && <PutOut place={d.place} of={d.card_id ?? d.deal} name={d.name} lead={d.card_id === null ? "Or add it and put it out on your table" : undefined} className="mt-2" />}
        </li>
      ))}
    </ul>
  );
}
