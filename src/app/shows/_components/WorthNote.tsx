import { ActionForm } from "@/app/cards/_components/ActionForm";
import { cx } from "@/components/cx";
import { SubmitButton } from "@/components/ui";
import type { ShowPlan, ShowWorth } from "@/lib/data";
import type { Show } from "@/lib/types";
import { planShowAction } from "../plan";

export interface WorthNoteProps {
  show: Pick<Show, "id" | "name">;
  /** Missing: too far, or nothing to go by. */
  worth?: ShowWorth;
  plan?: ShowPlan;
  /** They have a booth there, so there is nothing to decide. */
  vending: boolean;
}
/** On the card of a show: is it worth the drive, and what they decided. */
export function WorthNote({ show, worth, plan, vending }: WorthNoteProps) {
  return (
    <>
      {worth && (
        <div className="mt-3 border-t border-line pt-3">
          <p className={cx("leading-snug", worth.tone === "worth" || worth.tone === "some" ? "font-bold" : "font-semibold")}>{worth.text}</p>
          <p className="mt-1 text-sm text-muted">{worth.how}</p>
        </div>
      )}
      {vending ? (
        <p className="mt-3 text-sm font-semibold">You have a booth here.</p>
      ) : (
        <ActionForm action={planShowAction.bind(null, show.id)} className="relative z-10 mt-3 flex w-fit flex-wrap items-center gap-2">
          {plan ? (
            <>
              <span className="text-sm font-bold">{plan === "going" ? "✓ You’re going" : "Too far for you"}</span>
              <SubmitButton name="plan" value="" variant="ghost" size="sm">Undo<span className="sr-only">: {show.name}</span></SubmitButton>
            </>
          ) : (
            <>
              <SubmitButton name="plan" value="going" variant="secondary" size="sm">I’m going<span className="sr-only"> to {show.name}</span></SubmitButton>
              <SubmitButton name="plan" value="far" variant="ghost" size="sm">Too far<span className="sr-only">: {show.name}</span></SubmitButton>
            </>
          )}
        </ActionForm>
      )}
    </>
  );
}
