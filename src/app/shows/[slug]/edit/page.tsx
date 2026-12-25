import type { Metadata } from "next";
import Link from "@/components/Link";
import { notFound } from "next/navigation";
import { Button, EmptyState, PageHeader, Panel } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { dealersTakingPart, getShowBySlug, getShowHours, hasPaper, stampTotals } from "@/lib/data";
import { hoursField } from "@/lib/hours";
import { showPhase } from "@/lib/format";
import { plural } from "@/components/format";
import { EndShow } from "../_components/EndShow";
import { InviteVendors } from "../_components/InviteVendors";
import { LastVendors } from "../_components/LastVendors";
import { ShowForm } from "../../_components/ShowForm";
import { updateShowAction } from "../../actions";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const show = getShowBySlug((await params).slug);
  return { title: show ? `Edit ${show.name}` : "Show not found" };
}

export default async function EditShowPage({ params }: Props) {
  const { slug } = await params;
  const show = getShowBySlug(slug);
  if (!show) notFound();
  const user = await requireUser(`/shows/${show.slug}/edit`);
  if (show.organizer_id !== user.id) {
    return (
      <div className="page-narrow">
        <h1 className="sr-only">Edit {show.name}</h1>
        <EmptyState title="Only the organizer can edit this show" action={<Button href={`/shows/${show.slug}`}>Back to the show</Button>}>
          You’re signed in as {user.name}. If you run this show, sign in with the account that listed it.
        </EmptyState>
      </div>
    );
  }
  // Nobody joins a show that is over, and there is no door to hang a sign on.
  const past = showPhase(show) === "past";
  const trail = stampTotals(user.id, show.id), dealing = dealersTakingPart(user.id, show.id);
  return (
    <div className="page-narrow">
      <PageHeader title="Edit show" subtitle={<>The link to <b className="text-ink">{show.name}</b> stays the same if you rename it.</>} />
      <Panel>
        <ShowForm
          action={updateShowAction.bind(null, show.id)}
          initial={{
            name: show.name, starts_on: show.starts_on, ends_on: show.ends_on, timezone: show.timezone, venue: show.venue,
            city: show.city, region: show.region, description: show.description, tables: show.table_count ? String(show.table_count) : "", hours: hoursField(getShowHours(show)), address: show.address ?? "", entry: show.entry ?? "", entry_child: show.entry_child ?? "", help_desk: show.help_desk ?? "",
          }}
          submitLabel="Save changes"
          pendingLabel="Saving…"
          cancelHref={`/shows/${show.slug}`}
        />
      </Panel>
      {!past && !show.called_off && <Panel title="Invite vendors" className="mt-6">
        <p className="mb-4 text-muted">A short message with the link that signs a vendor up for this show. Paste it into a text, an email or your vendor group.</p>
        <InviteVendors show={show} />
        <LastVendors show={show} />
        <p className="mt-4 text-muted">Not sure whom to ask? <Link href={`/shows/${show.slug}/edit/missing`} className="font-bold text-ink underline underline-offset-4">What this hall is missing</Link> says which kinds of card people want and no table has listed.</p>
        {dealing !== null && <p className="mt-4 text-muted">{dealing} vendors deal with each other before the doors open.</p>}
      </Panel>}
      {!past && <Panel title="Your tables" className="mt-6">
        <p className="mb-4 text-muted">A wrong booth number, a table where nobody came, a word to all vendors, or your own list next to who has signed up.</p>
        <Button href={`/shows/${show.slug}/edit/tables`} variant="secondary">Look after the tables</Button>
      </Panel>}
      {past && hasPaper(user.id, show.id) && <p className="mt-6"><Link href={`/shows/${show.slug}/edit/tables`} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">Your own list of tables</Link></p>}
      <Panel title="Same show, next date" className="mt-6">
        <p className="mb-4 text-muted">Give a date, and the next show is there with this hall, its map, its times and your text.</p>
        <Button href={`/shows/${show.slug}/edit/again`} variant="secondary">List the next one</Button>
      </Panel>
      <Panel title="What people ask for" className="mt-6">
        <p className="mb-4 text-muted">{past ? "Every card search at your show: what the room was after, and what no case had. For the tables of your next show." : "Every card search at your show: what the room is after and what no case has. And where the crowd goes: the rows it misses and the aisles that jam."}</p>
        <Button href={`/shows/${show.slug}/edit/asks`} variant="secondary">See what people ask for</Button>
      </Panel>
      {(!past || trail.stamps > 0) && <Panel title="Cards just to see" className="mt-6">
        <p className="mb-4 text-muted">
          {trail.stamps > 0
            ? <><b className="text-ink">{plural(trail.stamps, "stamp")} collected</b>, by {plural(trail.people, "person", "people")} who went to see {plural(trail.cards, "card")} that {trail.cards === 1 ? "was" : "were"} not for sale.</>
            : "Vendors bring cards that are not for sale, too. People can go and see them, and collect a stamp for each. Nothing to do here before the show but print the poster."}
        </p>
        {!past && <Button href={`/shows/${show.slug}/trail/poster`} variant="secondary">Print the poster</Button>}
      </Panel>}
      {!past && <>
      <Panel title="Trade night" className="mt-6">
        <p className="mb-4 text-muted">An evening of trading at folding tables, seated so that everybody meets somebody with a card they want.</p>
        <Button href={`/shows/${show.slug}/edit/trade-night`} variant="secondary">Set up a trade night</Button>
      </Panel>
      <Panel title="Floor map and entrance sign" className="mt-6">
        <p className="mb-4 text-muted">Lay out the hall so visitors can find a booth, and print a poster for the door that opens the show’s card search.</p>
        <div className="flex flex-wrap gap-3">
          <Button href={`/shows/${show.slug}/edit/map`} variant="secondary">Floor map</Button>
          <Button href={`/shows/${show.slug}/sign`} variant="secondary">Entrance sign</Button>
          <Button href={`/shows/${show.slug}/post`} variant="secondary">A picture to post</Button>
        </div>
      </Panel>
      </>}
      <EndShow userId={user.id} show={show} />
    </div>
  );
}
