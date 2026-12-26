// What is said about a crowd, to somebody on a walk and to the organizer. Pure.
import { clockText } from "@/lib/clock";
import { rowOf } from "@/lib/floormap";
import type { Area, CrowdLevel } from "./index";

const joined = (all: readonly string[]) => (all.length < 2 ? all.join("") : `${all.slice(0, -1).join(", ")} and ${all[all.length - 1]}`);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const isNumber = (row: string) => /^\d+$/.test(row);
/** "row C", "the 200s". */
export const rowName = (row: string) => (isNumber(row) ? `the ${row}00s` : `row ${row}`);
/** "rows F and G", "the 200s and the 300s". */
export function rowNames(rows: readonly string[]): string {
  if (rows.length === 1) return rowName(rows[0]);
  return rows.every((r) => !isNumber(r)) ? `rows ${joined(rows)}` : joined(rows.map(rowName));
}
/** "the aisle between rows B and C", "the aisle along row A", "the aisle at booths 12 to 18". `whole`: not just this stretch of it. */
export function aisleName(a: Pick<Area, "rows" | "booths" | "parts">, whole = false): string {
  const rows = a.rows.filter((r) => r !== "~");
  const [from, to] = [a.booths[0], a.booths[a.booths.length - 1]];
  if (!rows.length) return from === to ? `the aisle at booth ${from}` : `the aisle at booths ${from} to ${to}`;
  const name = rows.length > 1 ? `the aisle between ${rowNames(rows)}` : `the aisle along ${rowName(rows[0])}`;
  if (whole || a.parts === 1) return name;
  const own = a.booths.filter((b) => rowOf(b) === rows[rows.length - 1]);
  return `${name}, from ${own[0]} to ${own[own.length - 1]}`;
}

export interface Moved {
  /** The booth that comes later than on the shortest route. */
  booth: string;
  /** Its aisle is that full in every stretch, not only at this booth. */
  whole: boolean;
  level: CrowdLevel;
  /** Null: right now. Otherwise when it fills up, in minutes after midnight. */
  minute: number | null;
  /** The booths that come before it instead, in the order of the route. */
  sooner: readonly string[];
}
/** "Aisle C is packed right now, so you’ll do rows F and G first." */
export function movedLine({ booth, whole, level, minute, sooner }: Moved): string {
  const row = rowOf(booth);
  const place = row ? (isNumber(row) ? `The ${row}00s aisle` : `Aisle ${row}`) : "The aisle";
  const where = row && whole ? "" : ` around ${row ? "" : "booth "}${booth}`;
  const how = minute === null ? `is ${level === 3 ? "packed" : "busy"}${where} right now` : `fills up${where} about ${clockText(Math.round(minute / 10) * 10)}`;
  const rows = [...new Set(sooner.map(rowOf))];
  const then = rows.length <= 3 && rows.every((r) => r && r !== row) ? `do ${rowNames(rows)} first`
    : sooner.length <= 3 ? `see ${joined(sooner)} first` : "go there later";
  return `${place} ${how}, so you’ll ${then}.`;
}

/** Under the hall map: "Packed: the aisle between rows B and C, from C01 to C12. Busy: ...". Empty when no aisle is either. */
export function busyLines(areas: readonly Area[], levels: readonly (CrowdLevel | null)[]): string[] {
  return ([3, 2] as const).flatMap((level) => {
    const said = new Set<string>();
    const names = areas.flatMap((a, i) => {
      if (levels[i] !== level) return [];
      const same = areas.flatMap((b, j) => (b.parts === a.parts && b.rows.join() === a.rows.join() && !a.rows.includes("~") ? [j] : []));
      const name = aisleName(a, same.length > 1 && same.every((j) => levels[j] === level));
      if (said.has(name)) return [];
      said.add(name);
      return [name];
    });
    return names.length ? [`${level === 3 ? "Packed" : "Busy"}: ${names.join("; ")}.`] : [];
  });
}

/** "11 AM to 2 PM" for the hours 11, 12 and 13. */
function hours(from: number, to: number): string {
  const h = (n: number) => `${n % 12 || 12} ${n % 24 < 12 ? "AM" : "PM"}`;
  return `${h(from)} to ${h(to + 1)}`;
}

export interface RowFacts {
  row: string;
  booths: number;
  /** Vendors in it with a case that has cards. */
  cases: number;
  /** People whose route had a stop in it. */
  routes: number;
  farthest: boolean;
}
export interface Jam { rows: string[]; from: number; to: number; /** Of all stops in those hours, and of all floor in the aisles: 0 to 1. */ share: number; floor: number }

/** Fewer vendors than this in a row: it would be about them and not about the row. */
export const MIN_CASES = 3;

/** The plain sentences on the organizer's page. `over`: the show has ended. `days`: how many it ran. */
export function layoutLines(input: { quiet: readonly RowFacts[]; jams: readonly Jam[]; thin: readonly string[]; over: boolean; days: number }): { quiet: string[]; jams: string[]; thin: string; idea: string } {
  const { quiet, jams, thin, over, days } = input;
  const tens = (n: number) => `${Math.max(1, Math.round(n * 10)) * 10}%`;
  const out = {
    quiet: quiet.map((r) => {
      const n = r.routes >= 5 || over ? (r.routes ? `${r.routes} ${r.routes === 1 ? "route" : "routes"}` : "no route") : "fewer than 5 routes";
      const name = cap(rowName(r.row));
      const [was, holds] = isNumber(r.row) ? [over ? "were" : "have been", "They hold"] : [over ? "was" : "has been", "It holds"];
      return `${name} ${was} on ${n} ${over ? (days > 1 ? "in the whole show" : "all day") : "so far"}. ${holds} ${r.booths} booths, ${r.cases} of them with a case on ShowSwap.${r.farthest ? ` No row is farther from the doors.` : ""}`;
    }),
    jams: jams.map((j) => `${cap(aisleName({ rows: j.rows, booths: [], parts: 1 }))} ${over ? "jammed" : "jams"} from ${hours(j.from, j.to)}: about ${tens(j.share)} of all stops were there, on ${tens(j.floor)} of the floor.`),
    thin: thin.length ? `${cap(rowNames(thin))} ${thin.length > 1 || isNumber(thin[0]) ? "have" : "has"} fewer than ${MIN_CASES} vendors with a case on ShowSwap, so routes say nothing about ${thin.length > 1 || isNumber(thin[0]) ? "them" : "it"}.` : "",
    idea: "",
  };
  if (quiet.length && jams.length) {
    const to = quiet.map((r) => r.row).filter((r) => !jams[0].rows.includes(r));
    if (to.length) out.idea = `Next time, move something people look for from ${rowNames(jams[0].rows)} to ${rowNames(to)}: a few well-known tables, the grading desk or the food. A route goes where it has a reason to.`;
  }
  return out;
}
