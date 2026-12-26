// The vendor's side of "Guess the grade": which labels are covered, the code to scan, and what to cover next.
import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import { withWordAlong } from "@/components/word/with-word";
import Link from "@/components/Link";
import { QrCode } from "@/components/signs/QrCode";
import { Button, EmptyState, SubmitButton } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { MAX_COVERED, getShowBySlug, guessDesk } from "@/lib/data";
import { showPhase } from "@/lib/format";
import { siteOrigin } from "@/lib/origin";
import { coverAction, uncoverAction } from "./actions";

type Props = { params: Promise<{ slug: string }> };
export const metadata: Metadata = { title: "Guess the grade" };
/** Slabs to pick from before "more". */
const FIRST = 8;

async function GuessDeskPage({ params }: Props) {
  const show = getShowBySlug((await params).slug);
  if (!show) notFound();
  const base = `/my-shows/${show.slug}`, user = await requireUser(`${base}/guess`), desk = guessDesk(user.id, show), origin = siteOrigin(await headers()), phase = showPhase(show);
  const top = (
    <>
      <p className="mb-1 text-sm"><Link href={base} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">My case</Link></p>
      <h1 className="type-display text-heading md:text-4xl">Guess the grade</h1>
    </>
  );
  if (!desk || desk.reg.removed_at || phase === "past") {
    return (
      <div className="page max-w-2xl!">
        {top}
        <EmptyState className="mt-5" title={!desk ? "You are not a vendor at this show" : phase === "past" ? "This show is over" : "Your case was taken down"} action={<Button href={desk ? base : `/shows/${show.slug}`}>{desk ? "My case" : "To the show"}</Button>}>
          This is for slabs that stand on a table while the doors are open.
        </EmptyState>
      </div>
    );
  }
  const { covered, can, reg } = desk, full = covered.length >= MAX_COVERED;
  const row = (c: { show_card_id: number; title: string }) => (
    <li key={c.show_card_id}>
      <ActionForm action={coverAction.bind(null, c.show_card_id)} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-line py-2">
        <span className="min-w-0 flex-1 basis-40 leading-snug font-semibold wrap-anywhere">{c.title}</span>
        <SubmitButton variant="secondary" pendingLabel="Covering…"><span className="sr-only">{c.title}: </span>Cover the label</SubmitButton>
      </ActionForm>
    </li>
  );
  return (
    <div className="page max-w-2xl!">
      {top}
      {covered.length === 0 ? <p className="mt-2 text-lg leading-snug text-muted">Put a note over the label of a slab and stand it on your table. Visitors look at the card, tap a grade, and hear at once what the label says.</p> : (
        <>
          <p className="mt-2 text-lg leading-snug"><b>Stick a note over the whole label, front and back.</b> The number on it can be looked up. Then let people scan this:</p>
          {origin ? (
            <div className="mt-4 rounded-xl border border-line bg-white p-3"><QrCode value={`${origin}/shows/${show.slug}/guess/${reg.id}`} label="Code that opens the page to guess on" className="mx-auto w-full max-w-64" /></div>
          ) : <p className="mt-4">The code can’t be drawn from this address. Visitors also find it on the page of your case.</p>}
          <p className="mt-1 text-center"><Link href={`${base}/sign?for=guess&style=tent`} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">Print it as a sign</Link></p>
          {phase === "upcoming" && <p className="text-center text-muted">Guessing starts when the show opens.</p>}
          <h2 className="type-title mt-5 text-xl">{covered.length === 1 ? "Covered now" : `${covered.length} covered now`}</h2>
          <ul className="mt-2 space-y-3">
            {covered.map((c) => (
              <li key={c.show_card_id} className="rounded-xl border border-line bg-surface px-4 py-3" data-covered>
                <p className="leading-snug font-bold wrap-anywhere">{c.title}</p>
                <p className="mt-0.5 leading-snug">{c.not || c.words}</p>
                <ActionForm action={uncoverAction.bind(null, c.show_card_id)} className="mt-2"><SubmitButton variant="secondary" pendingLabel="Ending…"><span className="sr-only">{c.title}: </span>End this one</SubmitButton></ActionForm>
              </li>
            ))}
          </ul>
        </>
      )}
      <section className="mt-7" aria-labelledby="cover">
        <h2 id="cover" className="type-title text-xl">{covered.length ? "Cover another one" : "Which slab?"}</h2>
        {full ? <p className="mt-1">{MAX_COVERED} at once are enough. End one, and its place is free. The code stays the same.</p> : can.length === 0 ? (
          <p className="mt-1">No {covered.length ? "other " : ""}slab fits. It takes one on your table, not on hold, with a plain number on its label, such as PSA 8 or BGS 9.5.</p>
        ) : (
          <>
            <ul className="mt-2">{can.slice(0, FIRST).map(row)}</ul>
            {can.length > FIRST && <details><summary className="flex min-h-11 w-fit items-center font-bold underline decoration-2 underline-offset-4">{can.length - FIRST} more slabs</summary><ul>{can.slice(FIRST).map(row)}</ul></details>}
          </>
        )}
      </section>
    </div>
  );
}

export default withWordAlong(GuessDeskPage);
