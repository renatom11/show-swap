import { Button, Notice, Panel } from "@/components/ui";
import { bringState, visitText, weekday } from "@/lib/data";
import type { CaseEntry, Show, User } from "@/lib/types";
import { showIsOver } from "../show-over";
import { BringForm, BringWithdraw } from "./BringForm";

export interface BringItProps { entry: CaseEntry; show: Show; user: User | null }

/** For a card that is not at the show: ask for it to be brought, or see what the vendor answered. Renders nothing otherwise. */
export function BringIt({ entry, show, user }: BringItProps) {
  const state = bringState(user?.id ?? null, entry.show_card_id);
  if (!state || showIsOver(show)) return null;
  const { count, mine, open } = state;
  const days = state.days.map((d) => ({ value: d, label: state.days.length > 3 ? `${weekday(d).slice(0, 3)} ${Number(d.slice(8))}` : weekday(d) }));

  if (user?.id === entry.vendor_id) {
    if (!count || entry.location !== "off_site") return null;
    return (
      <Notice className="flex flex-wrap items-center justify-between gap-3">
        <span>{count === 1 ? "1 person wants" : `${count} people want`} this brought to the show.</span>
        <Button href={`/my-shows/${show.slug}/pack`} size="sm" variant="secondary">Packing list</Button>
      </Notice>
    );
  }
  if (mine && mine.status !== "gone") {
    const when = visitText(mine);
    const others = count - 1;
    const answered = mine.status === "coming" ? "It’s coming." : mine.status === "staying" ? "Staying home." : mine.status === "closed" ? "Packed up." : "You asked for it to be brought.";
    return (
      <Panel as="section" title="Bring it, I’ll come see it">
        <Notice tone={mine.status === "coming" ? "success" : "info"}>
          {answered}{" "}
          {mine.status === "coming" ? `${entry.vendor_name} is bringing it${entry.booth ? ` to booth ${entry.booth}` : ""}.`
            : mine.status === "staying" ? `${entry.vendor_name} is not bringing it this time. Send a message if you still want to arrange a look.`
            : mine.status === "closed" ? `${entry.vendor_name} is packing up for the day.`
            : `You will get an alert when ${entry.vendor_name} decides.`}
        </Notice>
        <p className="mt-3 text-muted">
          {when ? <>You said <b className="text-ink">{when}</b>.</> : "You did not say when."}
          {others > 0 && entry.location === "off_site" && ` ${others === 1 ? "1 other person wants" : `${others} other people want`} it brought too.`}
        </p>
        {(mine.status === "waiting" || mine.status === "coming") && (
          <details className="mt-1">
            <summary className="flex min-h-11 w-fit items-center font-bold underline decoration-line-strong decoration-2 underline-offset-4">Change when you’re coming</summary>
            <div className="pt-2 pb-3"><BringForm key={mine.updated_at} showCardId={entry.show_card_id} days={days} current={{ day: mine.visit_day, time: mine.visit_time }} submitLabel="Save" /></div>
          </details>
        )}
        {(mine.status === "waiting" || mine.status === "coming") && <BringWithdraw showCardId={entry.show_card_id} label="I can’t make it after all" />}
      </Panel>
    );
  }
  if (!open) return null;
  return (
    <Panel as="section" title="Want it at the show?">
      {count > 0 && <p className="mb-2 font-bold">{count === 1 ? "1 person wants" : `${count} people want`} this brought.</p>}
      <p className="mb-4 text-muted">
        {entry.vendor_name} decides what goes in the box. Say you’ll come see it and it moves up their packing list. It’s not a hold, and you’ll be told either way.
      </p>
      {user ? (
        <BringForm showCardId={entry.show_card_id} days={days} submitLabel="Bring it, I’ll come see it" />
      ) : (
        <Button href={`/signin?next=${encodeURIComponent(`/shows/${show.slug}/cards/${entry.show_card_id}`)}`} block>Sign in to ask for it</Button>
      )}
      <p className="mt-3 text-sm text-muted">{entry.vendor_name} sees your name and when you’re coming. Everyone else only sees a number.</p>
    </Panel>
  );
}
