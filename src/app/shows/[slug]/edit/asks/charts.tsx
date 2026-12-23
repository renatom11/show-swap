import { cx } from "@/components/cx";
import { plural } from "@/components/format";
import type { AskTally } from "@/lib/data";

// Two states of one count, so one hue: filled is a question a card answered, grey is one nobody could.
const FOUND = "bg-primary";
const NOT = "bg-line-strong";

export function Legend() {
  return (
    <ul className="mb-4 flex flex-wrap gap-x-5 gap-y-1 text-sm">
      <li className="flex items-center gap-2"><span aria-hidden="true" className={cx("size-3 rounded-sm", FOUND)} />Found a card at the show</li>
      <li className="flex items-center gap-2"><span aria-hidden="true" className={cx("size-3 rounded-sm", NOT)} />Nobody had it</li>
    </ul>
  );
}

const pct = (n: number, of: number) => `${of ? (n / of) * 100 : 0}%`;

/** One bar per category, as long as it was asked for, filled as far as the cases at the show went. Every number is written out. */
export function CategoryBars({ rows }: { rows: AskTally[] }) {
  const max = Math.max(...rows.map((r) => r.asked));
  return (
    <ul className="space-y-4">
      {rows.map((r) => (
        <li key={r.label}>
          <p className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-4">
            <b className="wrap-anywhere">{r.label}</b>
            <span className="text-sm text-muted tabular-nums">{r.found} of {plural(r.asked, "question")} found a card</span>
          </p>
          <div aria-hidden="true" className="flex h-4 gap-0.5" style={{ width: pct(r.asked, max) }}>
            {r.found > 0 && <span className={cx(FOUND, r.found === r.asked && "rounded-r")} style={{ flexGrow: r.found }} />}
            {r.asked > r.found && <span className={cx(NOT, "rounded-r")} style={{ flexGrow: r.asked - r.found }} />}
          </div>
        </li>
      ))}
    </ul>
  );
}

function niceTop(max: number): number {
  const step = 10 ** Math.floor(Math.log10(Math.max(max, 1)));
  return [1, 2, 3, 4, 6, 8, 10].map((k) => k * step).find((v) => v >= max && v % 2 === 0) ?? Math.max(2, 10 * step);
}

/** Questions per hour or day. Each column says its numbers on hover, tap or focus; the table below has them all. */
export function TimeColumns({ bars, unit }: { bars: AskTally[]; unit: "hour" | "day" }) {
  const top = niceTop(Math.max(...bars.map((b) => b.asked)));
  const every = Math.ceil(bars.length / 6);
  return (
    <>
      <div className="relative mt-16 pl-8">
        <div className="relative h-44">
          {[top, top / 2, 0].map((v) => (
            <div key={v} aria-hidden="true" className="absolute inset-x-0 border-t border-line" style={{ bottom: pct(v, top) }}>
              <span className="absolute right-full mr-2 -translate-y-1/2 text-xs text-muted tabular-nums">{v}</span>
            </div>
          ))}
          <ul className="absolute inset-0 flex">
            {bars.map((b, i) => (
              <li
                key={i} tabIndex={0}
                aria-label={`${b.label}: ${plural(b.asked, "question")}, ${b.found} found a card`}
                className="group relative flex min-w-0 flex-1 items-end justify-center px-px hover:bg-sunken/60 focus-visible:outline-offset-0"
              >
                <div aria-hidden="true" className="flex w-full max-w-6 flex-col gap-0.5" style={{ height: pct(b.asked, top) }}>
                  {b.asked > b.found && <span className={cx(NOT, "rounded-t")} style={{ flexGrow: b.asked - b.found }} />}
                  {b.found > 0 && <span className={cx(FOUND, b.found === b.asked && "rounded-t")} style={{ flexGrow: b.found }} />}
                </div>
                <div
                  aria-hidden="true"
                  className={cx(
                    "pointer-events-none invisible absolute bottom-full z-10 mb-1 w-max max-w-[45vw] rounded-lg border border-line-strong bg-surface px-3 py-1.5 text-sm group-hover:visible group-focus:visible",
                    i < bars.length / 3 ? "left-0" : i >= (bars.length * 2) / 3 ? "right-0" : "left-1/2 -translate-x-1/2",
                  )}
                >
                  <b className="tabular-nums">{plural(b.asked, "question")}</b> <span className="text-muted">{b.label}</span>
                  <span className="block text-muted tabular-nums">{b.found} found a card</span>
                </div>
              </li>
            ))}
          </ul>
        </div>
        <div aria-hidden="true" className="mt-1.5 flex text-[min(0.75rem,3.4vw)] text-muted">
          {bars.map((b, i) => (
            <span key={i} className="flex min-w-0 flex-1 justify-center"><span className="whitespace-nowrap">{i % every === 0 ? b.label : ""}</span></span>
          ))}
        </div>
      </div>
      <details className="mt-4">
        <summary className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">Show as a table</summary>
        <table className="mt-2 w-full max-w-md text-left tabular-nums">
          <thead className="text-sm text-muted"><tr><th className="py-1 font-semibold">{unit === "hour" ? "Hour" : "Day"}</th><th className="font-semibold">Questions</th><th className="font-semibold">Found a card</th></tr></thead>
          <tbody className="divide-y divide-line">
            {bars.map((b, i) => <tr key={i}><td className="py-1.5">{b.label}</td><td>{b.asked}</td><td>{b.found}</td></tr>)}
          </tbody>
        </table>
      </details>
    </>
  );
}
