import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { noCards } from "@/lib/tables/none";
import { withWordAlong } from "@/components/word/with-word";
import Link from "@/components/Link";
import { Button, EmptyState } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getRegistration, getShowBySlug, glassDesk, myCasePhotos } from "@/lib/data";
import { showPhase } from "@/lib/format";
import { packRows } from "@/lib/rows";
import { boxDesk } from "../boxes/desk";
import { CasePictures } from "../CasePictures";
import { GlassHere } from "./GlassHere";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const show = getShowBySlug((await params).slug);
  return { title: show ? `Lay out my case at ${show.name}` : "Show not found" };
}

async function GlassPage({ params }: Props) {
  const show = getShowBySlug((await params).slug);
  if (!show) notFound();
  const base = `/my-shows/${show.slug}`, user = await requireUser(`${base}/glass`), reg = getRegistration(user.id, show.id), past = showPhase(show) === "past";
  if (noCards(reg)) redirect(base);
  const desk = reg && !past ? glassDesk(user.id, show) : null;
  return (
    <div className="page max-w-4xl!">
      <p className="mb-2 text-sm"><Link href={base} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">My case</Link></p>
      {reg && !past && <CasePictures slug={show.slug} at="glass" />}
      <h1 className="type-display text-heading md:text-4xl">Lay out my case</h1>
      {!desk || !desk.cards.length ? (
        <EmptyState className="mt-5" title={!reg ? "You are not a vendor at this show" : past ? "This show is over" : "Your case is empty"} action={<Button href={reg ? base : `/shows/${show.slug}`}>{reg ? "My case" : "To the show"}</Button>}>
          {past ? "Lay out your case for the next one." : "Put cards in your case for this show, and ShowSwap says which of them go under the glass."}
        </EmptyState>
      ) : <GlassHere who={user.id} showId={show.id} slug={show.slug} cards={packRows(desk.cards)} plan={desk.plan} v={desk.v} rows={desk.rows} photos={myCasePhotos(user.id, show).photos.length} boxes={boxDesk(user.id, desk.regId)} />}
    </div>
  );
}

export default withWordAlong(GlassPage);
