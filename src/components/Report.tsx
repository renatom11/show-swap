import Link from "@/components/Link";
import { blockAction, reportAction, tellOrganizerAction, unblockAction } from "@/app/account/people-actions";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import { cx } from "@/components/cx";
import { OpensInView } from "@/components/OpensInView";
import { blockedAt } from "@/components/sender";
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
  reported?: boolean | { words: string; both: boolean } | null;
  /** At a table of a show: they can choose that its organizer reads it too. Not offered when it is the organizer's own table, or they are the organizer. */
  organizer?: boolean;
  className?: string;
}
/** A quiet "Report", with room for a few words. What happens then: src/lib/data/reports.ts. */
export function Report({ kind, id, label = "Report", hides, signInFrom, reported, organizer, className }: ReportProps) {
  if (signInFrom) return <Link href={`/signin?next=${encodeURIComponent(signInFrom)}`} rel="nofollow" className={cx(QUIET, className)}>{label}</Link>;
  const said = typeof reported === "object" && reported ? reported : null;
  if (reported && !said) return <p role="status" className={cx("flex min-h-11 items-center text-sm text-muted", className)}>You reported this. Only the people who run ShowSwap read it.</p>;
  if (said) {
    return (
      <div className={cx("max-w-md text-sm", className)}>
        <p role="status" className="flex min-h-11 items-center text-muted">You reported this. {said.both ? "The people who run ShowSwap and the show’s organizer read this. The organizer does not read your name." : "Only the people who run ShowSwap read this."}</p>
        {organizer && !said.both && (
          <ActionForm action={tellOrganizerAction.bind(null, kind, id)} className="pb-1">
            <SubmitButton variant="secondary" size="sm" pendingLabel="Telling…">Tell the organizer too</SubmitButton>
            <p className="mt-1 text-muted">They read your words and which table it is, not your name.</p>
          </ActionForm>
        )}
        <Form kind={kind} id={id} label="Change what you wrote" hides={hides} organizer={organizer} said={said} />
      </div>
    );
  }
  return <Form kind={kind} id={id} label={label} hides={hides} organizer={organizer} className={className} />;
}
function Form({ kind, id, label, hides, organizer, said, className }: Pick<ReportProps, "kind" | "id" | "label" | "hides" | "organizer" | "className"> & { said?: { words: string; both: boolean } }) {
  return (
    <OpensInView key={said ? `${said.both}${said.words}` : ""} className={cx("max-w-md text-sm", className)}>
      <summary className={QUIET}>{label}</summary>
      <ActionForm action={reportAction.bind(null, kind, id)} className="space-y-3 pb-3">
        <Textarea name="why" rows={2} maxLength={300} label="What is wrong with it?" optional defaultValue={said?.words} />
        <p className="text-muted">
          {hides === "words" ? "What they wrote and their photos are hidden until the people who run ShowSwap have looked at it. What they ticked stays: it is about your own card, so you cannot take it away yourself." : hides ? "It is hidden from everybody until the people who run ShowSwap have looked at it. If they already did, it stays as it is until they look again." : "The people who run ShowSwap will look at it."} Whoever it belongs to is not told who reported it.
        </p>
        {organizer && (
          <label className="flex min-h-11 items-start gap-3">
            <input type="checkbox" name="organizer" value="1" defaultChecked={said?.both} className="mt-0.5 size-6 shrink-0 accent-primary" />
            <span className="leading-snug">Also tell the show’s organizer. They read your words and which table it is, not your name. If you write who you are, they read that too.</span>
          </label>
        )}
        <SubmitButton variant="secondary" size="sm" pendingLabel="Sending…">{said ? "Send this instead" : "Send the report"}</SubmitButton>
      </ActionForm>
    </OpensInView>
  );
}

/** "Block Casey", with what that means before it happens. */
export function BlockPerson({ id, name, blocked, className }: { id: number; name: string; blocked: boolean; className?: string }) {
  if (blocked) {
    return (
      <ActionForm action={unblockAction.bind(null, id)} className={className}>
        <p id={blockedAt(id)} className="mb-2 max-w-md font-bold wrap-anywhere">You blocked {name}. They are not told.</p>
        <SubmitButton variant="secondary" size="sm" pendingLabel="One moment…">Unblock {name}</SubmitButton>
      </ActionForm>
    );
  }
  return (
    <OpensInView className={cx("max-w-md text-sm", className)}>
      <summary className={QUIET}>Block {name}</summary>
      <p className="mb-3">
        Neither of you can message the other, ask for a hold or propose a trade, and ShowSwap will not bring you together in a trade loop or a split lot. Holds and trades that are open between you end now. {name} is not told.
      </p>
      <ActionForm action={blockAction.bind(null, id)} className="pb-3">
        <SubmitButton variant="danger" size="sm" pendingLabel="Blocking…">Yes, block {name}</SubmitButton>
      </ActionForm>
    </OpensInView>
  );
}
