// A show where only some of the tables are on ShowSwap: how many are, and what people looked for that none of them has. For the page a
// visitor shows to somebody behind a table, and for the slips the organizer prints. Nothing is known or stored about a table that is not
// here: no list, no guess at who it is, only a count against the number the organizer gave.
import { showPhase, type Clock } from "@/lib/format";
import type { Show } from "@/lib/types";
import type { Hall } from "@/lib/tables/hall";
import type { Floor } from "@/lib/tables/needs";
import type { Unanswered } from "@/lib/tables/words";
import { mostUnanswered, unansweredKinds } from "./asks";
import { buyingAt } from "./buying";
import { NotAllowedError } from "./errors";
import { getShowMap } from "./maps";
import { wantsKnownAt } from "./selling";
import { isAtTable, listedCases, openCases } from "./sheets";
import { openToTrade } from "./trades";

/** A sheet of paper and a phone have room for this many kinds. */
const MOST_KINDS = 5;

/** Tables with at least one card in their case, and all that are on ShowSwap, out of how many: the organizer's number, or else the booths on the map. */
export function hallOf(show: Pick<Show, "id" | "table_count">): Hall {
  const cases = listedCases(show.id);
  return { joined: cases.filter((c) => c.cards.length > 0).length, here: cases.length, tables: show.table_count || getShowMap(show.id)?.booths.length || 0 };
}

/** Counted with the rules of the ask log. Empty after the show. */
export function knockKinds(show: Show, at: Clock = new Date()): Unanswered[] {
  return showPhase(show, at) === "past" ? [] : unansweredKinds(show, at).slice(0, MOST_KINDS);
}

/** What lies on the tables, for the rules in src/lib/tables/needs.ts. From the lists of the cases, which every page about a show has read. */
export function floorOf(show: Show, at: Clock = new Date()): Floor {
  const cases = openCases(show.id).map((c) => c.cards.filter(isAtTable));
  return {
    hall: hallOf(show),
    trade: cases.reduce((n, cards) => n + cards.filter((l) => l.status === "available" && openToTrade(l.intent)).length, 0),
    looking: [...buyingAt(show, at).values()].filter((b) => b.says).length || new Set(wantsKnownAt(show).map((w) => w.reg)).size,
    open: cases.filter((cards) => cards.filter((l) => l.location === "on_floor" && l.status === "available").length > 1).length,
  };
}

/** For the organizer's message to a vendor who is not here yet. */
export function wantedHere(userId: number, show: Show, at: Clock = new Date()): ReturnType<typeof mostUnanswered> {
  if (show.organizer_id !== userId) throw new NotAllowedError("Only the organizer invites vendors");
  return showPhase(show, at) === "past" ? null : mostUnanswered(show, at);
}
