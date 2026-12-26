import type { Metadata } from "next";
import Link from "@/components/Link";
import { notFound } from "next/navigation";
import { AutoRefresh } from "@/app/inbox/_components/AutoRefresh";
import type { RouteProps } from "@/app/cards/_lib/options";
import { parseId } from "@/app/reservations/_lib/forms";
import { BestRound } from "@/components/best/BestRound";
import { cardSetLine } from "@/components/format";
import { EmptyState } from "@/components/ui";
import { withWord } from "@/components/word/with-word";
import { getCurrentUser } from "@/lib/auth";
import { bestRound, getCaseEntry, getShowBySlug, myLooks } from "@/lib/data";
import { showPhase } from "@/lib/format";
import { goBackAction, holdCopyAction, restToWalkAction } from "./actions";

export const metadata: Metadata = { title: "The best copy", robots: { index: false } };

async function CopiesPage({ params }: RouteProps<"slug" | "showCardId">) {
  const { slug, showCardId } = await params;
  const id = parseId(showCardId), show = getShowBySlug(slug), entry = id === null ? null : getCaseEntry(id);
  if (!show || !entry || entry.show_id !== show.id) notFound();
  const user = await getCurrentUser();
  const at = new Date(), href = `/shows/${show.slug}/cards/${entry.show_card_id}`;
  const round = bestRound(user?.id ?? null, show, entry, { title: entry.name, line: cardSetLine(entry) }, at);
  return (
    <div className="page max-w-3xl!">
      <p className="mb-3"><Link href={href} className="inline-flex min-h-11 items-center font-bold underline decoration-line-strong decoration-2 underline-offset-4 hover:decoration-ink">Back to the card</Link></p>
      {round ? (
        <BestRound round={round} who={user?.id ?? 0} saved={user ? myLooks(user.id, show.id) : {}} stamp={at.getTime()} when={showPhase(show, at)} signIn={`/signin?next=${encodeURIComponent(`${href}/copies`)}`}
          acts={user ? { hold: holdCopyAction, goBack: goBackAction, rest: restToWalkAction } : null} />
      ) : <EmptyState title="Nothing to compare">This card has too little written on it to say which others are copies of it.</EmptyState>}
      <AutoRefresh everyMs={60_000} />
    </div>
  );
}

export default withWord(CopiesPage);
