import { ActionForm } from "@/app/cards/_components/ActionForm";
import { nameAction } from "@/app/my-shows/[slug]/organizer-actions";
import Link from "@/components/Link";
import { SubmitButton } from "@/components/ui";
import type { NameTwins } from "@/lib/data";

/**
 * Two tables of one show with a similar name: the same line on both pages. It accuses nobody. `ask`: the table whose name this reader may ask
 * the organizer about, because they are at the other one.
 */
export function SameName({ twins, base, ask, className = "" }: { twins: readonly NameTwins[]; base: string; ask?: (t: NameTwins) => number; className?: string }) {
  return twins.map((t) => (
    <div key={t.id} className={`text-sm leading-snug ${className}`} data-same-name>
      <p className="wrap-anywhere">
        Another table here has a similar name: <Link href={`${base}/vendors/${t.id}`} className="py-3 font-bold underline underline-offset-4">{t.name}</Link>{t.booth ? `, booth ${t.booth}` : ", no booth number"}.
      </p>
      {ask && ask(t) > 0 && (
        <ActionForm action={nameAction.bind(null, ask(t))} className="mt-2"><SubmitButton variant="secondary" size="sm" pendingLabel="One moment…">That table uses my name</SubmitButton></ActionForm>
      )}
    </div>
  ));
}
