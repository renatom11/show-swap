import { ActionForm } from "@/app/cards/_components/ActionForm";
import { plural } from "@/components/format";
import { SubmitButton } from "@/components/ui";
import type { SentToMe, mySent } from "@/lib/data";
import { theyCameAction } from "./actions";

const COUNT = ["", "One", "Two", "Three", "Four", "Five"];

/** Who sent somebody to this table today, and what became of the people this vendor sent. Seen by nobody else. */
export function SentOver({ sent, mine, showId, timezone }: { sent: SentToMe[]; mine: ReturnType<typeof mySent>; showId: number; timezone: string }) {
  if (!sent.length && !mine.sent) return null;
  const clock = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone: timezone });
  return (
    <section id="sent" aria-labelledby="sent-title" className="mt-8 scroll-mt-24">
      <h2 id="sent-title" className="type-title mb-2 text-xl">Sent from table to table</h2>
      {sent.length > 0 && (
        <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
          {sent.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-3 md:px-4">
              <p className="min-w-0 flex-1 basis-52 leading-snug wrap-anywhere">
                <b>{s.vendor}</b>{s.booth && ` (${s.booth})`} sent someone to you for the <b>{s.card}</b> <span className="whitespace-nowrap text-muted">at {clock.format(new Date(s.at))}</span>
              </p>
              <ActionForm action={theyCameAction.bind(null, showId, s.id, !s.came)} className={s.came ? "flex flex-wrap items-center gap-x-3" : undefined}>
                {s.came && <span className="font-bold">You said thank you.</span>}
                <SubmitButton variant={s.came ? "ghost" : "secondary"} size="sm" className={s.came ? "px-0!" : undefined} pendingLabel="…">{s.came ? "Take it back" : "They came: say thank you"}</SubmitButton>
              </ActionForm>
            </li>
          ))}
        </ul>
      )}
      {mine.sent > 0 && (
        <p className="mt-2 text-muted">
          You sent {plural(mine.sent, "person", "people")} to other tables today.{" "}
          {mine.came.length > 0 && `${mine.came.length === 1 ? mine.came[0] : `${COUNT[mine.came.length] ?? mine.came.length} vendors`} said thank you: somebody came.`}
        </p>
      )}
    </section>
  );
}
