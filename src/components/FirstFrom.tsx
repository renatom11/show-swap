import { firstFromAction, restTodayAction } from "@/app/account/people-actions";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import { Button, SubmitButton } from "@/components/ui";
import { firstFrom, mayRestToday, type FirstFrom, type NewPersonError } from "@/lib/data";

type Way = { to: FirstFrom; label: string; note?: string };
const WAYS: Way[] = [
  { to: "", label: "Anybody" },
  { to: "known", label: "Only people I already deal with", note: "Those with a hold you said yes to, a trade you agreed, or a conversation you answered." },
];
/** Chosen with a button after a block, and in this list for as long as it lasts, so that the list always shows what is on. */
const TODAY: Way = { to: "today", label: "For today, only people I already deal with", note: "It ends by itself at midnight. Then it is anybody again." };
/** "Who can write to me first?" (src/lib/data/strangers.ts), on My case and on Account. */
export function FirstFromForm({ userId }: { userId: number }) {
  const now = firstFrom(userId);
  return (
    <ActionForm action={firstFromAction} className="space-y-3">
      {now === "today" && (
        <div className="space-y-2 rounded-lg bg-sunken p-3" data-rests>
          <p className="font-bold">On now: no messages from new people today.</p>
          <SubmitButton name="end" value="1" variant="secondary" className="h-auto! min-h-11 py-2 whitespace-normal!" pendingLabel="One moment…">Allow messages from new people again</SubmitButton>
        </div>
      )}
      <fieldset key={now}>
        <legend className="sr-only">Who can write to me first?</legend>
        {[...WAYS, ...(now === "today" ? [TODAY] : [])].map((w) => (
          <label key={w.to} className="flex min-h-11 items-start gap-3 py-2">
            <input type="radio" name="first" value={w.to || "anybody"} defaultChecked={now === w.to} required className="size-6 shrink-0 accent-primary" />
            <span className="min-w-0 leading-snug"><b>{w.label}</b>{w.note && <span className="block text-sm text-muted">{w.note}</span>}</span>
          </label>
        ))}
      </fieldset>
      <p className="text-sm text-muted">New people can still ask you to hold a card: you read the card, their name and when they come. They can also ask what shape a raw card is in. What you have already stays, and an organizer you have a table with can always write. If you run a show, so can the vendors who have a table there.</p>
      <SubmitButton variant="secondary" pendingLabel="Saving…">Save</SubmitButton>
    </ActionForm>
  );
}

/** Right after a block: whoever was blocked can come back under another name. Nothing for everybody else. */
export function RestToday({ userId, className }: { userId: number; className?: string }) {
  const may = mayRestToday(userId);
  if (!may) return null;
  return (
    <div id="rest-today" tabIndex={-1} className={className}>
      {may === "on" ? <p className="text-sm font-bold">No messages from new people today. It ends by itself at midnight. You can change it under Account.</p> : (
        <ActionForm action={restTodayAction}>
          <SubmitButton variant="secondary" size="sm" className="h-auto! min-h-11 py-2 whitespace-normal!" pendingLabel="One moment…">For today, no messages from new people</SubmitButton>
          <p className="mt-1 max-w-md text-sm text-muted">They can still ask for a hold, without a note. It ends by itself at midnight.</p>
        </ActionForm>
      )}
    </div>
  );
}

/** In place of a button or a field to write to somebody who takes no messages from new people. */
export function NoNew({ why }: { why: NewPersonError }) {
  return <div className="space-y-2" data-no-new><p className="wrap-anywhere">{why.message.replace(/\.$/, "")}.</p>{why.href && <Button href={why.href} variant="secondary" size="sm">{why.link}</Button>}</div>;
}
