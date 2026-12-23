import Link from "@/components/Link";
import { EyeIcon } from "@/components/icons";
import { Button } from "@/components/ui";
import { eyesOnCard } from "@/lib/data";
import type { CaseEntry } from "@/lib/types";

/** On the card page while the show is on: ask somebody who is there to look, or how that went. One line. */
export function SecondEyes({ entry, slug, userId }: { entry: CaseEntry; slug: string; userId?: number }) {
  const eyes = eyesOnCard(userId ?? null, entry.show_card_id);
  if (!eyes) return null;
  const { mine, why_not } = eyes;
  if (mine && (mine.status === "open" || (mine.status === "answered" && mine.answers > 0))) {
    const text = mine.answers ? "Somebody looked at it for you" : mine.taken ? "Somebody is taking a look for you" : "You asked for a second pair of eyes";
    return (
      <p className="flex flex-wrap items-center gap-x-3 rounded-lg bg-sunken px-4 py-2">
        <EyeIcon className="size-5 shrink-0" /><span className="font-bold">{text}</span>
        <Link href={`/eyes/${mine.id}`} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">{mine.answers ? "Read it" : "See how it stands"}</Link>
      </p>
    );
  }
  if (why_not) return null;
  return (
    <div>
      <Button href={`/shows/${slug}/cards/${entry.show_card_id}/eyes`} prefetch={false} variant="secondary" size="sm"><EyeIcon className="size-5" />Ask for a second pair of eyes</Button>
      <p className="mt-1.5 text-sm text-muted">Not at the show? Somebody passing the booth can look at it for you.</p>
    </div>
  );
}
