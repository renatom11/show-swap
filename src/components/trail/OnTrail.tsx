import Link from "@/components/Link";
import { Button } from "@/components/ui";
import { getStories, onTrail, seenCounts, seenLine, stampsClosed } from "@/lib/data";
import { showPhase } from "@/lib/format";
import type { CaseEntry, Show } from "@/lib/types";
import { StoryForm } from "./StoryForm";

/** On a personal collection card's page: its owner's story, how many people have been to see it, and the way to its exhibit. */
export function OnTrail({ entry, show, userId }: { entry: CaseEntry; show: Show; userId?: number }) {
  if (entry.intent !== "pc" || entry.status === "sold" || entry.status === "traded") return null;
  const story = entry.lent ? "" : getStories([entry.id]).get(entry.id) ?? "";
  const seen = seenLine(seenCounts([entry.id], show.id).get(entry.id) ?? { total: 0, here: 0 });
  const mine = userId === entry.vendor_id;
  const hung = onTrail(entry);
  if (!story && !seen && !mine && !hung) return null;
  const link = "inline-flex min-h-11 items-center font-bold underline decoration-[#b9ab7c] decoration-2 underline-offset-4";
  return (
    <section aria-label="Not for sale, but you can see it" className="placard rounded-sm p-4 md:p-5">
      {story && <blockquote className="border-l-4 border-[#d8b54a] pl-3 text-xl leading-snug font-semibold wrap-anywhere">“{story}”</blockquote>}
      {seen && <p className={story ? "mt-3 font-bold" : "font-bold"}>{seen}</p>}
      {hung && (
        <p className={story || seen ? "mt-1" : undefined}>
          {!story && !seen && <>Not for sale, and worth the walk. </>}
          <Link href={`/shows/${show.slug}/trail/${entry.show_card_id}`} className={link}>
            {showPhase(show) === "past" ? "It was here just to be seen" : "Go and see it"}
          </Link>
        </p>
      )}
      {mine && (
        <div className="on-surface mt-3 space-y-2 rounded-lg bg-surface p-3">
          {!stampsClosed(entry, show) && <Button href={`/my-shows/${show.slug}/stamp/${entry.show_card_id}`} block>Show its stamp code</Button>}
          <details>
            <summary className="flex min-h-11 w-fit items-center font-bold underline decoration-line-strong decoration-2 underline-offset-4">{story ? "Change its story" : "Add its story"}</summary>
            <div className="pt-2"><StoryForm cardId={entry.id} name={entry.name} story={story} /></div>
          </details>
        </div>
      )}
    </section>
  );
}
