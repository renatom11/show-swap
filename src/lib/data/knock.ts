// A show where only some of the tables are on ShowSwap: how many are, and what people looked for that none of them has. For the page a
// visitor shows to somebody behind a table, and for the slips the organizer prints. Nothing is known or stored about a table that is not
// here: no list, no guess at who it is, only a count against the number the organizer gave.
import { showPhase, type Clock } from "@/lib/format";
import type { Show } from "@/lib/types";
import type { Hall } from "@/lib/tables/hall";
import type { Unanswered } from "@/lib/tables/words";
import { unansweredKinds } from "./asks";
import { getShowMap } from "./maps";
import { openCases } from "./sheets";

/** A sheet of paper and a phone have room for this many kinds. */
const MOST_KINDS = 5;

/** Tables with at least one card in their case, out of how many: the organizer's number, or else the booths on the map. */
export function hallOf(show: Pick<Show, "id" | "table_count">): Hall {
  return { joined: openCases(show.id).filter((c) => c.cards.length > 0).length, tables: show.table_count || getShowMap(show.id)?.booths.length || 0 };
}

/** Counted with the rules of the ask log. Empty after the show. */
export function knockKinds(show: Show, at: Clock = new Date()): Unanswered[] {
  return showPhase(show, at) === "past" ? [] : unansweredKinds(show, at).slice(0, MOST_KINDS);
}
