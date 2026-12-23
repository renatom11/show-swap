// Which copy was the cleanest, and why, in one sentence. It adds up what the person tapped and says so: it is not a grade, and nothing
// here guesses at one. Pure.
import { worst, ratioText } from "./center";
import { SURFACE, isCorner, isLooked, markAt, type Level, type Look, type Side } from "./look";

/** From these on, a measured border counts as a little off and clearly off. */
export const OFF_FROM = 61, CLEARLY_FROM = 71;
/** Measured by hand on a photo: a smaller difference than this says nothing. */
const TELLS_APART = 3;

/** A clear mark counts as three slight ones, and the front twice the back. */
const COUNT: readonly number[] = [0, 1, 3];
export const RULE = "This only adds up what you tapped: a clear mark counts as three small ones, and the front counts twice. It is not a grade.";

export const isMeasured = (s: Side) => s.lr !== undefined || s.tb !== undefined;
export function centering(s: Side): Level {
  if (!isMeasured(s)) return s.off;
  const w = worst(s.lr, s.tb);
  return w >= CLEARLY_FROM ? 2 : w >= OFF_FROM ? 1 : 0;
}
const weightOf = (s: Side) => [...s.marks].reduce((n, m) => n + COUNT[Number(m)], COUNT[centering(s)]);
export const weigh = (l: Look) => (l.front ? weightOf(l.front) * 2 : 0) + (l.back ? weightOf(l.back) : 0);

const NUMBER = ["no", "one", "two", "three", "four"];
export const list = (names: readonly string[]) => (names.length < 3 ? names.join(" and ") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);

/** What was tapped on one side: ["two worn corners", "a small mark on the surface", "a little off center (62/38)"]. Worst first. */
export function sideWords(s: Side): string[] {
  const out: string[] = [];
  const count = (level: Level, corner: boolean) => [...s.marks].filter((m, i) => Number(m) === level && i !== SURFACE && isCorner(i) === corner).length;
  const say = (n: number, one: string, many: string) => { if (n) out.push(n === 1 ? one : `${NUMBER[n]} ${many}`); };
  const off = centering(s);
  const by = isMeasured(s) ? ` (${measuredText(s)})` : "";
  say(count(2, true), "a clearly worn corner", "clearly worn corners");
  say(count(2, false), "a clear mark on one edge", "edges with clear marks");
  if (markAt(s, SURFACE) === 2) out.push("a clear mark on the surface");
  if (off === 2) out.push(`clearly off center${by}`);
  say(count(1, true), "a soft corner", "soft corners");
  say(count(1, false), "a small mark on one edge", "edges with small marks");
  if (markAt(s, SURFACE) === 1) out.push("a small mark on the surface");
  if (off === 1) out.push(`a little off center${by}`);
  return out;
}
/** "55/45 left to right, 52/48 top to bottom". */
export function measuredText(s: Side): string {
  return [s.lr !== undefined && `${ratioText(s.lr)} left to right`, s.tb !== undefined && `${ratioText(s.tb)} top to bottom`].filter(Boolean).join(", ");
}

/** "nothing on the front, two soft corners on the back" */
export function lookWords(l: Look): string {
  const part = (s: Side | null, where: string) => s && `${list(sideWords(s)) || "nothing"} on the ${where}`;
  if (l.front && l.back && !sideWords(l.front).length && !sideWords(l.back).length) return "nothing on either side";
  return [part(l.front, "front"), part(l.back, "back")].filter(Boolean).join(", ");
}
/** The one thing that set this copy back most. */
function setBack(l: Look): string {
  const sides = ([["front", l.front, 2], ["back", l.back, 1]] as const).flatMap(([where, s, times]) => (s && sideWords(s).length ? [{ where, words: sideWords(s), n: weightOf(s) * times }] : []));
  const top = sides.sort((a, b) => b.n - a.n)[0];
  return top ? `${list(top.words)} on the ${top.where}` : "nothing noted";
}

export interface Seen { id: number; /** "B07" */ at: string; look: Look | undefined }
export interface Verdict { kind: "best" | "equal"; /** Best first. For equal: all that are. */ ids: number[]; text: string }

