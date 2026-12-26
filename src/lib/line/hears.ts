// What whoever stands behind the table hears of the line in front of it (components/line/TableLine.tsx): the answer to their own tap, and what
// came by itself. Pure.
import { allWait, callSays, peopleWait, stillWait, waitsNow, type TableLine } from "./words";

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
/** What was said of a line before. */
export type Was = Pick<TableLine, "off" | "last"> & { called: readonly { n: number }[]; missed: { n: number } | null };
/** A place that has run out, a call from the other phone, somebody new, and who is still there after "Give numbers again". `own`: called by the tap that was just answered. */
export function lineNews(was: Was | null, line: TableLine | null, own = 0): string {
  if (!line) return "";
  const missed = line.missed && line.missed.n !== was?.missed?.n ? line.missed : null, other = line.called.find((c) => c.n !== own && !was?.called.some((b) => b.n === c.n));
  const back = was?.off === "vendor" && !line.off, still = line.called.filter((c) => c.n !== own);
  if (back && (line.waiting || still.length)) return [...still.map((c) => `Number ${c.n} was called and is not here yet.`), line.waiting && stillWait(line.waiting, line.next)].filter(Boolean).join(" ");
  // One that was given at the table was said when it was given.
  const last = line.last ?? 0, more = last && !footAt(line, last) ? Math.min(line.waiting, last - (was?.last ?? last - 1)) : 0;
  return [missed && `Number ${missed.n} ${missed.left ? "is not coming" : "did not come"}.`, other && (missed ? says(line, other) : `Number ${other.n} was called.`), more > 0 && waitsNow(last, more)].filter(Boolean).join(" ");
}
/** The same when the page has just been opened. `was`: what this tab said last, or null when it has said nothing today. Many new ones are one sentence. */
export function lineAtOpen(was: Was | null, line: TableLine | null): string {
  if (!line) return "";
  if (!was) return line.waiting && !line.off ? allWait(line.waiting, line.next) : "";
  // Who came meanwhile may have gone again, so it is said of those who stand there.
  const last = line.last ?? 0, more = last - (was.last ?? 0), others = lineNews({ ...was, last }, line);
  const who = more <= 0 || footAt(line, last) || !line.waiting || (was.off === "vendor" && !line.off) ? "" : line.waiting === 1 ? (line.next > (was.last ?? 0) ? waitsNow(line.next) : "") : more === 1 ? waitsNow(last) : allWait(line.waiting, line.next);
  return [others, who].filter(Boolean).join(" ");
}
/** "Number 2 is here" was tapped, and what comes next. `others`: called, and not here yet. */
export const cameSays = (n: number, waiting: number, next: number, others: readonly number[]) =>
  `Number ${n} is here. ${waiting ? peopleWait(waiting, next) : others.length ? `Number ${others[0]} was called and is not here yet` : "Nobody else is waiting"}.`;
