import { ActionForm } from "@/app/cards/_components/ActionForm";
import { SubmitButton } from "@/components/ui";
import type { FormState } from "@/app/cards/_lib/options";

/** What it means, and the second tap. Below the table itself, and beside a name that is not on the organizer's list. */
export function TakeOff({ name, action }: { name: string; action: (prev: FormState, form: FormData) => Promise<FormState> }) {
  return (
    <ActionForm action={action} className="rounded-lg border border-line p-3">
      <p className="mb-3 wrap-anywhere">{name}’s table and cards go off every page of this show, and people waiting in its line lose their number. {name} reads that you did it. Their cards, holds and messages stay with them. They cannot join again until you let them back, and nobody else can use this name or number until you free it. You can do both here.</p>
      <SubmitButton variant="danger" className="wrap-anywhere" pendingLabel="One moment…">Take {name} off this show</SubmitButton>
    </ActionForm>
  );
}
