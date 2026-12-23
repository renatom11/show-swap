import Link from "next/link";
import { CardFace } from "@/components/CardFace";
import { plural } from "@/components/format";
import { Panel } from "@/components/ui";
import { myTrailPieces, storyPrompt, thanksLine, trailThanks } from "@/lib/data";
import { showPhase } from "@/lib/format";
import type { Show } from "@/lib/types";
import { StoryForm } from "./StoryForm";

/**
 * The PC trail on a vendor's case page. During the show each card is one tap from its code, because somebody is standing at
 * the table. The story is asked for only after somebody has come to see a card that has none: it has just been told out loud.
 */
export function TrailStrip({ show, userId }: { show: Show; userId: number }) {
  const phase = showPhase(show);
  const list = `/my-shows/${show.slug}/stamp`;
  const link = "inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4";
  if (phase === "past") {
    const thanks = thanksLine(trailThanks(userId, show.id));
    return thanks && (
      <Panel className="mb-6">
        <p className="type-title text-lg leading-snug">{thanks}</p>
        <Link href={list} className={link}>See how many came for each card</Link>
      </Panel>
    );
  }
  const pieces = myTrailPieces(userId, show.id).filter((p) => p.location !== "off_site");
  if (!pieces.length) return null;
  if (phase === "upcoming") {
    return (
      <Panel className="mb-6 flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
        <p className="min-w-0 basis-72 grow"><b>{pieces.length === 1 ? "Your personal collection card is" : `${pieces.length} of your personal collection cards are`} on the PC trail.</b> <span className="text-muted">People can plan a walk to see {pieces.length === 1 ? "it" : "them"}.</span></p>
        <Link href={list} className={link}>Your cards on the trail</Link>
      </Panel>
    );
  }
  const { people } = trailThanks(userId, show.id);
  const ask = storyPrompt(userId, show.id);
  return (
    <Panel className="mb-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6">
        <h2 className="type-title text-lg">Did they come to see one of these?</h2>
        <Link href={list} className={link}>{people > 0 ? `${plural(people, "person", "people")} came so far` : "Your cards on the trail"}</Link>
      </div>
      <p className="text-muted">Tap the card and show them your screen. They get its stamp.</p>
      <div className="-mx-4 mt-3 overflow-x-auto px-4">
        <ul className="flex w-max gap-2.5">
          {pieces.map((p) => (
            <li key={p.show_card_id}>
              <Link href={`${list}/${p.show_card_id}`} aria-label={`Show the stamp code for ${p.name}`} className="flex w-26 flex-col items-center rounded-lg border-2 border-line-strong bg-surface p-2 hover:border-ink">
                <span className="felt w-full rounded px-3 py-2"><CardFace card={p} compact /></span>
                <span className="mt-1.5 line-clamp-2 w-full text-center text-sm leading-tight font-bold wrap-anywhere">{p.name}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
      {ask && (
        <details className="mt-3 border-t border-line pt-2">
          <summary className="flex min-h-11 items-center gap-2 leading-snug">
            <span><b>You have told {ask.people === 1 ? "someone" : `${ask.people} people`} about your {ask.name}.</b> <span className="underline decoration-2 underline-offset-4">Write it on its placard</span></span>
          </summary>
          <div className="pt-3 pb-1"><StoryForm cardId={ask.card_id} name={ask.name} story="" canDecline /></div>
        </details>
      )}
    </Panel>
  );
}
