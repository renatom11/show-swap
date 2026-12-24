// Places to go, grouped by what somebody wants to do. The show page and the vendor's case page fold everything that is not the next step into this.
import type { ReactNode } from "react";
import { cx } from "@/components/cx";
import type { IconProps } from "@/components/icons";
import Link from "@/components/Link";

export type WayGroup = "find" | "trade" | "hall" | "table" | "run";
export const GROUP_TITLE: Record<WayGroup, string> = { find: "Find cards", trade: "Sell or trade mine", hall: "Around the hall", table: "At my table", run: "The show I run" };

export interface Way {
  title: string;
  /** What it holds for them, or what it is. */
  note: string;
  href: string;
  icon: (p: IconProps) => ReactNode;
  group: WayGroup;
  /** Said on the closed list too: somebody looks for this who would not guess the group it is in. */
  outside?: string;
  /** There is something in it for this person right now: its note is said in full ink. */
  mine?: boolean;
}

/** `order`: the groups, first to last. A group with nothing in it is left out, also from the line that says what is inside. */
export function WayList({ title, ways, order, felt, about }: { title: string; ways: readonly Way[]; order: readonly WayGroup[]; /** It stands on the dark green. */ felt?: boolean; about?: string }) {
  const groups = order.map((g) => [g, ways.filter((w) => w.group === g)] as const).filter(([, list]) => list.length > 0);
  if (!groups.length) return null;
  return (
    <nav aria-label={title}>
      <details className="group" data-ways>
        <summary className={cx("flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 rounded-lg border px-4 py-2 group-open:rounded-b-none [&::-webkit-details-marker]:hidden", felt ? "border-white/30 bg-black/15 hover:border-white/70" : "border-line-strong bg-surface hover:border-ink")}>
          <span className="min-w-0 leading-snug">
            <b className="block">{title}</b>
            <span className={cx("block text-sm", felt ? "text-on-felt" : "text-muted")}>{groups.map(([g, list]) => [GROUP_TITLE[g], ...list.flatMap((w) => w.outside ?? [])].join(" · ")).join(" · ")}</span>
          </span>
          <span aria-hidden="true" className="text-xl leading-none transition-transform group-open:rotate-180">⌄</span>
        </summary>
        <div className={cx("overflow-hidden rounded-b-lg bg-surface", felt ? "on-surface" : "border border-t-0 border-line-strong")}>
          {groups.map(([g, list]) => (
            <div key={g} className="border-t border-line first:border-t-0">
              <h3 className="px-4 pt-3 text-sm font-bold text-muted">{GROUP_TITLE[g]}</h3>
              <ul className="py-1 md:grid md:grid-cols-2">
                {list.map((w) => (
                  <li key={w.href}>
                    <Link href={w.href} className="flex min-h-14 items-center gap-3 px-4 py-2 -outline-offset-3 hover:bg-sunken">
                      <w.icon className="shrink-0 text-muted" />
                      <span className="min-w-0 leading-tight">
                        <b className="block">{w.title}</b>
                        <span className={cx("block text-sm", w.mine ? "font-semibold text-ink" : "text-muted")}>{w.note}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {about && <p className="border-t border-line px-4 py-3 text-muted md:hidden">{about}</p>}
        </div>
      </details>
    </nav>
  );
}
