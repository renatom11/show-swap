import Link from "next/link";
import { cx } from "@/components/cx";
import { plural } from "@/components/format";
import { tableVersion, tablesAt } from "@/lib/data";
import { showPhase } from "@/lib/format";
import type { Show } from "@/lib/types";
import { TableWatch } from "./TableWatch";

/** On the vendor's case page: who is showing them a list right now. Always in the same place, also when nobody is. */
export function AtTable({ show, userId }: { show: Show; userId: number }) {
  if (showPhase(show) === "past") return null;
  const tables = tablesAt(userId, show.id);
  const href = `/my-shows/${show.slug}/table`;
  const names = tables.map((t) => t.other_name);
  const cards = tables.reduce((n, t) => n + t.case_cards.length + t.bag_cards.length, 0);
  return (
    <>
      <TableWatch href={`${href}/live`} version={tableVersion(tables)} />
      <Link href={href} prefetch={false} className={cx("mb-6 flex min-h-14 items-center justify-between gap-3 rounded-xl border-2 px-4 py-2.5", tables.length ? "border-primary bg-sale-bg text-sale-fg" : "border-line-strong bg-surface hover:border-ink")}>
        <span className="min-w-0" aria-live="polite">
          <b className="block wrap-anywhere">{!tables.length ? "At your table" : names.length === 1 ? `${names[0]} is showing you ${plural(cards, "card")}` : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]} are at your table`}</b>
          <span className={cx("block text-sm", !tables.length && "text-muted")}>{tables.length ? "Open the list and talk it through." : "Nobody is showing you a list right now. It appears here by itself."}</span>
        </span>
        <span aria-hidden="true" className="text-xl font-bold">→</span>
      </Link>
    </>
  );
}
