import { ActionForm } from "@/app/cards/_components/ActionForm";
import { plural } from "@/components/format";
import { Button, Panel, SubmitButton } from "@/components/ui";
import type { NightInfo, NightMove, NightPerson } from "@/lib/data";
import { removeAction, runAction } from "./actions";

function Move({ showId, move, children, main }: { showId: number; move: NightMove; children: string; main?: boolean }) {
  return <ActionForm action={runAction.bind(null, showId, move)}><SubmitButton variant={main ? "primary" : "secondary"} pendingLabel="One moment…">{children}</SubmitButton></ActionForm>;
}
/** Start, pause, one more, end. The same on the organizer's phone and under the big screen. */
export function NightControls({ showId, info }: { showId: number; info: NightInfo }) {
  if (info.state === "over") return null;
  return (
    <>
      {info.can_start && <Move showId={showId} move="start" main>Start round 1 now</Move>}
      {info.state === "paused" && !info.can_start && <Move showId={showId} move="carry_on" main>Carry on</Move>}
      {info.state === "on" && <Move showId={showId} move="pause">Pause</Move>}
      {info.round > 0 && <Move showId={showId} move="one_more">One more round</Move>}
      {info.round > 0 && (
        <details className="group">
          <summary className="inline-flex min-h-12 cursor-pointer list-none items-center rounded-lg px-4 font-bold underline underline-offset-4 [&::-webkit-details-marker]:hidden">End it</summary>
          <div className="mt-2 max-w-72">
            <p className="mb-2">The evening ends for everybody now, and the cards they brought disappear from each other’s phones.</p>
            <ActionForm action={runAction.bind(null, showId, "end")}><SubmitButton variant="danger" pendingLabel="Ending…">End the trade night</SubmitButton></ActionForm>
          </div>
        </details>
      )}
    </>
  );
}

const WHERE = { coming: "not here yet", here: "waiting for a chair", away: "chair is empty", left: "left", removed: "taken off" } as const;
export function OrganizerDesk({ showId, base, info, people }: { showId: number; base: string; info: NightInfo; people: NightPerson[] }) {
  const list = people.filter((p) => p.status !== "left");
  const count = (...of: NightPerson["status"][]) => list.filter((p) => of.includes(p.status)).reduce((n, p) => n + 1 + p.guests, 0);
  const around = count("here", "away"), coming = count("coming");
  return (
    <Panel title="You run this evening" className="mb-6">
      <p className="mb-3">
        {plural(around, "person", "people")} here{coming > 0 && `, ${coming} coming`}. {info.demo ? "This is the demo’s evening: it is always under way, and whatever you do here starts over after a while." : info.round === 0 ? "Round 1 starts by itself at the time you set." : "Rounds change by themselves."}
      </p>
      <div className="flex flex-wrap items-start gap-3">
        <NightControls showId={showId} info={info} />
        <Button href={`${base}/trade-night/room`} variant="secondary">Big screen</Button>
        <Button href={`${base}/edit/trade-night`} variant="ghost">Change the set-up</Button>
      </div>
      {list.length > 0 && (
        <details className="mt-3">
          <summary className="flex min-h-11 cursor-pointer items-center font-bold underline underline-offset-4">Who is in</summary>
          <p className="mb-2 text-sm text-muted">By the name they chose for the evening. Somebody you take off cannot join again tonight, and their page says so.</p>
          <ul className="max-h-96 divide-y divide-line overflow-y-auto">
            {list.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-x-3 py-1">
                <span className="min-w-0 flex-1 basis-32 wrap-anywhere"><b>{p.name}</b>{p.guests > 0 && ` +${p.guests}`} <span className="text-muted">{p.table ? `table ${p.table}` : info.round || p.status !== "here" ? WHERE[p.status] : "here"}</span></span>
                {p.status !== "removed" && (
                  <details>
                    <summary className="flex min-h-11 cursor-pointer items-center text-sm text-muted underline underline-offset-4">Take off</summary>
                    <ActionForm action={removeAction.bind(null, showId, p.id)} className="pb-2"><SubmitButton size="sm" variant="danger" pendingLabel="One moment…">Take {p.name} off</SubmitButton></ActionForm>
                  </details>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
    </Panel>
  );
}
