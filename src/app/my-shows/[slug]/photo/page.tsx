import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { withWordAlong } from "@/components/word/with-word";
import Link from "@/components/Link";
import { TableWatch } from "@/components/table/TableWatch";
import { Button, EmptyState } from "@/components/ui";
import { cardGradeLine, cardSetLine } from "@/components/format";
import { requireUser } from "@/lib/auth";
import { caseValues, getCase, getRegistration, getShowBySlug, glassRows, helpNews, myCasePhotos, sentToMe, spotsWaiting, tableNews, tablesAt } from "@/lib/data";
import { showPhase } from "@/lib/format";
import { CasePictures } from "../CasePictures";
import type { DeskCard } from "./PhotoDesk";
import { PhotoDeskHere } from "./PhotoDeskHere";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const show = getShowBySlug((await params).slug);
  return { title: show ? `Photo of your case at ${show.name}` : "Show not found" };
}

async function CasePhotoPage({ params }: Props) {
  const show = getShowBySlug((await params).slug);
  if (!show) notFound();
  const base = `/my-shows/${show.slug}`, user = await requireUser(`${base}/photo`), reg = getRegistration(user.id, show.id), phase = showPhase(show);
  const entries = reg ? getCase(reg.id).filter((e) => e.location !== "off_site") : [], values = reg && entries.length ? caseValues(reg.id, entries.map((e) => ({ card_id: e.id }))) : {};
  // What lies in the glass first, and there the dearest: those are what people ask about. Only their vendor sees this order.
  const cards = entries.map((e) => ({ e, cents: values[e.id]?.cents ?? 0 })).sort((a, b) => Number(a.e.location !== "on_floor") - Number(b.e.location !== "on_floor") || b.cents - a.cents || a.e.show_card_id - b.e.show_card_id)
    .map(({ e }): DeskCard => ({ id: e.show_card_id, card_id: e.id, name: e.name, sub: [cardGradeLine(e), cardSetLine(e)].filter(Boolean).join(" · "), many: e.quantity, status: e.status, set: e.set_name, cat: e.category, slab: e.grader !== "" }));
  return (
    <div className="page max-w-3xl!">
      <p className="mb-2 text-sm"><Link href={base} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">My case</Link></p>
      {reg && phase !== "past" && <CasePictures slug={show.slug} at="photo" />}
      <h1 className="type-display text-heading md:text-4xl">Photo of your case</h1>
      {!reg || reg.removed_at || phase === "past" ? (
        <EmptyState className="mt-5" title={!reg ? "You are not a vendor at this show" : phase === "past" ? "This show is over" : "Your case was taken down"} action={<Button href={reg ? base : `/shows/${show.slug}`}>{reg ? "My case" : "To the show"}</Button>}>
          {phase === "past" ? "Photos of cases go a week after a show." : "This works with a case that visitors can see."}
        </EmptyState>
      ) : (
        <PhotoDeskHere who={user.id} showId={show.id} slug={show.slug} cards={cards} plan={glassRows(user.id, reg.id)} caseHref={`/shows/${show.slug}/vendors/${reg.id}`} {...myCasePhotos(user.id, show)} />
      )}
      {phase === "live" && reg && <TableWatch href={`/shows/${show.slug}/live?of=table`} version={tableNews(tablesAt(user.id, show.id), sentToMe(user.id, show)) + helpNews(user.id, show.id) + spotsWaiting(user.id, show.id).v} everyMs={15_000} />}
    </div>
  );
}

export default withWordAlong(CasePhotoPage);
