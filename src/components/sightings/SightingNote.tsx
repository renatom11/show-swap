import Link from "@/components/Link";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import { SubmitButton } from "@/components/ui";
import type { Sighting } from "@/lib/data";
import { cardTitle } from "@/lib/format";
import { sightingText } from "@/lib/worth/words";
import { askSightingAction, withdrawSightingAction } from "./actions";

export interface SightingNoteProps {
  sighting: Sighting;
  /** Null: there is no want for it yet, and asking makes one. */
  wantId: number | null;
  q: string;
  canAsk: boolean;
  className?: string;
}
/** Nobody has it now: where one turned up before, and one tap to ask whoever had it. */
export function SightingNote({ sighting: s, wantId, q, canAsk, className }: SightingNoteProps) {
  return (
    <div className={className}>
      <p>{sightingText(s)}</p>
      <p className="text-sm">
        <Link href={`/shows/${s.card.slug}/cards/${s.card.show_card_id}`} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">See the {cardTitle(s.card)}</Link>
      </p>
      {s.ask && canAsk && (s.ask.asked && wantId !== null ? (
        <ActionForm action={withdrawSightingAction.bind(null, wantId)} className="flex flex-wrap items-center gap-x-3">
          <p className="font-bold">You asked {s.ask.vendor} to bring one to {s.ask.show_name}. You get an alert if it goes in their case.</p>
          <SubmitButton variant="ghost" size="sm" className="px-0!">Take it back</SubmitButton>
        </ActionForm>
      ) : (
        <ActionForm action={askSightingAction.bind(null, wantId, q, s.ask.show_card_id, s.ask.show_id)}>
          <SubmitButton pendingLabel="Asking…">Ask {s.ask.vendor} to bring one to {s.ask.show_name}</SubmitButton>
          <p className="mt-1.5 text-sm text-muted">They hear that someone is looking, not who.</p>
        </ActionForm>
      ))}
    </div>
  );
}
