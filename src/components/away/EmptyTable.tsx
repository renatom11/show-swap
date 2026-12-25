import { awayAction } from "@/app/shows/[slug]/away-actions";
import { cx } from "@/components/cx";
import { SubmitButton } from "@/components/ui";
import { NOT_TODAY, backWords, hasReturn, isNotToday } from "@/lib/away";
import type { BoothBreak, MyTime, WalkInstead } from "@/lib/data";
import { AwayForm } from "./AwayForm";
import { BackIn } from "./AwayTag";

const strip = "bg-reserved-bg text-reserved-fg";
/** Sits on the coloured strip in both themes. */
const plain = "border-2 border-line-strong bg-surface text-ink";

export interface EmptyTableProps {
  showId: number;
  vendorName: string;
  away: BoothBreak;
  now: number;
  /** They have asked to hear about it. Null: nobody is signed in. */
  reminded: boolean | null;
  /** The nearest other stop on their walk. `next`: it already comes next. */
  instead?: (WalkInstead & { next: boolean }) | null;
  /** They have a confirmed time with this vendor right now. */
  mine?: MyTime | null;
  /** Offer "I’m at the booth", so that the vendor hears that somebody came. */
  arrive?: boolean;
  signInHref?: string;
  id?: string;
  className?: string;
}
/** At a table nobody is at: how long, who is there instead, what else is close, and a reminder. */
export function EmptyTable({ showId, vendorName, away, now, reminded, instead, mine, arrive, signInHref, id, className }: EmptyTableProps) {
  const act = awayAction.bind(null, showId, away.show_vendor_id), today = !isNotToday(away);
  return (
    <section id={id} aria-label={`${vendorName} is away from the table`} className={cx(" px-4 py-3.5 md:px-5", strip, className)}>
      <p className="type-title text-xl">{today ? <BackIn until={away.until} now={now} /> : backWords(away.about)}</p>
      {today
        ? <p className="mt-0.5 leading-snug wrap-anywhere">{vendorName} stepped away and said about {away.about}.{away.stand_in && <b> {away.stand_in} is watching the table.</b>}</p>
        : <p className="mt-0.5 leading-snug wrap-anywhere">{away.about === NOT_TODAY ? "Holds and numbers" : "Holds"} here stay as they are. You can still message {vendorName}.</p>}
      {mine && <p className="mt-2 leading-snug font-bold wrap-anywhere">{mine.text}{mine.answer === "wait" && " They know that you wait."}</p>}
      {mine && today && mine.answer !== "later" && (mine.later || mine.answer === "") && (
        <AwayForm action={act} className="mt-2.5 flex flex-wrap gap-2">
          {mine.answer === "" && <SubmitButton name="op" value="wait" size="md">I’ll wait</SubmitButton>}
          {mine.later && <SubmitButton name="op" value="later" size="md" variant="secondary" className={plain}>I’ll come after {mine.later}</SubmitButton>}
        </AwayForm>
      )}
      {instead && (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <p className="min-w-0 leading-snug wrap-anywhere">
            {instead.next ? "Next on your walk" : "Your nearest other stop"}: <b>{instead.vendor_name}</b>{instead.booth && `, booth ${instead.booth}`}{instead.steps !== null && `, about ${instead.steps} steps`}.
          </p>
          {!instead.next && (
            <AwayForm action={awayAction.bind(null, showId, instead.show_vendor_id)}>
              <SubmitButton name="op" value="first" size="md" variant="secondary" className={plain}>Go there first</SubmitButton>
            </AwayForm>
          )}
        </div>
      )}
      {!hasReturn(away.about) ? null : reminded === null ? signInHref && <p className="mt-2"><a href={signInHref} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">Sign in to hear when they’re back</a></p> : (
        <AwayForm action={act} className="mt-2.5 flex flex-wrap items-center gap-2">
          {reminded
            ? <><p className="font-bold">We’ll tell you when they’re back.</p><SubmitButton name="op" value="forget" variant="ghost" size="md" className="px-2! text-inherit! hover:bg-transparent!">Never mind</SubmitButton></>
            : <SubmitButton name="op" value="remind" size="md" variant="secondary" className={plain}>Remind me here when they’re back</SubmitButton>}
          {arrive && <SubmitButton name="op" value="here" size="md" variant="ghost" className="px-2! text-inherit! hover:bg-transparent!">I’m at the booth now</SubmitButton>}
        </AwayForm>
      )}
    </section>
  );
}

/** On the way to a booth that has just been left. The route stays as it is until they say so. */
export function JustLeft({ showId, vendorName, away, instead, onMap }: { showId: number; vendorName: string; away: BoothBreak; instead: WalkInstead | null; onMap: boolean }) {
  return (
    <div className={cx("px-4 py-3 md:px-5", strip)}>
      <p className="leading-snug font-bold wrap-anywhere">{vendorName} has stepped away. Back about {away.about}.{away.stand_in && ` ${away.stand_in} is watching the table.`}</p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {instead && (
          <AwayForm action={awayAction.bind(null, showId, instead.show_vendor_id)}>
            <SubmitButton name="op" value="first" size="md" variant="secondary" className={plain}>See {instead.vendor_name} first</SubmitButton>
          </AwayForm>
        )}
        {onMap && (
          <AwayForm action={awayAction.bind(null, showId, away.show_vendor_id)}>
            <SubmitButton name="op" value="here" size="md" variant="ghost" className="px-2! text-inherit! hover:bg-transparent!">I’m at the booth now</SubmitButton>
          </AwayForm>
        )}
      </div>
    </div>
  );
}
