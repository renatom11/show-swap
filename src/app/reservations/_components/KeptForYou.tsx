import Link from "@/components/Link";
import type { ReservationView } from "@/lib/data";
import { ReservationActions } from "./ReservationActions";

/** Under a hold that the vendor said yes to, for the person who comes for it: the same on the card, under Holds and on the walk. A vendor has no field for an end, so nobody waits for one that is not said. */
export function KeptForYou({ hold: r }: { hold: Pick<ReservationView, "id" | "vendor_id" | "show_id" | "show_card_id"> }) {
  return (
    <div className="text-base" data-kept-for-you>
      <p className="font-semibold">No end time promised.</p>
      <div className="flex flex-wrap items-center gap-x-5">
        {/* Opening a conversation creates it, so not on prefetch. */}
        <Link href={`/inbox/new?vendor=${r.vendor_id}&show=${r.show_id}&card=${r.show_card_id}&ask=late`} prefetch={false} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">I’ll be late</Link>
        <ReservationActions reservationId={r.id} ops={[{ op: "cancel", label: "I can’t come", variant: "ghost" }]} />
      </div>
      <p className="text-sm text-muted">Can’t come? Let it go, so somebody else can have it.</p>
    </div>
  );
}
