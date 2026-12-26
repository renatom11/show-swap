// What whoever stands behind the table hears of the line in front of it (components/line/TableLine.tsx): the answer to their own tap, and what
// came by itself. Pure.
import { callSays, peopleWait, waitsNow, type TableLine } from "./words";

/** "I'm free" was tapped at the number `n`. `had`: who was called before. `said`: the number was said already, because no answer came. */
export interface Freed { n: number; had: readonly number[]; said?: boolean }
const footAt = (line: TableLine, n: number) => line.feet.includes(n);
const says = (line: TableLine, c: TableLine["called"][number]) => callSays(c.n, { unheard: c.unheard, foot: footAt(line, c.n) });

/** Null: not known yet. `n`: who was called for this tap, 0 for nobody. `text` is "" where it has been said, or where an alert of its own says it. */
export function afterFree(line: TableLine | null, tap: Freed, over: { answered?: boolean; refused?: boolean }): { n: number; text: string } | null {
  // The number may have been given up a moment before, and then it is the next one.
  const got = line?.called.find((c) => c.n === tap.n) ?? line?.called.findLast((c) => !tap.had.includes(c.n));
  if (got) return { n: got.n, text: tap.said && !got.unheard && got.n === tap.n ? "" : says(line!, got) };
  if (over.refused) return { n: 0, text: "" };
  return over.answered ? { n: 0, text: `Nobody was called. ${line?.waiting ? peopleWait(line.waiting, line.next) : "Nobody waits any more"}.` } : null;
}
/** A place that has run out, a call from the other phone, somebody new. `own`: called by the tap that was just answered. */
export function lineNews(was: TableLine | null, line: TableLine | null, own = 0): string {
  if (!line) return "";
  const missed = line.missed && line.missed.n !== was?.missed?.n ? line.missed : null, other = line.called.find((c) => c.n !== own && !was?.called.some((b) => b.n === c.n));
  // One that was given at the table was said when it was given.
  const last = line.last ?? 0, more = last && !footAt(line, last) ? Math.min(line.waiting, last - (was?.last ?? last - 1)) : 0;
  return [missed && `Number ${missed.n} ${missed.left ? "is not coming" : "did not come"}.`, other && (missed ? says(line, other) : `Number ${other.n} was called.`), more > 0 && waitsNow(last, more)].filter(Boolean).join(" ");
}
/** "Number 2 is here" was tapped, and what comes next. `others`: called, and not here yet. */
export const cameSays = (n: number, waiting: number, next: number, others: readonly number[]) =>
  `Number ${n} is here. ${waiting ? peopleWait(waiting, next) : others.length ? `Number ${others[0]} was called and is not here yet` : "Nobody else is waiting"}.`;
