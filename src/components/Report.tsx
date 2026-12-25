import Link from "@/components/Link";
import { blockAction, reportAction, unblockAction } from "@/app/account/people-actions";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import { cx } from "@/components/cx";
import { SubmitButton, Textarea } from "@/components/ui";
import type { ReportKind } from "@/lib/data";

const QUIET = "flex min-h-11 w-fit cursor-pointer items-center text-sm text-muted underline underline-offset-4";

export interface ReportProps {
  kind: ReportKind;
  /** The row's own id, see REPORT_KINDS. */
  id: number;
  label?: string;
  /** Second looks: it is hidden from everybody until somebody has looked at it. */
  hides?: boolean | "words";
  /** Where to come back to. Given when nobody is signed in: then this is a link to do that first. */
  signInFrom?: string;
  /** They reported it already, and nobody has decided yet. */
  reported?: boolean;
  /** At a table of a show: they can choose that its organizer reads it too. Not offered when it is the organizer's own table, or they are the organizer. */
  organizer?: boolean;
  className?: string;
}
/** A quiet "Report", with room for a few words. What happens then: src/lib/data/reports.ts. */
export function Report({ kind, id, label = "Report", hides, signInFrom, reported, organizer, className }: ReportProps) {
  if (signInFrom) return <Link href={`/signin?next=${encodeURIComponent(signInFrom)}`} rel="nofollow" className={cx(QUIET, className)}>{label}</Link>;
  if (reported) return <p role="status" className={cx("flex min-h-11 items-center text-sm text-muted", className)}>You reported this. Somebody will look at it.</p>;
  return (
    <details className={cx("max-w-md text-sm", className)}>
      <summary className={QUIET}>{label}</summary>
      <ActionForm action={reportAction.bind(null, kind, id)} className="space-y-3 pb-3">
        <Textarea name="why" rows={2} maxLength={300} label="What is wrong with it?" optional />
        <p className="text-muted">
          {hides === "words" ? "What they wrote and their photos are hidden until the people who run ShowSwap have looked at it. What they ticked stays: it is about your own card, so you cannot take it away yourself." : hides ? "It is hidden from everybody until the people who run ShowSwap have looked at it. If they already did, it stays as it is until they look again." : "The people who run ShowSwap will look at it."} Whoever it belongs to is not told who reported it.
        </p>
        {organizer && (
          <label className="flex min-h-11 items-start gap-3">
            <input type="checkbox" name="organizer" value="1" className="mt-0.5 size-6 shrink-0 accent-primary" />
            <span className="leading-snug">Also tell the show’s organizer. They read your words and which table it is, not your name. If you write who you are, they read that too.</span>
          </label>
        )}
        <SubmitButton variant="secondary" size="sm" pendingLabel="Sending…">Send the report</SubmitButton>
      </ActionForm>
    </details>
  );
}

/** "Block Casey", with what that means before it happens. */
export function BlockPerson({ id, name, blocked, className }: { id: number; name: string; blocked: boolean; className?: string }) {
  if (blocked) {
    return (
      <ActionForm action={unblockAction.bind(null, id)} className={className}>
        <SubmitButton variant="secondary" size="sm" pendingLabel="One moment…">Unblock {name}</SubmitButton>
      </ActionForm>
    );
  }
  return (
    <details className={cx("max-w-md text-sm", className)}>
      <summary className={QUIET}>Block {name}</summary>
      <p className="mb-3">
        Neither of you can message the other, ask for a hold or propose a trade, and ShowSwap will not bring you together in a trade loop or a split lot. Holds and trades that are open between you end now. {name} is not told.
      </p>
      <ActionForm action={blockAction.bind(null, id)} className="pb-3">
        <SubmitButton variant="danger" size="sm" pendingLabel="Blocking…">Block {name}</SubmitButton>
      </ActionForm>
    </details>
  );
}
