import { plural } from "@/components/format";
import { Radio, SubmitButton } from "@/components/ui";
import type { Twice } from "@/lib/data";
import { ActionForm } from "../../cards/_components/ActionForm";
import { twiceAction } from "../actions";

/** Cards that came in a second time, because a list was pasted again after lines were read better. One question for all of them, and Undo after it. */
export function TwiceHere({ found }: { found: Twice | null }) {
  if (!found) return null;
  const { pairs, undo } = found, n = pairs.length, differ = pairs.filter((p) => !p.sold && p.was !== p.list), sold = pairs.filter((p) => p.sold);
  if (!n) return (
    <ActionForm action={twiceAction} className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-line-strong bg-surface px-3 py-2.5 md:px-4">
      <p className="min-w-0 flex-1 basis-48"><b>{plural(undo, "card")}</b> you had twice {undo === 1 ? "is" : "are"} there once now.</p>
      <SubmitButton name="op" value="undo" variant="secondary" pendingLabel="One moment…">Undo</SubmitButton>
      <SubmitButton name="op" value="seen" variant="secondary" pendingLabel="One moment…">All right</SubmitButton>
    </ActionForm>
  );
  return (
    <section aria-labelledby="twice-title" className="mb-4 rounded-xl border-2 border-ink bg-surface px-3 py-3 md:px-4">
      <h2 id="twice-title" className="type-title text-lg">You have {plural(n, "card")} twice. Keep one of each?</h2>
      <p className="mt-1 leading-snug">{n === 1 ? "It" : "They"} came in again with a list that is read better now.</p>
      <ActionForm action={twiceAction} className="mt-2 space-y-3">
        {pairs.map((p) => <input key={p.old} type="hidden" name="card" value={p.old} />)}
        <details>
          <summary className="min-h-11 content-center font-bold underline decoration-line-strong decoration-2 underline-offset-4">Which ones</summary>
          <ul className="divide-y divide-line">{pairs.map((p) => <li key={p.old} className="py-1.5 wrap-anywhere"><b>{p.name}</b> <span className="text-sm">{p.about}</span></li>)}</ul>
        </details>
        {sold.length > 0 && <p className="leading-snug wrap-anywhere"><b>You sold {sold.map((p) => p.name).join(", ")}.</b> {sold.length === 1 ? "It stays" : "They stay"} sold, and the second one goes.</p>}
        {differ.length > 0 && (
          <fieldset>
            <legend className="font-bold">How many do you have?</legend>
            <Radio name="copies" value="was" defaultChecked label={differ.map((p) => `${p.name} ${p.was}`).join(", ")} hint="As in your cards before" />
            <Radio name="copies" value="list" label={differ.map((p) => `${p.name} ${p.list}`).join(", ")} hint="As on the list" />
          </fieldset>
        )}
        <div className="flex flex-wrap gap-2">
          <SubmitButton name="op" value="one" pendingLabel="One moment…">Keep one of each</SubmitButton>
          <SubmitButton name="op" value="no" variant="secondary" pendingLabel="One moment…">Leave them</SubmitButton>
        </div>
      </ActionForm>
    </section>
  );
}
