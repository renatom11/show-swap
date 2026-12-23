import { thankEyesAction } from "@/app/eyes/actions";
import { timeAgo } from "@/app/inbox/_lib/time";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import { Report } from "@/components/Report";
import { Badge, SubmitButton, type BadgeTone } from "@/components/ui";
import type { EyesAnswer, EyesView } from "@/lib/data";
import { ITEMS, PHOTO_DAYS, type Verdict } from "@/lib/eyes/items";

const TONE: Record<Verdict, BadgeTone> = { good: "sale", soso: "reserved", bad: "sold", unsure: "neutral" };

/** What one person saw. */
export function ReportCard({ view, answer: a }: { view: EyesView; answer: EyesAnswer }) {
  const who = a.mine ? "What you saw" : a.role === "vendor" ? `${a.name} says` : a.name ? `${a.name} went to look` : "Somebody went to look";
  if (a.hidden) return <p className="rounded-xl border border-line bg-surface p-4 text-muted">{a.mine ? "Your answer" : "An answer"} was reported and is hidden.</p>;
  return (
    <section className="overflow-hidden rounded-xl border-2 border-line-strong bg-surface">
      <header className="flex flex-wrap items-baseline justify-between gap-x-3 border-b border-line bg-sunken px-4 py-3">
        <h2 className="type-title text-lg wrap-anywhere">{who}</h2>
        <p className="text-sm text-muted">{timeAgo(a.created_at)}</p>
      </header>
      {a.role === "vendor" && !a.mine && <p className="border-b border-line px-4 py-2 text-sm text-muted">It is their own card.</p>}
      {a.after_it && <p className="border-b border-line bg-reserved-bg px-4 py-2 font-semibold text-reserved-fg">{a.name} is after this card too. They were told you would read that here.</p>}
      {view.items.length > 0 && (
        <dl className="divide-y divide-line px-4">
          {view.items.map((i) => {
            const v = a.verdicts[i];
            return v && (
              <div key={i} className="flex items-center justify-between gap-3 py-2.5">
                <dt className="font-semibold">{ITEMS[i].label}</dt>
                <dd className="text-right"><Badge tone={TONE[v]} className="px-2! py-1! text-base! leading-5!">{ITEMS[i].answers[v]}</Badge></dd>
              </div>
            );
          })}
        </dl>
      )}
      <div className="space-y-3 border-t border-line p-4 empty:hidden">
        {a.trimmed && <p className="text-muted">{a.mine ? "What you wrote" : "What they wrote"} was reported, so the words and any photos are hidden for now.{view.items.length > 0 && " The rest of the answer stands."}</p>}
        {a.note && <p className="text-lg leading-snug wrap-anywhere">“{a.note}”</p>}
        {a.photos.length > 0 && (
          <ul className="flex flex-wrap gap-3">
            {a.photos.map((p, i) => (
              <li key={p.id}>
                <a href={`/eyes/photo/${p.id}`} target="_blank" rel="noopener">
                  {/* Private and never stored, so not through the image optimizer. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/eyes/photo/${p.id}`} width={p.width} height={p.height} alt={`Photo ${i + 1} of ${view.name}: open it large`} className="h-40 w-auto max-w-full rounded-lg border border-line object-contain" />
                </a>
              </li>
            ))}
          </ul>
        )}
        {a.photo_count > 0 && <p className="text-sm text-muted">{a.photos.length ? `Photos are deleted after ${PHOTO_DAYS} days.` : `The photos were deleted after ${PHOTO_DAYS} days.`}</p>}
        {view.role === "asker" && a.role === "looker" && (a.thanked ? <p className="font-bold">You said thank you.</p> : (
          <ActionForm action={thankEyesAction.bind(null, a.id)}><SubmitButton pendingLabel="Sending…">Say thank you</SubmitButton></ActionForm>
        ))}
        {!a.mine && !(a.trimmed && view.role === "vendor") && <Report kind="eyes_answer" id={a.id} label="Report this" hides={view.role === "vendor" ? "words" : true} />}
      </div>
    </section>
  );
}
