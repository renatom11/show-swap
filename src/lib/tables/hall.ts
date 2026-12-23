// What is said about a hall where only some of the tables are on ShowSwap, wherever a search finds nothing or a case is counted. Pure text
// and light: the pages, the alerts and the copy of a show on the phone all say it the same way.
import { cardinal } from "@/lib/what-now/numbers";

const num = (n: number) => n.toLocaleString("en-US");
/** "10 cards", or for a case that says it lists only part: "10 cards shown, more at the table". */
export const cardsShown = (n: number, partial: unknown): string => `${num(n)} ${n === 1 ? "card" : "cards"}${partial && n > 0 ? " shown, more at the table" : ""}`;

/** `joined`: tables with at least one card in their case. `tables`: in the hall, 0 when nobody said. */
export interface Hall { joined: number; tables: number }
type Phase = "upcoming" | "live" | "past";
/** They have all joined, as far as anybody can tell. */
export const isFull = (h: Hall) => h.tables > 0 && h.joined >= h.tables;

/**
 * Next to a search that found nothing: how much of the hall was searched. "8 of about 150 tables are on ShowSwap, so it may well be here."
 */
export function hallLine(h: Hall, phase: Phase): string {
  const past = phase === "past", are = past ? (h.joined === 1 ? "was" : "were") : h.joined === 1 ? "is" : "are";
  if (isFull(h) || (!h.joined && !h.tables)) {
    return past ? "Not every vendor listed every card." : phase === "live" ? "Not every vendor lists every card, so it is still worth asking at the tables." : "Vendors add cards right up to the show.";
  }
  if (!h.tables) {
    const n = `${num(h.joined)} ${h.joined === 1 ? "table" : "tables"} ${are} on ShowSwap${phase === "upcoming" ? " so far" : ""}`;
    return past ? `${n}. Others may have had it.` : phase === "live" ? `${n}. Others may have it, so it is worth asking.` : `${n}. Others may bring it.`;
  }
  const n = `${h.joined ? num(h.joined) : "None"} of about ${num(h.tables)} tables ${are} on ShowSwap${phase === "upcoming" ? " so far" : ""}`;
  const few = h.joined * 2 < h.tables;
  if (past) return `${n}, so ${few ? "it may well have been there" : "one of the others may have had it"}.`;
  if (phase === "live") return `${n}, so ${few ? "it may well be here" : "one of the others may have it"}.`;
  return `${n}, so ${few ? "it may well turn up" : "one of the others may bring it"}.`;
}

/** After the first cards: how many of them people looked for here today. "" for none. `total`: how many there are. */
export function lookedForLine(n: number, total: number): string {
  if (n <= 0) return "";
  if (total === 1) return "People here looked for it today.";
  const w = n > 10 ? num(n) : cardinal(n);
  return `${w[0].toUpperCase()}${w.slice(1)} of these ${n === 1 ? "was" : "were"} looked for here today.`;
}
