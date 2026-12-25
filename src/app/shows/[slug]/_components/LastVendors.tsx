import Link from "@/components/Link";
import { plural } from "@/components/format";
import { lastVendors } from "@/lib/data";
import type { Show } from "@/lib/types";

/** For the organizer of a show made from an earlier one: who had a table then and has none now. */
export function LastVendors({ show }: { show: Show }) {
  const last = lastVendors(show.organizer_id, show);
  if (!last?.vendors.length) return null;
  return (
    <details className="mt-4 border-t border-line pt-2">
      <summary className="flex min-h-11 w-fit cursor-pointer items-center font-bold underline underline-offset-4">{plural(last.vendors.length, "vendor")} of last time to invite</summary>
      <p className="mb-2 text-muted">None of them is signed up. Copy the message above, then write to them.</p>
      <ul className="divide-y divide-line">
        {last.vendors.map((v) => (
          <li key={v.user_id} className="flex flex-wrap items-center justify-between gap-x-4">
            <span className="min-w-0 wrap-anywhere"><b>{v.name}</b>{v.booth && `, booth ${v.booth} then`}</span>
            <Link href={`/inbox/new?vendor=${v.user_id}&show=${last.from.id}`} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">Write<span className="sr-only"> to {v.name}</span></Link>
          </li>
        ))}
      </ul>
    </details>
  );
}
