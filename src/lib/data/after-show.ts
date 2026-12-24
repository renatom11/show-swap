// What goes when a show is over, because the screens say so: a group of friends, a trade up plan, a list of cards to sell. Each of them
// also tidies up when somebody starts another, but there may be no other for months.
import type { Clock } from "@/lib/format";
import { sweepHunts } from "./hunt-share";
import { sweepSelling } from "./selling";
import { sweepTradeUps } from "./trade-up";

export function sweepPastShows(at: Clock = new Date()): void {
  sweepHunts(at);
  sweepTradeUps(at);
  sweepSelling(at);
}
