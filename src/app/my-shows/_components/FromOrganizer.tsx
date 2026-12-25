import { ActionForm } from "@/app/cards/_components/ActionForm";
import { SubmitButton } from "@/components/ui";
import type { FromOrganizer as Said } from "@/lib/data";
import { organizerAction } from "../[slug]/organizer-actions";

const BOX = "mb-4 rounded-xl border-2 border-reserved-fg/40 bg-reserved-bg px-4 py-3 text-reserved-fg";
/** What the organizer changed about this table, until the vendor has answered. Nothing at all most of the time. */
export function FromOrganizer({ id, said }: { id: number; said: Said }) {
  if (!said.fix && !said.gone) return null;
  const act = organizerAction.bind(null, id);
  return (
    <div id="organizer" className="scroll-mt-24">
      {said.gone && (
        <section aria-label="Not at the table today" className={BOX}>
          <p className="type-title text-lg">Visitors read: not at the table today</p>
          <p className="leading-snug">The organizer said at {said.gone} that nobody is at your table. Your cards, holds and numbers are as you left them.</p>
          <ActionForm action={act} className="mt-2"><SubmitButton name="op" value="here" pendingLabel="One moment…">We are here</SubmitButton></ActionForm>
        </section>
      )}
      {said.fix && (
        <section aria-label="Your booth number was changed" className={BOX}>
          <p className="type-title text-lg wrap-anywhere">Your booth number is {said.fix.now} now</p>
          <p className="leading-snug wrap-anywhere">The organizer changed it at {said.fix.when}. It was {said.fix.was}{!said.fix.back && ", which is not on the show’s map"}.</p>
          <ActionForm action={act} className="mt-2 flex flex-wrap gap-2">
            <SubmitButton name="op" value="right" pendingLabel="One moment…">{said.fix.now} is right</SubmitButton>
            {said.fix.back ? <SubmitButton name="op" value="back" variant="secondary" className="border-2 border-line-strong bg-surface text-ink" pendingLabel="One moment…">Put {said.fix.was} back</SubmitButton>
              : <a href="#booth" className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">Type another number</a>}
          </ActionForm>
        </section>
      )}
    </div>
  );
}
/** Under the booth details, once the organizer has written to all vendors. */
export function OrganizerNotes({ id, said }: { id: number; said: Said }) {
  if (!said.notes && !said.hush) return null;
  return (
    <ActionForm action={organizerAction.bind(null, id)} className="mt-4 border-t border-line pt-4">
      <p className="mb-2">{said.hush ? "You get no notes from this show’s organizer. You still hear when they change your table." : "This show’s organizer can send a short note to all vendors."}</p>
      <SubmitButton name="op" value={said.hush ? "hear" : "hush"} variant="secondary" size="sm" pendingLabel="One moment…">{said.hush ? "Get their notes again" : "No more of these notes"}</SubmitButton>
    </ActionForm>
  );
}
