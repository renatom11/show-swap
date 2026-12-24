import Link from "@/components/Link";
import { SubmitButton } from "@/components/ui";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import { helpAction } from "@/app/shows/[slug]/help/actions";
import { andList } from "@/lib/along/words";
import type { MyHelp } from "@/lib/data";

/** One line on My case: who helps, or how somebody could. */
export function Helping({ help, showId, slug }: { help: MyHelp | null; showId: number; slug: string }) {
  const href = `/shows/${slug}/help?mine=1`, line = "flex min-h-11 items-center gap-3 px-1 font-bold underline decoration-line-strong decoration-2 underline-offset-4";
  if (help && (help.helpers.length || help.code || help.done.length)) {
    const n = help.helpers.length, last = help.done[0];
    return (
      <p className="mt-1"><Link href={href} className={line}>
        <span className="min-w-0 wrap-anywhere">{n ? `${andList(help.helpers.map((h) => h.name))} ${n > 1 ? "are" : "is"} helping at your table` : help.code ? "Your code for a helper" : "What your helper did today"}{n > 0 && last ? `, last at ${last.time}` : ""}</span>
      </Link></p>
    );
  }
  return (
    <details className="mt-1">
      <summary className="flex min-h-11 cursor-pointer items-center px-1 font-bold underline decoration-line-strong decoration-2 underline-offset-4">Someone helping today?</summary>
      <p className="mb-3 px-1">They scan a code with their own phone. Then they can find cards, answer holds and mark cards sold at this table, and you see what they did. No password to share.</p>
      <ActionForm action={helpAction.bind(null, "code", showId, 0)}><SubmitButton pendingLabel="One moment…">Show my code</SubmitButton></ActionForm>
    </details>
  );
}
