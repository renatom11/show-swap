import { showPhase, todayIso } from "@/lib/format";
import type { Show } from "@/lib/types";

/**
 * True from the second day after a show. The server's clock can be hours ahead of the show floor,
 * so "past" alone would close reservations during the last afternoon of a show out west.
 */
export function showIsOver(show: Pick<Show, "starts_on" | "ends_on">): boolean {
  return showPhase(show, todayIso(new Date(Date.now() - 86_400_000))) === "past";
}
