import { showPhase } from "@/lib/format";
import type { Show } from "@/lib/types";

/**
 * True once the show's last day has ended where the show is held. Same rule as everywhere else:
 * showPhase judges "today" in the show's own time zone, so the server's clock does not close a show early.
 */
export function showIsOver(show: Pick<Show, "starts_on" | "ends_on"> & { timezone?: string | null }): boolean {
  return showPhase(show) === "past";
}
