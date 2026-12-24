import type { Metadata } from "next";
import Link from "@/components/Link";
import { tasteFor } from "@/app/_lib/taste";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import { forgetTasteAction } from "@/app/shows/[slug]/warm-up/actions";
import { WarmUpInvite } from "@/components/taste/WarmUpInvite";
import { CardFace } from "@/components/CardFace";
import { cardSetLine } from "@/components/format";
import { ROUTES } from "@/components/routes";
import { Badge, Button, EmptyState, PageHeader, Panel, SubmitButton } from "@/components/ui";
import { getCurrentUser } from "@/lib/auth";
import { tasteOf, warmUpShow } from "@/lib/data";

export const metadata: Metadata = { title: "What ShowSwap thinks you like", robots: { index: false } };

/** Everything the warm-up knows about the person looking, and the way to be rid of it. Works signed out as well. */
export default async function TastePage() {
  const user = await getCurrentUser();
  const taste = tasteOf(await tasteFor(user?.id ?? null));
  const show = warmUpShow();
  if (!taste) {
    return (
      <div className="page max-w-3xl!">
        <PageHeader title="What ShowSwap thinks you like" subtitle="Nothing so far. You have not told us anything." />
        {show ? <WarmUpInvite slug={show.slug} played={false} showName={show.name}>What you said, and what we make of it, is then here to look at and to erase.</WarmUpInvite>
          : <EmptyState title="No show has cards to ask you about yet" action={<Button href={ROUTES.shows}>Browse shows</Button>}>When one does, say yes or no to a few of them here.</EmptyState>}
      </div>
    );
  }
  const { portrait: p, answers } = taste;
  return (
    <div className="page max-w-3xl!">
      <PageHeader title="What ShowSwap thinks you like" />
      <section className="felt rounded-xl p-5 md:p-6">
        <h2 className="type-display text-heading md:text-4xl">{p.title}</h2>
        <div className="mt-3 space-y-1.5 text-on-felt">{p.because.map((b) => <p key={b}>{b}</p>)}</div>
        {show && <Button href={`/shows/${show.slug}/warm-up`} className="mt-5">Your booths at {show.name}</Button>}
      </section>

      <Panel className="mt-6" title="Who sees this">
        <p>Only you. {user ? "It is kept with your account" : "You are not signed in, so it is kept on this device and not by us"}, and used for the order of cards and booths you see. Vendors and other visitors are never shown it, and it is not in any count.</p>
        {!user && <p className="mt-2 text-muted">Create an account or sign in, and it moves there.</p>}
        <ActionForm action={forgetTasteAction.bind(null, null)} className="mt-4">
          <SubmitButton variant="danger" pendingLabel="Erasing…">Erase all of it</SubmitButton>
        </ActionForm>
      </Panel>

      <h2 className="type-title mt-8 mb-1 text-xl">What you said</h2>
      <p className="mb-3 text-muted">This is all it goes by. Take one out if it was a slip of the thumb.</p>
      <ol className="divide-y divide-line rounded-xl border border-line bg-surface">
        {answers.map((a) => (
          <li key={a.card.id} className="flex items-start gap-3 px-4 py-3">
            <div className="w-11 shrink-0"><CardFace card={{ ...a.card, image_url: "" }} compact /></div>
            <div className="min-w-0 flex-1 leading-snug">
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1"><Badge tone={a.liked ? "sale" : "neutral"}>{a.liked ? "Yes" : "No"}</Badge><b className="min-w-0 wrap-anywhere">{a.card.name}</b></p>
              <p className="mt-0.5 text-sm wrap-anywhere text-muted">{[a.card.grader && `${a.card.grader} ${a.card.grade}`, cardSetLine(a.card)].filter(Boolean).join(" · ")}</p>
              <p className="mt-0.5 text-sm">{a.why}</p>
            </div>
            <ActionForm action={forgetTasteAction.bind(null, a.card.id)} className="shrink-0">
              <SubmitButton variant="ghost" size="sm" className="-mr-3">Forget<span className="sr-only"> what you said about {a.card.name}</span></SubmitButton>
            </ActionForm>
          </li>
        ))}
      </ol>
      <p className="mt-6"><Link href={ROUTES.wants} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">Your want list</Link></p>
    </div>
  );
}
