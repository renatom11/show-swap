// Before an account is deleted: the trades in which the two sides do not agree, or one has not answered. Afterwards nobody can open that page
// from this account any more, so src/app/account names them and leads to src/app/trades/copy, which is made to be printed or saved. It never
// stands in the way of deleting.
import { loopBoard, loopShows, type LoopView } from "./loops";
import { getShowBySlug } from "./shows";
import { listTrades, type TradeView } from "./trades";
import type { Show } from "@/lib/types";

export interface Unsettled { trades: TradeView[]; loops: { show: Show; loop: LoopView }[] }
const openTrade = (t: TradeView): boolean => t.split || t.out.standing || (t.wrong.standing && !t.wrong.over)
  || (!t.left && !t.show_over && (t.unsaid || (t.i_am_vendor ? t.status === "completed" && !t.says && !t.added : t.status === "accepted" && t.says === "yes")));

export function unsettled(userId: number): Unsettled {
  return {
    trades: listTrades(userId).filter(openTrade),
    loops: loopShows(userId).flatMap((s) => {
      const show = s.disagree || s.out || s.wrong || s.agreed ? getShowBySlug(s.slug) : null;
      if (!show) return [];
      const board = loopBoard(userId, show.id);
      return [...board.disagree, ...board.out, ...board.wrong, ...board.agreed.filter((l) => l.says || l.wrong.standing || !l.can_finish)].map((loop) => ({ show, loop }));
    }),
  };
}
