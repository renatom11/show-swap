import { isGone, reservationState } from "@/app/reservations/_lib/state";
import { ReservationActions } from "@/app/reservations/_components/ReservationActions";
import { otherHolder, ReservationCard } from "@/app/reservations/_components/ReservationCard";
import { Button, Notice, Panel } from "@/components/ui";
import { getMyOpenReservation, getReservation, listForVendor, listThreads } from "@/lib/data";
import type { CaseEntry, Show, User } from "@/lib/types";
import { showIsOver } from "../show-over";
import { ReserveForm } from "./ReserveForm";

export interface CardActionsProps {
  entry: CaseEntry;
  show: Show;
  user: User | null;
}

/** What the person looking at the card can do about it: reserve and message, or manage it when it is theirs. */
export function CardActions({ entry, show, user }: CardActionsProps) {
  if (user?.id === entry.vendor_id) return <OwnerActions entry={entry} show={show} user={user} />;

  const here = `/shows/${show.slug}/cards/${entry.show_card_id}`;
  const signIn = `/signin?next=${encodeURIComponent(here)}`;
  const gone = entry.status === "sold" || entry.status === "traded";
  const over = showIsOver(show);
  const openId = user && getMyOpenReservation(user.id, entry.show_card_id)?.id;
  const mine = openId ? getReservation(openId) : null;
  const thread = user && listThreads(user.id).find((t) => t.show_card_id === entry.show_card_id && t.vendor_id === entry.vendor_id);

  const message = (
    <Button
      href={
        !user ? signIn
        : thread ? `/inbox/${thread.id}`
        : `/inbox/new?vendor=${entry.vendor_id}&show=${show.id}&card=${entry.show_card_id}`
      }
      // Opening a conversation creates it or marks it read, so it must not happen on prefetch.
      prefetch={false}
      variant="secondary"
      block
    >
      {!user ? "Sign in to message the vendor"
        : thread?.last_at ? `Open your conversation${thread.unread ? ` (${thread.unread} new)` : ""}`
        : "Message vendor about this card"}
    </Button>
  );

  if (mine) {
    const state = reservationState(mine, "requester");
    const waiting = mine.status === "pending" && !isGone(mine);
    return (
      <Panel as="section" title="Your reservation">
        <Notice tone={isGone(mine) ? "error" : mine.status === "confirmed" ? "success" : "info"}>
          {state.label}. {state.detail}
        </Notice>
        {(mine.eta || mine.note) && (
          <dl className="mt-4 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1">
            {mine.eta && <><dt className="text-muted">Coming</dt><dd className="font-bold wrap-anywhere">{mine.eta}</dd></>}
            {mine.note && <><dt className="text-muted">Note</dt><dd className="whitespace-pre-line wrap-anywhere">{mine.note}</dd></>}
          </dl>
        )}
        {!isGone(mine) && !over && (
          <details className="mt-3">
            <summary className="flex min-h-11 w-fit items-center font-bold underline decoration-line-strong decoration-2 underline-offset-4">
              Change the time or note
            </summary>
            <div className="pt-2 pb-3"><ReserveForm showCardId={entry.show_card_id} submitLabel="Save changes" current={mine} /></div>
          </details>
        )}
        <div className="mt-3 space-y-3">
          {message}
          <ReservationActions reservationId={mine.id} ops={[{ op: "cancel", label: waiting ? "Cancel request" : "Cancel reservation", variant: "ghost" }]} />
        </div>
      </Panel>
    );
  }

  if (gone || over) {
    return (
      <Panel as="section" title={gone ? `This card has been ${entry.status}` : "This show has ended"}>
        <p className="mb-4 text-muted">It can’t be reserved, but you can still ask {entry.vendor_name} about it.</p>
        {message}
      </Panel>
    );
  }

  // Asking for it to be brought (BringIt, above this) is the first thing to do here; a hold is for people who need more.
  if (entry.location === "off_site") {
    return (
      <div className="space-y-3">
        {message}
        {user && (
          <details className="rounded-xl border border-line bg-surface px-4">
            <summary className="flex min-h-12 items-center font-bold">Ask for a hold as well</summary>
            <div className="pt-1 pb-4">
              <p className="mb-4 text-muted">Only if you mean to deal for it. {entry.vendor_name} has to say yes, and then it is kept for you.</p>
              <ReserveForm showCardId={entry.show_card_id} submitLabel="Reserve this card" />
            </div>
          </details>
        )}
      </div>
    );
  }

  return (
    <Panel as="section" title="I’m coming to see this">
      <p className="mb-4 text-muted">
        {entry.status === "reserved"
          ? `Someone else has it reserved. You can still ask, in case they don’t show up.`
          : `Tell ${entry.vendor_name} you are on your way and ask them to hold it for you.`}
      </p>
      <div className="space-y-3">
        {user ? <ReserveForm showCardId={entry.show_card_id} submitLabel="Reserve this card" /> : <Button href={signIn} block>Sign in to reserve this card</Button>}
        {message}
      </div>
    </Panel>
  );
}

function OwnerActions({ entry, show, user }: { entry: CaseEntry; show: Show; user: User }) {
  const reservations = listForVendor(user.id, { showId: show.id }).filter((r) => r.show_card_id === entry.show_card_id);
  return (
    <section className="space-y-4">
      <Panel title="This is your card">
        <p className="mb-4 text-muted">Change where it is, or mark it sold or traded, from your case.</p>
        <Button href={`/my-shows/${show.slug}`} block>Manage it in your case</Button>
      </Panel>
      <h2 className="type-title text-xl">Reservations on this card</h2>
      {reservations.length === 0 && <p className="text-muted">Nobody has asked to see it yet.</p>}
      <ul className="space-y-3">
        {reservations.map((r) => (
          <li key={r.id}><ReservationCard reservation={r} side="vendor" heldFor={otherHolder(reservations, r)} hideCard /></li>
        ))}
      </ul>
    </section>
  );
}
