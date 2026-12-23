import { isGone } from "@/app/reservations/_lib/state";
import { Button, Notice, Panel } from "@/components/ui";
import { getMyOpenTradeFor, openToTrade } from "@/lib/data";
import { showPhase } from "@/lib/format";
import type { CaseEntry, Show, User } from "@/lib/types";
import { tradeState } from "../_lib/state";

/** On a card page: propose a trade, see the one already open, or why this card can't be in one. */
export function ProposeTradePanel({ entry, show, user }: { entry: CaseEntry; show: Show; user: User | null }) {
  if (user?.id === entry.vendor_id) return null;
  const open = user && getMyOpenTradeFor(user.id, entry.show_card_id);
  if (open) {
    const state = tradeState(open);
    return (
      <Panel as="section" title="Your trade for this card">
        <Notice tone={open.blocker ? "error" : open.status === "accepted" ? "success" : "info"}>{state.label}. {open.blocker ? `${open.blocker}.` : state.detail}</Notice>
        <Button href={`/inbox/${open.thread_id}`} prefetch={false} variant="secondary" block className="mt-3">Open the trade</Button>
      </Panel>
    );
  }
  if (isGone({ show_card_status: entry.status }) || showPhase(show) === "past") return null;
  if (!openToTrade(entry.intent)) {
    return (
      <p className="text-sm text-muted">
        {entry.intent === "pc"
          ? `This one is ${entry.vendor_name}’s personal collection, so it can’t be in a trade proposal.`
          : `${entry.vendor_name} marked this one for sale, not for trade, so it can’t be in a trade proposal. You can ask in a message whether they would trade it.`}
      </p>
    );
  }
  const href = `/trades/new?card=${entry.show_card_id}`;
  return (
    <Panel as="section" title="Have something to trade?">
      <p className="mb-4 text-muted">Pick cards from your collection and send them to {entry.vendor_name} as a proposal. They can accept it, change it or decline.</p>
      <Button href={user ? href : `/signin?next=${encodeURIComponent(href)}`} variant={entry.intent === "for_trade" ? "primary" : "secondary"} block>
        {user ? "Propose a trade" : "Sign in to propose a trade"}
      </Button>
    </Panel>
  );
}
