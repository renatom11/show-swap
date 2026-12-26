import { ActionForm } from "@/app/cards/_components/ActionForm";
import { CardFace } from "@/components/CardFace";
import { cardSetLine } from "@/components/format";
import { Badge, SubmitButton } from "@/components/ui";
import { tasteOf, type KeptAnswer } from "@/lib/data";
import { forgetTasteAction } from "./actions";

/** At the end of the warm-up: everything it knows about the person looking, who sees it, and the way to be rid of it. Works signed out as well. */
export function WhatYouSaid({ taste, signedIn, showId }: { taste: readonly KeptAnswer[]; signedIn: boolean; showId?: number }) {
  const said = tasteOf(taste)?.answers ?? [];
  return (
    <section id="taste" aria-labelledby="taste-title" className="mt-10 max-w-3xl scroll-mt-20">
      <h2 id="taste-title" className="type-display text-2xl md:text-3xl">What ShowSwap thinks you like</h2>
      <p className="mt-1">Only you see this. {signedIn ? "It is kept with your account" : "You are not signed in, so it is kept on this device and not by us"}, and used for the order of the cards and booths you see. Vendors are never told what you said yes or no to, and it is in no count. A want you add counts like any other: vendors see how many people want a card once at least three do, never who.</p>
      <ActionForm action={forgetTasteAction.bind(null, null, showId)} className="mt-4">
        <SubmitButton variant="danger" pendingLabel="Erasing…">Erase it</SubmitButton>
      </ActionForm>
      <details className="mt-4 border-y border-line">
        <summary className="flex min-h-12 items-center font-bold">What you said ({said.length})</summary>
        <p className="mb-2 text-muted">This is all it goes by. Take one out if it was a slip of the thumb.</p>
        <ol className="divide-y divide-line">
          {said.map((a) => (
            <li key={a.card.id} className="flex flex-wrap items-start gap-3 py-3">
              <div className="w-11 shrink-0"><CardFace card={{ ...a.card, image_url: "" }} compact /></div>
              <div className="min-w-0 flex-1 basis-40 leading-snug">
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1"><Badge tone={a.liked ? "sale" : "neutral"}>{a.liked ? "Yes" : "No"}</Badge><b className="min-w-0 wrap-anywhere">{a.card.name}</b></p>
                <p className="mt-0.5 text-sm wrap-anywhere text-muted">{[a.card.grader && `${a.card.grader} ${a.card.grade}`, cardSetLine(a.card)].filter(Boolean).join(" · ")}</p>
                <p className="mt-0.5 text-sm">{a.why}</p>
              </div>
              <ActionForm action={forgetTasteAction.bind(null, a.card.id, undefined)} className="ml-auto shrink-0">
                <SubmitButton variant="ghost" size="sm" className="-mr-3">Forget<span className="sr-only"> what you said about {a.card.name}</span></SubmitButton>
              </ActionForm>
            </li>
          ))}
        </ol>
      </details>
    </section>
  );
}
