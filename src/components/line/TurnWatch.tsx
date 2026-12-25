"use client";
// On the walk: the number is asked for by the bar on top of every page. When it is next, called or gone, the walk is drawn anew at once.
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { useLine } from "./kept";

/** `drawn`: what the page shows, "12.called" or "". */
export function TurnWatch({ who, slug, drawn }: { who: number; slug: string; drawn: string }) {
  const { kept } = useLine(who), router = useRouter(), seen = useRef<string | null>(null);
  const mine = kept?.slug === slug ? kept.numbers.filter((n) => n.state === "called" || (n.state === "waiting" && !n.before && !n.away)) : [], first = mine.find((n) => n.state === "called") ?? mine[0];
  const now = first ? `${first.id}.${first.state}` : "";
  useEffect(() => {
    // A phone that does not know of any number yet has nothing to say.
    if (seen.current === now || (seen.current === null && !now)) return;
    seen.current = now;
    if (now !== drawn) router.refresh();
  }, [now, drawn, router]);
  return null;
}
