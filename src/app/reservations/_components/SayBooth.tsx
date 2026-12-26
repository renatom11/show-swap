import Link from "@/components/Link";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import { BoothField } from "@/app/my-shows/_components/BoothField";
import { SubmitButton } from "@/components/ui";
import { getShowMap } from "@/lib/data";
import type { Show } from "@/lib/types";
import { sayBoothAction } from "../actions";

/** For a vendor who answers holds at a show that is open, and whose table has no number: nobody finds it. */
export function SayBooth({ reg, show }: { reg: number; show: Pick<Show, "id" | "name"> }) {
  return (
    <section className="rounded-xl border-2 border-line-strong bg-surface p-4" data-say-booth>
      <h3 className="type-title text-lg wrap-anywhere">Where is your table at {show.name}?</h3>
      <p className="mt-1 mb-3">You have no booth number here yet, so whoever you hold a card for can’t find you.</p>
      <ActionForm action={sayBoothAction.bind(null, reg)} className="max-w-sm space-y-3">
        <BoothField labels={getShowMap(show.id)?.booths.map((b) => b.label)} hint="It stands on your table or on your papers." />
        <SubmitButton pendingLabel="Saving…">Save the number</SubmitButton>
      </ActionForm>
      <Link href={`/inbox/new?organizer=${show.id}`} className="inline-flex min-h-11 items-center underline underline-offset-4">I don’t know it: ask the organizer</Link>
    </section>
  );
}
