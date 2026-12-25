import Link from "@/components/Link";
import type { ReactNode } from "react";
import { cx } from "@/components/cx";

export interface Chip {
  key: string;
  label: ReactNode;
  href: string;
  count?: number;
}

/** One row of filter links. It scrolls sideways on a phone and wraps on a wide screen. */
export function ChipRow({ label, chips, current }: { label: string; chips: Chip[]; /** Several, where more than one can be on. */ current: string | readonly string[] }) {
  return (
    <nav aria-label={label} className="md:flex md:items-start md:gap-3">
      <p className="mb-1 text-sm font-bold text-muted md:mb-0 md:w-20 md:shrink-0 md:pt-3">{label}</p>
      <div className="-mx-4 overflow-x-auto px-4 md:mx-0 md:overflow-visible md:px-0">
        <ul className="flex w-max gap-2 py-1 md:w-auto md:flex-wrap">
          {chips.map((c) => {
            const on = typeof current === "string" ? c.key === current : current.includes(c.key);
            return (
              <li key={c.key} className="shrink-0">
                <Link
                  href={c.href}
                  scroll={false}
                  aria-current={on ? "true" : undefined}
                  className={cx(
                    "flex min-h-11 items-center gap-1.5 rounded-full border-2 px-4 text-sm font-bold whitespace-nowrap",
                    on ? "border-ink bg-ink text-bg" : "border-line-strong bg-surface text-ink hover:border-ink",
                  )}
                >
                  {c.label}
                  {c.count !== undefined && <span className={cx("type-number", !on && "text-muted")}>{c.count.toLocaleString("en-US")}</span>}
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </nav>
  );
}
