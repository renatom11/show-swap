import Link from "@/components/Link";
import { EyeIcon } from "@/components/icons";
import type { eyesOnCard } from "@/lib/data";

/** On the card page: how it stands with what they asked, in one line. Asking is under "Other ways to get to it". */
export function SecondEyes({ eyes }: { eyes: ReturnType<typeof eyesOnCard> }) {
  const mine = eyes?.mine;
  if (mine && (mine.status === "open" || (mine.status === "answered" && mine.answers > 0))) {
    const text = mine.answers ? "Somebody looked at it for you" : mine.taken ? "Somebody is taking a look for you" : "You asked for a second pair of eyes";
    return (
      <p className="flex flex-wrap items-center gap-x-3 rounded-lg bg-sunken px-4 py-2">
        <EyeIcon className="size-5 shrink-0" /><span className="font-bold">{text}</span>
        <Link href={`/eyes/${mine.id}`} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">{mine.answers ? "Read it" : "See how it stands"}</Link>
      </p>
    );
  }
  return null;
}
