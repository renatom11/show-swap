import type { Metadata } from "next";
import Link from "@/components/Link";
import { notFound } from "next/navigation";
import { one } from "@/app/_lib/form";
import { dropMissingPhotoAction, foundMissingAction, missingPoliceAction, renewMissingAction, startMissingAction } from "@/app/missing/actions";
import { Button, Checkbox, Input, Notice, PageHeader, Panel, Select, SubmitButton } from "@/components/ui";
import { plural } from "@/components/format";
import { requireUser } from "@/lib/auth";
import { MAX_POLICE, MISSING_BACK_DAYS, MISSING_DAYS, MISSING_NEAR_DAYS, getCard, mayCallMissing, missingPlaces, myMissing, type MyMissing } from "@/lib/data";
import { cardTitle, showToday } from "@/lib/format";
import { dayWords } from "@/lib/scan/missing";
import { ActionForm } from "../../_components/ActionForm";
import { toId, type RouteProps } from "../../_lib/options";
import { PhotoField } from "./PhotoField";

export const metadata: Metadata = { title: "A slab is missing", robots: { index: false } };
const NEVER = "Please do not confront anybody, even if you think you know who has it. You may be wrong, and it is not safe.";

/** Owner only: say that a slab is missing, and everything about that notice afterwards. */
export default async function MissingCardPage({ params, searchParams }: RouteProps<"id">) {
  const id = toId((await params).id) ?? 0;
  const user = await requireUser(`/cards/${id}/missing`);
  const card = getCard(id);
  if (!card || card.owner_id !== user.id) notFound();
  const sp = await searchParams;
  const from = one(sp.show);
  const notice = myMissing(user.id, card.id);
  const may = notice ? null : mayCallMissing(user.id, card.id);
  const back = <p className="mb-1 text-sm"><Link href={`/cards/${card.id}`} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">{card.name}</Link></p>;

  if (notice) return <div className="page-narrow">{back}<Up n={notice} cardId={card.id} fresh={one(sp.up) !== ""} /></div>;
  if (!may!.ok) {
    return (
      <div className="page-narrow">
        {back}
        <PageHeader title="No notice for this card" subtitle={cardTitle(card)} />
        <p className="text-lg">{may!.why}.</p>
        <div className="mt-5 flex flex-wrap gap-3">{may!.need === "cert" ? <Button href={`/cards/${card.id}`}>Add its cert number</Button> : <Button href={`/cards/${card.id}`} variant="secondary">Back to the card</Button>}</div>
        <Panel title="What you can still do" className="mt-8"><Next grader={card.grader} show={null} /></Panel>
      </div>
    );
  }

  const places = missingPlaces(user.id);
  const at = places.find((p) => from && p.slug === from) ?? places.find((p) => p.mine);
  // The day it is at that show. The latest one that can be picked is the latest it is anywhere in the list.
  const today = showToday(at?.timezone), latest = [showToday(null), ...places.map((p) => showToday(p.timezone))].sort().at(-1);
  const day = at && at.ends_on < today ? at.ends_on : today;
  return (
    <div className="page-narrow">
      {back}
      <PageHeader title="Is this slab missing?" subtitle={<>{cardTitle(card)}, cert <b className="type-number text-ink">{card.cert_number}</b></>} />
      <p className="mb-5">Look once more first: the bottom of the box, under the table cloth, the bag you came with. If it is not there, a notice tells whoever has this exact slab in front of them, before they put it in a case or take it in a deal.</p>
      <ActionForm action={startMissingAction.bind(null, card.id)} className="space-y-5">
        <Select
          label="Where did you last have it?" name="show" defaultValue={at ? String(at.show_id) : ""}
          options={[...places.map((p) => ({ value: String(p.show_id), label: [p.place, p.name].filter(Boolean).join(": ") })), { value: "", label: "Not at a show" }]}
          hint={`Shows of the last ${MISSING_BACK_DAYS} days.`}
        />
        <Input label="On which day?" name="last_on" type="date" defaultValue={day} min={may!.from} max={latest} required />
        <Checkbox name="tell" defaultChecked label="Tell vendors now" hint={`Those at that show, and at shows in the same state in the next ${MISSING_NEAR_DAYS / 7} weeks. Without this, people only hear of it when they have the slab in front of them.`} />
        <Input label="Police report number" name="police" optional maxLength={MAX_POLICE} hint="Only you see it. You can add it later, and a picture too." />
        <Panel title="What others read">
          <p className="font-bold">“The owner of this slab says it went missing in {at?.place || "Novi"} on {dayWords(day)}.”</p>
          <p className="mt-2 text-sm text-muted">With the town and the day you pick, the card, and its cert number. Not your name, and nothing about how it went. Whoever has it now may have bought it in good faith, so nobody is accused.</p>
        </Panel>
        <SubmitButton size="lg" pendingLabel="Putting it up…">Put up the notice</SubmitButton>
        <p className="text-sm text-muted">It is up for {MISSING_DAYS} days, and you can renew it. The card is marked as not at the show, so that nobody comes for it.</p>
      </ActionForm>
    </div>
  );
}