const onlyFront = (l: Look): Look => ({ ...l, back: null });
/** Null until two copies have been looked at. */
export function rawVerdict(copies: readonly Seen[]): Verdict | null {
  const seen = copies.flatMap((c) => (isLooked(c.look) && (c.look.front || c.look.back) ? [{ ...c, look: c.look }] : []));
  const whole = seen.filter((c) => c.look.front && c.look.back);
  // Half looks are not set against whole ones: a side nobody turned over would count as clean.
  const fronts = whole.length < 2;
  const field = fronts ? seen.filter((c) => c.look.front).map((c) => ({ ...c, look: onlyFront(c.look) })) : whole;
  if (field.length < 2) return null;
  const rated = field.map((c) => ({ ...c, n: weigh(c.look) })).sort((a, b) => a.n - b.n);
  let top = rated.filter((c) => c.n === rated[0].n);
  let why = "";
  if (top.length > 1) {
    // The same marks: a measured front can still tell them apart.
    const by = (c: (typeof top)[number]) => worst(c.look.front?.lr, c.look.front?.tb);
    const measured = top.every((c) => c.look.front && isMeasured(c.look.front)) ? [...top].sort((a, b) => by(a) - by(b)) : [];
    if (measured.length && by(measured[1]) - by(measured[0]) >= TELLS_APART) {
      why = `you noted as much on ${measured.length > 2 ? "the others" : `the one at ${measured[1].at}`}, but this one is better centered, ${ratioText(by(measured[0]))} against ${ratioText(by(measured[1]))}`;
      top = [measured[0]];
    }
  }
  const front = fronts ? "Going by the front alone, " : "";
  const start = (s: string) => (front ? front + s : s[0].toUpperCase() + s.slice(1));
  const left = fronts || whole.length === seen.length ? "" : ` You have not seen both sides of ${list(seen.filter((c) => !whole.includes(c as never)).map((c) => c.at))}.`;
  if (top.length > 1) {
    const reason = top[0].n === 0 ? `you noted nothing on ${top.length === 2 ? "either" : "any"} of them` : "what you noted on them weighs the same";
    return { kind: "equal", ids: top.map((c) => c.id), text: `${start(`the ones at ${list(top.map((c) => c.at))} are equal`)}: ${reason}.${left}` };
  }
  const best = top[0], next = rated.find((c) => c.id !== best.id)!;
  why ||= `${lookWords(best.look)}, against ${setBack(next.look)} at ${next.at}`;
  return { kind: "best", ids: [best.id], text: `${start(`the one at ${best.at} is the cleanest`)}: ${why}.${left}` };
}

export interface SeenSlab extends Seen { grader: string; grade: string }
export const gradeNumber = (grade: string) => Number(/\d+(\.\d)?/.exec(grade)?.[0] ?? NaN);
const EYE = ["", "it looks great", "it looks fine", "it is not for you"];
/** For slabs the label has said most of it already: the number, then how it looks to them. Graders are never ranked. */
export function slabVerdict(copies: readonly SeenSlab[]): Verdict | null {
  const seen = copies.flatMap((c) => (isLooked(c.look) && c.look.eye ? [{ ...c, eye: c.look.eye, n: gradeNumber(c.grade) || 0 }] : []));
  if (seen.length < 2) return null;
  const mine = seen.filter((c) => c.eye < 3).length ? seen.filter((c) => c.eye < 3) : seen;
  const high = Math.max(...mine.map((c) => c.n));
  const same = mine.filter((c) => c.n === high);
  const top = same.filter((c) => c.eye === Math.min(...same.map((x) => x.eye)));
  const label = (c: (typeof seen)[number]) => [c.grader, c.grade].filter(Boolean).join(" ");
  if (top.length > 1) {
    const graders = new Set(top.map((c) => c.grader.toUpperCase())).size > 1;
    return { kind: "equal", ids: top.map((c) => c.id), text: `The ones at ${list(top.map((c) => c.at))} are equal: ${graders ? "the same number, from different graders" : `${top.length > 2 ? "all" : "both"} ${label(top[0])}`}, and you liked them the same.` };
  }
  const best = top[0];
  const passed = seen.some((c) => c.n > high) ? "" : same.length > 1 ? ", the one you liked best at that number" : mine.length > 1 ? ", the highest number of those you liked" : "";
  return { kind: "best", ids: [best.id], text: `The one at ${best.at} is your best one: ${label(best)}${passed}, and ${EYE[best.eye]}.` };
}
