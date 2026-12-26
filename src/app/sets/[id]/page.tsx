import type { Metadata } from "next";
import Link from "@/components/Link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import { cardGradeLine, formatPrice, plural } from "@/components/format";
import { SendDug } from "@/components/dig/SendDug";
import { DigHereList } from "@/components/dig/DigTables";
import { Button, Checkbox, Input, Panel, Select, SubmitButton, Textarea } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { MAX_NOTE, NotAllowedError, NotFoundError, noteSaid, digsFor, getBinder, getMyBring, getRoom, showsForSets, walkOverview, type Binder, type HoleOffer } from "@/lib/data";
import { PRICE_SOURCE_LABEL, isOwn, kindOn } from "@/lib/pricing/types";
import { missingText, shortList, slotLabel } from "@/lib/sets/checklist";
import { PRINTING_LABEL } from "@/lib/sets/identify";
import { one } from "../../_lib/form";
import { refreshPricesLater } from "../../_lib/prices";
import { refreshSetListsLater } from "../../_lib/sets";
import { toId, type RouteProps } from "../../cards/_lib/options";
import { saveSetAction, stopSetAction } from "../actions";
import { BinderPages, SetStrip } from "../_components/Binder";
import { CopyList } from "../_components/CopyList";
import { PocketSheet, type PocketInfo, type PocketOffer } from "../_components/PocketSheet";
import { RoomBooths, RoomSummary, ShowChips, chooseShow } from "../_components/Room";

export const metadata: Metadata = { title: "My set" };

const LOCATION = { on_floor: "At the table", behind_case: "Behind the case, ask to see it", off_site: "Not at the show" };

export default async function SetPage({ params, searchParams }: RouteProps<"id">) {
  const { id } = await params;
  const user = await requireUser(`/sets/${id}`);
  const binder = open(user.id, toId(id) ?? 0);
  const { set, names } = binder;
  const sp = await searchParams;
  const slug = one(sp.show);
  const shows = set.missing.length ? showsForSets(user.id, [set]) : [];
  const at = chooseShow(shows, slug)?.show;
  const room = at && getRoom(user.id, at.id, [set]);
  const onWalk = new Set(at ? Object.keys(walkOverview(user.id, at.id).cards).map(Number) : []);
  const here = new Map((room?.picks ?? []).map((o) => [o.slot, o]));
  const missing = set.missing.map((slot) => ({ slot, name: names[slot] ?? "" }));
  const text = missingText({ name: set.name, have: set.have.size, size: set.slots?.length ?? 0, missing, printing: set.printing === "any" ? undefined : PRINTING_LABEL[set.printing] });
  refreshSetListsLater([set]);
  if (room) refreshPricesLater([...room.booths.flatMap((b) => b.offers), ...room.away].map((o) => o.entry.id));

  return (
    <div className="page">
      <SendDug />
      <p className="mb-1"><Link href={at ? `/sets?show=${at.slug}` : "/sets"} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4"><span aria-hidden="true" className="mr-1.5">←</span>My sets</Link></p>
      <header className="mb-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <h1 className="type-display min-w-0 text-heading wrap-anywhere md:text-4xl">{set.name}</h1>
        {set.slots && <p className="type-number text-4xl leading-none">{set.have.size}<span className="text-xl text-muted"> of {set.slots.length}</span></p>}
      </header>
      {set.note && <p className="-mt-2 mb-4 wrap-anywhere">{noteSaid(set.note)}</p>}

      {!set.slots ? (
        <Panel title="Which numbers are in this set?" className="max-w-2xl">
          <p className="mb-4 text-muted">Its cards do not say how many there are. Type it once and the missing ones show up. You have {shortList([...set.have.keys()])}.</p>
          <ChecklistForm binder={binder} />
        </Panel>
      ) : (
        <>
          <SetStrip set={set} here={new Set(here.keys())} className="rounded-xl p-3 md:p-4" />
          <div className="mt-4 flex flex-wrap items-center gap-3">
            {set.missing.length > 0 ? (
              <>
                <CopyList text={text} variant={here.size ? "secondary" : "primary"} />
                <Button href={`/sets/${set.id}/list`} variant="secondary">Print it</Button>
              </>
            ) : <p className="type-title text-xl">Every pocket is full.</p>}
          </div>

          {at && room && (
            <div className="mt-6 space-y-4">
              <ShowChips shows={shows} current={at} href={(s) => `/sets/${set.id}?show=${s}`} />
              <RoomSummary room={room} show={at} missing={set.missing.length} onWalk={onWalk} />
              <DigHereList digs={digsFor(user.id, at.id, true, [set])} base={`/shows/${at.slug}`} named={false} />
            </div>
          )}

          <section aria-labelledby="binder" className="mt-8">
            <h2 id="binder" className="type-title text-xl md:text-2xl">Your binder</h2>
            <p className="mt-1 mb-4 text-muted">{here.size ? `Pockets that glow can be filled at ${at!.name}. ` : ""}Tap a pocket to see more, or to fill it.</p>
            <PocketSheet setId={set.id} setName={set.name} pockets={pocketInfo(binder, room ? [...room.booths.flatMap((b) => b.offers), ...room.away] : [])} show={at ? { id: at.id, slug: at.slug, name: at.name } : null} onWalk={[...onWalk]}>
              <BinderPages set={set} names={names} here={here} />
            </PocketSheet>
          </section>

          {at && room && (room.booths.length > 0 || room.away.length > 0) && (
            <section aria-labelledby="room" className="mt-10 max-w-4xl">
              <h2 id="room" className="type-title mb-3 text-xl md:text-2xl">Who has them at {at.name}</h2>
              <RoomBooths room={room} show={at} onWalk={onWalk} asked={new Set(room.away.filter((o) => getMyBring(user.id, o.entry.show_card_id)).map((o) => o.entry.show_card_id))} named={false} all={one(sp.booths) === "all"} allHref={`/sets/${set.id}?show=${at.slug}&booths=all`} />
            </section>
          )}
        </>
      )}

      {set.extras.length > 0 && set.slots && (
        <section aria-labelledby="extras" className="mt-10 max-w-4xl">
          <h2 id="extras" className="type-title text-xl md:text-2xl">Also from this set</h2>
          <p className="mt-1 text-muted">{set.extras.map((c) => `${slotLabel(c.slot)} ${c.name}`).join(", ")}. {set.checklist ? "Not on your list of numbers." : `Numbered past ${set.total}, so not one of the ${set.slots.length}.`}</p>
        </section>
      )}

      <details className="mt-10 max-w-2xl rounded-xl border border-line bg-surface">
        <summary className="min-h-12 px-4 py-3 font-bold">What counts for this set, and a note</summary>
        <div className="space-y-6 border-t border-line p-4">
          {set.slots && <ChecklistForm binder={binder} />}
          <form action={async () => { "use server"; await stopSetAction(set.id); }}>
            <SubmitButton variant="ghost" size="sm" className="px-0!">Stop building this set</SubmitButton>
          </form>
        </div>
      </details>
    </div>
  );
}

