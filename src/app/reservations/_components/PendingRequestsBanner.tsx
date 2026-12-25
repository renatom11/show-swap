import { plural } from "@/components/format";
import { senderTag } from "@/components/sender";
import { Button } from "@/components/ui";
import { countRequests, listForVendor } from "@/lib/data";
import { isGone } from "../_lib/state";

export interface PendingRequestsBannerProps {
  /** The vendor (the signed-in user). */
  userId: number;
  /** Only count requests for one show. */
  showId?: number;
  className?: string;
}
/** "2 requests are waiting for your answer", with a link to them. Renders nothing when there are none. */
export function PendingRequestsBanner({ userId, showId, className }: PendingRequestsBannerProps) {
  const waiting = listForVendor(userId, { showId, status: "pending" }).filter((r) => !isGone(r));
  if (waiting.length === 0) return null;
  const [first] = waiting, n = countRequests(waiting), more = first.asked_with ? waiting.filter((r) => r.asked_with === first.asked_with).length - 1 : 0;
  return (
    <section
      aria-label="Requests waiting for your answer"
      className={`flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-xl bg-reserved-bg p-4 text-reserved-fg ${className ?? ""}`}
    >
      <div className="min-w-0">
        <p className="type-title text-lg">
          {n === 1 ? "1 request is waiting" : `${plural(n, "request")} are waiting`} for your answer
        </p>
        <p className="mt-0.5 text-sm wrap-anywhere">
          Latest: {first.requester_name} ({senderTag(first.requester_booth)}) wants to see {first.name}{more > 0 && ` and ${more} more`}{first.eta && ` (${first.eta})`}
        </p>
      </div>
      <Button href="/reservations?tab=requests" size="sm">Answer requests</Button>
    </section>
  );
}
