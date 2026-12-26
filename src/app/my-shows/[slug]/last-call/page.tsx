import type { Metadata } from "next";
import { withWordAlong } from "@/components/word/with-word";
import Link from "@/components/Link";
import { notFound } from "next/navigation";
import { plural } from "@/components/format";
import { Button, EmptyState } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getRegistration, getShowBySlug, lastCallPicker } from "@/lib/data";
import { shortTime, spanText } from "@/lib/hours";
import { packRows } from "@/lib/rows";
import { PickCards } from "./PickCards";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const show = getShowBySlug((await params).slug);
  return { title: show ? `Last call: your cards at ${show.name}` : "Show not found" };
}

async function VendorLastCallPage({ params }: Props) {
  const show = getShowBySlug((await params).slug);
  if (!show) notFound();
  const base = `/my-shows/${show.slug}`;
  const user = await requireUser(`${base}/last-call`);
  const back = <p className="mb-2 text-sm"><Link href={base} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">My case</Link></p>;
  if (!getRegistration(user.id, show.id)) {
    return (
      <div className="page max-w-3xl!">
        <h1 className="sr-only">Last call</h1>
        <EmptyState title="You are not a vendor at this show" action={<Button href={`/shows/${show.slug}/last-call`}>See the last call</Button>}>Vendors pick cards here that they would like to talk about before closing.</EmptyState>
      </div>
    );
  }
  const pick = lastCallPicker(user.id, show.id);
  const { doors } = pick;
  if (!doors || doors.state === "closed") {
    const over = pick.phase === "past" || doors !== null;
    return (
      <div className="page max-w-3xl!">
        {back}
        <h1 className="sr-only">Last call</h1>
        <EmptyState title={over ? "The doors are closed" : "This opens when the show does"} action={<Button href={over ? `${base}/pack` : base}>{over ? "Pack up" : "Back to my case"}</Button>}>
          {over ? "Last call is over, and your cards are off it. What is left is on your list for the way home." : "On the day, you pick the cards you would rather talk about than carry home. ShowSwap gets the list ready."}
        </EmptyState>
      </div>
    );
  }
  const left = [pick.promised && `${plural(pick.promised, "card")} somebody is counting on`, pick.pc && `${plural(pick.pc, "card")} from your personal collection`].filter(Boolean);
  return (
    <div className="page max-w-3xl!">
      {back}
      <header className="mb-5">
        <h1 className="type-display text-heading md:text-4xl">I’d rather not carry these home</h1>
        <p className="mt-2 text-lg">
          {doors.left !== null && <b>{doors.demo ? "" : `Doors close at ${shortTime(doors.closes!)}. `}{spanText(doors.left)} left. </b>}
          Pick the cards you would like people to come and talk about. It ends by itself when the {doors.closes === null ? "day does" : "doors close"}.
        </p>
        {left.length > 0 && <p className="mt-2 text-sm text-muted">Not on this list: {left.join(" and ")}.</p>}
      </header>
      {pick.cards.length === 0 ? (
        <EmptyState title="Nothing to pick from" action={<Button href={base}>Back to my case</Button>}>Every card you have at the show is promised, sold, back in the box or personal collection.</EmptyState>
      ) : (
        <PickCards
          showId={show.id} publicHref={`/shows/${show.slug}/last-call`} limit={pick.limit} called={pick.called}
          rows={packRows(pick.cards.map(({ card: c, reasons, picked }) => ({
            show_card_id: c.show_card_id, reasons, picked, name: c.name, category: c.category, set_name: c.set_name, card_number: c.card_number, year: c.year,
            variant: c.variant, condition: c.condition, grader: c.grader, grade: c.grade, image_url: c.image_url,
          })))}
        />
      )}
    </div>
  );
}

export default withWordAlong(VendorLastCallPage);
