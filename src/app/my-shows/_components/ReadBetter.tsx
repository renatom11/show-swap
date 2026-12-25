import { plural } from "@/components/format";
import { SubmitButton } from "@/components/ui";
import type { ReadAgain } from "@/lib/data";
import { ActionForm } from "../../cards/_components/ActionForm";
import { readAgainAction } from "../actions";

function Side({ word, card }: { word: string; card: { name: string; about: string } }) {
  return (
    <div className="min-w-0 wrap-anywhere">
      <dt className="text-sm text-muted">{word}</dt>
      <dd className="leading-snug"><b>{card.name}</b>{card.about && <span className="block text-sm">{card.about}</span>}</dd>
    </div>
  );
}

/** Older cards that were typed as lines: which kinds were put right, told once, and which names could be. Gone with the answer. */
export function ReadBetter({ found }: { found: ReadAgain | null }) {
  if (!found) return null;
  const { moved, offers } = found, one = offers.length === 1;
  return (
    <section aria-label="Older cards" className="mb-4 divide-y divide-line rounded-xl border border-line-strong bg-surface">
      {moved.length > 0 && (
        <ActionForm action={readAgainAction} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-3 py-2.5 md:px-4">
          <p className="min-w-0 flex-1 basis-48 wrap-anywhere"><b>{plural(moved.length, "card")} moved to Non-sport</b><span className="block text-sm text-muted">{moved.slice(0, 5).join(", ")}{moved.length > 5 && ` and ${moved.length - 5} more`}</span></p>
          <SubmitButton name="op" value="seen" size="sm" variant="secondary" pendingLabel="One moment…">All right</SubmitButton>
        </ActionForm>
      )}
      {offers.length > 0 && (
        <details>
          <summary className="flex min-h-12 cursor-pointer items-center px-3 py-1.5 font-bold underline decoration-line-strong decoration-2 underline-offset-4 md:px-4">{plural(offers.length, "older card")} can be read better</summary>
          <ActionForm action={readAgainAction} className="px-3 pb-3 md:px-4">
            <ul className="mb-3 divide-y divide-line">
              {offers.map((o) => (
                <li key={o.id} className="py-2">
                  <input type="hidden" name="card" value={o.key} />
                  <dl className="grid grid-cols-[repeat(auto-fit,minmax(min(8.5rem,100%),1fr))] gap-x-4 gap-y-1"><Side word="Now" card={o.was} /><Side word="Better" card={o.is} /></dl>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap gap-2">
              <SubmitButton name="op" value="yes" pendingLabel="Changing…">Change {one ? "it" : `all ${offers.length}`}</SubmitButton>
              <SubmitButton name="op" value="no" variant="secondary" pendingLabel="One moment…">Leave {one ? "it" : "them"} as {one ? "it is" : "they are"}</SubmitButton>
            </div>
          </ActionForm>
        </details>
      )}
    </section>
  );
}
