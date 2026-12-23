import Link from "@/components/Link";
import { cx } from "@/components/cx";

export interface TabItem {
  key: string;
  label: string;
  href: string;
  count?: number;
}
export interface TabsProps {
  items: TabItem[];
  /** key of the current tab */
  current: string;
  /** Accessible name of the group, e.g. "Card location" */
  label: string;
  className?: string;
}
/** Link tabs. They scroll sideways on a phone. */
export function Tabs({ items, current, label, className }: TabsProps) {
  return (
    <nav aria-label={label} className={cx("-mx-4 overflow-x-auto px-4 md:mx-0 md:px-0", className)}>
      <ul className="flex w-max min-w-full border-b-2 border-line">
        {items.map((t) => {
          const on = t.key === current;
          return (
            <li key={t.key} className="shrink-0">
              <Link
                href={t.href}
                aria-current={on ? "page" : undefined}
                className={cx(
                  "-mb-0.5 flex min-h-12 items-center gap-2 border-b-4 px-3.5 font-bold -outline-offset-2",
                  on ? "border-primary text-ink" : "border-transparent text-muted hover:border-line-strong hover:text-ink",
                )}
              >
                {t.label}
                {t.count !== undefined && (
                  <span className={cx("type-number rounded px-1.5 text-sm", on ? "bg-primary text-on-primary" : "bg-sunken")}>{t.count}</span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
