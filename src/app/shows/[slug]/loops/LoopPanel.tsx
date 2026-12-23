import Link from "@/components/Link";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import { cx } from "@/components/cx";
import { LoopRing, LoopSentence } from "@/components/loops/LoopRing";
import { MissingNote } from "@/components/missing/MissingNote";
import { SubmitButton } from "@/components/ui";
import type { LoopView } from "@/lib/data";
import { loopAction } from "./actions";

const BAND = { asked: "bg-reserved-bg text-reserved-fg", agreed: "bg-sale-bg text-sale-fg", waiting: "bg-sunken", done: "bg-trade-bg text-trade-fg" };

/** One loop: what goes round, how fair it is, where it would meet, and the one or two things the viewer can do. */
export function LoopPanel({ loop: l, showId, slug }: { loop: LoopView; showId: number; slug: string }) {
  const size = l.people.length;
  const others = size - 1;
  const notice = l.people[others].gives.missing;
  const act = loopAction.bind(null, showId, { id: l.id, key: l.key });
  const table = l.meet && (l.meet.me ? "your table" : `${l.meet.booth ? `booth ${l.meet.booth}, ` : ""}${l.meet.vendor_name}`);
  const band =
    l.status === "agreed" ? { tone: BAND.agreed, title: `Everyone is in${l.meet?.when ? `: ${l.meet.when}` : ""}`, text: table ? `Meet at ${table}.` : "" }
    : l.status === "open" && l.mine ? { tone: BAND.waiting, title: `${l.yes} of ${size} have said yes`, text: `The rest can answer until ${l.answer_by}. Nothing is held yet.` }
    : l.status === "open" ? { tone: BAND.asked, title: l.yes === others ? "Only your yes is missing" : `${l.yes} of ${size} have said yes`, text: `Answer by ${l.answer_by}.` }
    : null;
  return (
    <article id={l.id === null ? undefined : `loop-${l.id}`} className="min-w-0 overflow-hidden rounded-xl border-2 border-line-strong bg-surface">
      {band && (
        <div className={cx("px-4 py-2.5", band.tone)}>
          <h3 className="type-title text-lg">{band.title}</h3>
          <p className="text-sm font-semibold wrap-anywhere">{band.text}</p>
        </div>
      )}
      <div className="p-4">
        {!band && <h3 className="sr-only">{size === 2 ? "Straight swap" : "Three-way trade"} for {l.people[others].gives.name}</h3>}
        <LoopRing people={l.people}>{size === 2 ? "Straight swap" : "Three-way trade"}</LoopRing>
        <LoopSentence people={l.people} titles={l.people.map((p) => p.gives.title)} className="mt-4 leading-snug wrap-anywhere" />
        <p className="mt-2 text-sm text-muted">
          {l.balance.lines.join(" ")}{!l.balance.even && " Any cash difference is settled at the table."}
        </p>
        {!band && table && <p className="mt-2 text-sm text-muted">You would {size === 3 && "all "}meet at <b className="text-ink">{table}</b>{size === 3 && !l.meet!.me && ", who has the most valuable card in it"}.</p>}
        {l.status === "agreed" && (
          <p className="mt-3 font-bold">
            Bring your {l.people[0].gives.name}.{" "}
            {l.meet && !l.meet.me && <Link href={`/shows/${slug}/walk`} className="underline decoration-2 underline-offset-4">It is on your walk</Link>}
          </p>
        )}
        {notice && l.status !== "done" && <MissingNote notice={notice} named className="mt-4" />}
        <ActionForm action={act} className="mt-4">
          <div className="flex flex-wrap gap-2">
            {l.can_finish && <SubmitButton name="op" value="done" className="flex-1" pendingLabel="Marking…">Cards swapped</SubmitButton>}
            {(l.status === "found" || (l.status === "open" && !l.mine)) && <SubmitButton name="op" value="yes" className="flex-1" pendingLabel="Saying yes…">I’m in</SubmitButton>}
            <SubmitButton name="op" value="no" variant={l.status === "found" || !l.mine ? "secondary" : "ghost"} className={l.status === "found" || !l.mine ? undefined : "px-1!"}>
              {l.status === "agreed" ? "Call it off" : l.status === "open" && l.mine ? "Take my yes back" : "Not for me"}
            </SubmitButton>
          </div>
          {l.can_finish && <p className="mt-2 text-sm text-muted">Tap “Cards swapped” once everything has gone round. It marks the vendors’ cards as traded.</p>}
        </ActionForm>
      </div>
    </article>
  );
}
