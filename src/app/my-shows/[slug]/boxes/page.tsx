import type { Metadata } from "next";
import { withWordAlong } from "@/components/word/with-word";
import Link from "@/components/Link";
import { notFound, redirect } from "next/navigation";
import { noCards } from "@/lib/tables/none";
import { Button, EmptyState } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { boxCards, boxesToSay, getRegistration, getShowBySlug, myBoxes, myDigBoxes } from "@/lib/data";
import { packRows } from "@/lib/rows";
import { BoxDesk } from "./BoxDesk";
import { NobodyLists } from "./NobodyLists";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const show = getShowBySlug((await params).slug);
  return { title: show ? `Your boxes at ${show.name}` : "Show not found" };
}

async function BoxesPage({ params }: Props) {
  const show = getShowBySlug((await params).slug);
  if (!show) notFound();
  const base = `/my-shows/${show.slug}`;
  const user = await requireUser(`${base}/boxes`);
  const reg = getRegistration(user.id, show.id);
  if (noCards(reg)) redirect(base);
  const cards = reg ? boxCards(reg.id) : [];
  return (
    <div className="page max-w-3xl!">
      <p className="mb-2 text-sm"><Link href={base} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">My case</Link></p>
      <header className="mb-5">
        <h1 className="type-display text-heading md:text-4xl">Find it in the box</h1>
        <p className="mt-2 text-lg leading-snug">Say once how a box is sorted. Then search your case, and each card says which row it is in and which two cards it is between.</p>
      </header>
      {cards.length ? <BoxDesk cards={packRows(cards)} plan={{ ...myBoxes(user.id), who: user.id }} slug={show.slug} /> : (
        <EmptyState title={reg ? "Your case is empty" : "You are not a vendor at this show"} action={<Button href={reg ? `${base}/add` : `/shows/${show.slug}`}>{reg ? "Add cards" : "To the show"}</Button>}>
          {reg ? "Where a card lies is worked out from the cards in your case. Add them first." : "This works with the cards in your case at a show."}
        </EmptyState>
      )}
      {reg && <NobodyLists who={user.id} showId={show.id} boxes={myDigBoxes(user.id)} offers={boxesToSay(user.id, show.id)} className="mt-10 scroll-mt-20" />}
    </div>
  );
}

export default withWordAlong(BoxesPage);
