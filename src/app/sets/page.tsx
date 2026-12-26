import type { Metadata } from "next";
import Link from "@/components/Link";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import { plural } from "@/components/format";
import { SendDug } from "@/components/dig/SendDug";
import { DigHereList } from "@/components/dig/DigTables";
import { MissingList } from "@/components/dig/MissingList";
import { Button, EmptyState, PageHeader, Panel, SubmitButton } from "@/components/ui";
import { withWord } from "@/components/word/with-word";
import { requireUser } from "@/lib/auth";
import { digsFor, getMyBring, getRoom, listMySets, noteSaid, showsForSets, walkOverview, type BuiltSet, type FoundSet } from "@/lib/data";
import { one } from "../_lib/form";
import { refreshPricesLater } from "../_lib/prices";
import { refreshSetListsLater } from "../_lib/sets";
import type { RouteProps } from "../cards/_lib/options";
import { pickSetAction } from "./actions";
import { SetStrip } from "./_components/Binder";
import { RoomBooths, RoomSummary, ShowChips, chooseShow } from "./_components/Room";

export const metadata: Metadata = { title: "My sets" };

async function SetsPage({ searchParams }: RouteProps) {
  const user = await requireUser("/sets");
  const sp = await searchParams;
  const slug = one(sp.show);
  const { chasing, suggested, others } = listMySets(user.id);
  const missing = chasing.reduce((n, s) => n + s.missing.length, 0);
  const shows = missing ? showsForSets(user.id, chasing) : [];
  const at = chooseShow(shows, slug)?.show;
  const room = at && getRoom(user.id, at.id, chasing);
  const digs = at ? digsFor(user.id, at.id, false, chasing.filter((s) => s.missing.length)) : [];
  const onWalk = new Set(at ? Object.keys(walkOverview(user.id, at.id).cards).map(Number) : []);
  const here = new Map<number, Set<string>>();
  for (const b of room?.booths ?? []) for (const o of b.offers) here.set(o.set_id, (here.get(o.set_id) ?? new Set()).add(o.slot));
  refreshSetListsLater([...chasing, ...suggested]);
  if (room) refreshPricesLater([...room.booths.flatMap((b) => b.offers), ...room.away].map((o) => o.entry.id));

  return (
    <div className="page max-w-4xl!">
      <SendDug />
      <PageHeader title="My sets" subtitle="What you still need for the sets you are building, and which booths at the show have it." />

      {at && room && (
        <div className="mb-8 space-y-4">
          <ShowChips shows={shows} current={at} href={(s) => `/sets?show=${s}`} />
          <RoomSummary room={room} show={at} missing={missing} onWalk={onWalk} />
        </div>
      )}

      {chasing.length > 0 && (
        <section aria-labelledby="building" className="mb-10">
          <h2 id="building" className="type-title mb-3 text-xl md:text-2xl">You are building</h2>
          <ul className="space-y-4">
            {chasing.map((s) => <li key={s.id}><SetPanel set={s} here={here.get(s.id) ?? new Set()} show={at?.slug} /></li>)}
          </ul>
        </section>
      )}

      {at && <DigHereList digs={digs} base={`/shows/${at.slug}`} className="mb-10" />}

      {at && room && (room.booths.length > 0 || room.away.length > 0) && (
        <section aria-labelledby="booths" className="mb-10">
          <h2 id="booths" className="type-title mb-3 text-xl md:text-2xl">Who has them at {at.name}</h2>
          <RoomBooths room={room} show={at} onWalk={onWalk} asked={new Set(room.away.filter((o) => getMyBring(user.id, o.entry.show_card_id)).map((o) => o.entry.show_card_id))} named={chasing.length > 1} all={one(sp.booths) === "all"} allHref={`/sets?show=${at.slug}&booths=all`} />
        </section>
      )}

      {suggested.length > 0 && (
        <section aria-labelledby="found" className="mb-10">
          <h2 id="found" className="type-title text-xl md:text-2xl">{chasing.length ? "Also building these?" : "Are you building these?"}</h2>
          <p className="mt-1 mb-3 text-muted">Counted from the card numbers in your collection.</p>
          <ul className="space-y-3">
            {suggested.map((s) => (
              <li key={s.key}>
                <Panel className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
                  <Found set={s} />
                  <ActionForm action={pickSetAction.bind(null, s.key)} className="flex flex-wrap gap-2">
                    <SubmitButton name="op" value="start" pendingLabel="Opening…">I’m building this<span className="sr-only">: {s.name}</span></SubmitButton>
                    <SubmitButton name="op" value="away" variant="ghost">Not this one<span className="sr-only">: {s.name}</span></SubmitButton>
                  </ActionForm>
                </Panel>
              </li>
            ))}
          </ul>
        </section>
      )}

      {!chasing.length && !suggested.length && !others.length && (
        <EmptyState
          title="No sets here yet"
          action={<><Button href="/cards/import">Import your collection</Button><Button href="/cards/new" variant="secondary">Add a card by hand</Button></>}
        >
          Bring in your collection and ShowSwap works out your sets from the card numbers: 4/102 says it is one of 102.
        </EmptyState>
      )}

      <details className="mt-6 rounded-xl border border-line bg-surface">
        <summary className="min-h-12 px-4 py-3 font-bold">Another set? Type the numbers you are missing</summary>
        <div className="max-w-xl border-t border-line p-4"><MissingList /></div>
      </details>

      {others.length > 0 && (
        <details className="mt-6 rounded-xl border border-line bg-surface" open={others.length <= 6 || (!chasing.length && !suggested.length)}>
          <summary className="min-h-12 px-4 py-3 font-bold">{chasing.length || suggested.length ? "Every other set you have a card from" : "Which of these are you building?"} ({others.length})</summary>
          <ul className="divide-y divide-line border-t border-line">
            {others.map((s) => (
              <li key={s.key} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2.5">
                <Found set={s} small />
                <ActionForm action={pickSetAction.bind(null, s.key)}>
                  <SubmitButton name="op" value="start" variant="secondary" size="sm" pendingLabel="Opening…">Build it<span className="sr-only">: {s.name}</span></SubmitButton>
                </ActionForm>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function Found({ set, small }: { set: FoundSet; small?: boolean }) {
  return (
    <div className="min-w-0">
      <p className={small ? "font-bold wrap-anywhere" : "type-title text-lg wrap-anywhere"}>{set.name}</p>
      <p className="text-sm text-muted">{set.total ? (set.have ? `You have ${set.have} of ${set.total}` : `You have a card from it, but none of its ${set.total} numbers`) : `You have ${plural(set.have, "number")} from it`}</p>
    </div>
  );
}

function SetPanel({ set, here, show }: { set: BuiltSet; here: ReadonlySet<string>; show?: string }) {
  const size = set.slots?.length ?? 0;
  const href = `/sets/${set.id}${show ? `?show=${show}` : ""}`;
  return (
    <Panel padded={false} className="relative overflow-hidden has-[a:focus-visible]:outline-3 has-[a:focus-visible]:outline-focus">
      <div className="flex items-end justify-between gap-4 p-4">
        <div className="min-w-0">
          <h3 className="type-title text-xl wrap-anywhere"><Link href={href} className="outline-none after:absolute after:inset-0">{set.name}</Link></h3>
          <p className="text-muted">
            {!set.slots ? "Which numbers are in it? Tell us once." : !set.missing.length ? "Complete." : `${set.missing.length} to go${here.size ? `, ${here.size} at the show` : ""}`}
          </p>
          {set.note && <p className="wrap-anywhere">{noteSaid(set.note)}</p>}
        </div>
        <p className="type-number shrink-0 text-3xl leading-none">{set.have.size}{size > 0 && <span className="text-lg text-muted"> of {size}</span>}</p>
      </div>
      {set.slots && <SetStrip set={set} here={here} className="p-4" />}
    </Panel>
  );
}

export default withWord(SetsPage);