function open(userId: number, id: number): Binder {
  try {
    return getBinder(userId, id);
  } catch (e) {
    if (e instanceof NotFoundError || e instanceof NotAllowedError) notFound();
    throw e;
  }
}

function ChecklistForm({ binder: { set, printings } }: { binder: Binder }) {
  const known = set.total !== null;
  // "US1-US330" when their cards are numbered that way.
  const prefix = /^[a-z]*/.exec([...set.have.keys()][0] ?? "")![0].toUpperCase();
  return (
    <ActionForm action={saveSetAction.bind(null, set.id)} className="space-y-4">
      <Textarea
        label="Numbers in the set" name="checklist" optional={known} rows={2} maxLength={20_000} required={!known}
        defaultValue={set.checklist} placeholder={known ? `1-${set.total}` : `${prefix}1-${prefix}132, not ${prefix}45`}
        hint={known ? `Left empty, it is 1 to ${set.total}, as the cards say. Type numbers to leave some out or add some: 1-${set.total}, not 45` : "A range, a list, or both. Or paste a checklist, one number per line."}
      />
      {printings.length > 1 && <Select label="Which copies count" name="printing" defaultValue={set.printing} options={printings.map((p) => ({ value: p, label: PRINTING_LABEL[p] }))} />}
      {set.secretCount > 0 && (
        <>
          <input type="hidden" name="has_secrets" value="1" />
          <Checkbox name="secrets" value="1" defaultChecked={set.secrets} label={`Count the ${plural(set.secretCount, "card")} numbered past ${set.total} too`} hint="Secret rares and alternate arts." />
        </>
      )}
      {set.slots && <Input label="For whom, or a note" optional name="note" defaultValue={set.note} maxLength={MAX_NOTE} autoComplete="off" hint="Only you see it, here and on your walk." />}
      <SubmitButton pendingLabel="Saving…">{set.slots ? "Save" : "Show what is missing"}</SubmitButton>
    </ActionForm>
  );
}

function pocketInfo({ set, names }: Binder, offers: readonly HoleOffer[]): Record<string, PocketInfo> {
  const bySlot = new Map<string, PocketOffer[]>();
  for (const { slot, entry: e, value } of offers) {
    bySlot.set(slot, [...(bySlot.get(slot) ?? []), {
      id: e.show_card_id, vendor: e.vendor_name, booth: e.booth, away: e.location === "off_site",
      detail: [cardGradeLine(e), e.variant, LOCATION[e.location]].filter(Boolean).join(" · "),
      value: value ? `${isOwn(value) ? "Vendor’s own file:" : kindOn(value.source, "") ? `${kindOn(value.source, "")} ${PRICE_SOURCE_LABEL[value.source]}` : "Market"} ${formatPrice(value.cents)}` : "",
    }]);
  }
  return Object.fromEntries((set.slots ?? []).map((slot): [string, PocketInfo] => {
    const card = set.have.get(slot);
    const other = set.otherPrinting.get(slot);
    return [slot, {
      name: card?.name ?? names[slot] ?? "", state: card ? "card" : card === null ? "tick" : "hole",
      detail: card ? [cardGradeLine(card), card.variant].filter(Boolean).join(" · ") : card === null ? "You filled this one by hand." : other ? `You have a copy, but it is ${other}.` : "",
      offers: bySlot.get(slot) ?? [],
    }];
  }));
}