function Up({ n, cardId, fresh }: { n: MyMissing; cardId: number; fresh: boolean }) {
  if (n.status === "removed") {
    return (
      <>
        <PageHeader title="Your notice was taken down" subtitle={n.title} />
        <p className="text-lg">The people who run ShowSwap looked at it and took it down. Everybody who was told has heard that it is over. Another one for this slab cannot go up for now.</p>
        <Panel title="What you can still do" className="mt-8"><Next grader={n.grader} show={n.show} /></Panel>
      </>
    );
  }
  const soon = (Date.parse(n.until) - new Date().getTime()) / 86_400_000 < 7;
  return (
    <>
      <PageHeader title={n.status === "paused" ? "Your notice is paused" : "Your notice is up"} subtitle={<>{n.title}, cert <b className="type-number text-ink">{n.cert}</b></>} />
      {fresh && n.status === "open" && <Notice tone="success" className="mb-5">It is up. {n.told ? `${plural(n.told, "vendor")} got an alert.` : "Whoever has this slab in front of them will read it."}</Notice>}
      {n.status === "paused" ? (
        <p className="text-lg">Somebody told us that there may be a mistake. Nobody sees the notice until the people who run ShowSwap have looked at it. You hear when they have.</p>
      ) : (
        <>
          <p className="text-lg font-bold">“{n.words}”</p>
          <p className="mt-1 text-muted">Until {dayWords(n.until.slice(0, 10))}. {n.told ? `${plural(n.told, "vendor")} got an alert, and whoever` : "Whoever"} scans, adds or is handed this exact slab reads it.</p>
        </>
      )}
      <ActionForm action={foundMissingAction.bind(null, n.id, cardId)} className="mt-6">
        <SubmitButton size="lg" block pendingLabel="One moment…">I have it again</SubmitButton>
        <p className="mt-2 text-sm text-muted">Everybody who was told hears that it is over. The card’s passport never mentions it.</p>
      </ActionForm>
      {n.status === "open" && soon && <ActionForm action={renewMissingAction.bind(null, n.id)} className="mt-4"><SubmitButton variant="secondary" block pendingLabel="One moment…">Still missing, keep it up another {MISSING_DAYS} days</SubmitButton></ActionForm>}

      {n.seen && n.status === "open" && (
        <Notice className="mt-6">Somebody saw your notice. We never say who, where or when: whoever has the slab may have bought it in good faith, and it is their choice to write to you. If they do, it is in your messages.</Notice>
      )}
      <Panel title={n.seen ? "What you can do next" : "What you can do meanwhile"} className="mt-6"><Next grader={n.grader} show={n.show} /></Panel>
      <Panel title="For your own file" className="mt-6">
        <p className="mb-4 text-sm text-muted">Only you see this. It is deleted when the notice ends.</p>
        <ActionForm action={missingPoliceAction.bind(null, n.id)} className="mb-6 space-y-3">
          <Input label="Police report number" name="police" defaultValue={n.police} key={n.police} optional maxLength={MAX_POLICE} />
          <SubmitButton variant="secondary" size="sm" pendingLabel="Saving…">Save the number</SubmitButton>
        </ActionForm>
        {n.photo && (
          <div className="mb-4">
            {/* Private, and never cached: not through the image optimizer. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/missing/${n.id}/photo`} alt={`Your picture of ${n.title}`} className="max-h-80 max-w-full rounded-lg border border-line" />
            <ActionForm action={dropMissingPhotoAction.bind(null, n.id)}><SubmitButton variant="ghost" size="sm" className="px-0!" pendingLabel="One moment…">Delete the picture</SubmitButton></ActionForm>
          </div>
        )}
        <PhotoField missingId={n.id} has={n.photo} />
      </Panel>
    </>
  );
}

function Next({ grader, show }: { grader: string; show: MyMissing["show"] }) {
  return (
    <ul className="list-disc space-y-2 pl-5">
      <li><b>{grader || "The grading company"}:</b> ask whether they can note that this cert number is missing.</li>
      <li><b>The show’s organizer:</b> ask at the desk whether it was handed in, and leave your name.{show && <> <Link href={`/shows/${show.slug}`} className="font-bold underline underline-offset-4">{show.name}</Link></>}</li>
      <li><b>The police:</b> if you think that it was taken, report it, with the cert number and a photo. Your insurer may ask for the report.</li>
      <li><b>Money:</b> if somebody asks to be paid before you get it back, do not pay. Tell the police, and report the message here.</li>
      <li>{NEVER}</li>
    </ul>
  );
}
