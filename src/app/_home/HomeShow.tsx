// The home page of somebody who is signed in: the show that matters to them and the next thing to do there.
import Link from "next/link";
import { tasteFor } from "@/app/_lib/taste";
import { whatNowView } from "@/app/_lib/whatNow";
import { WhatNow } from "@/app/shows/[slug]/_components/WhatNow";
import { SearchForm } from "@/components/SearchForm";
import { PhasePill } from "@/components/ShowCard";
import { whatNow, type ShowWithStats } from "@/lib/data";
import { formatDateRange, showPhase } from "@/lib/format";
import { ShowList } from "./ShowList";

export async function HomeShow({ user, show, others }: { user: { id: number }; show: ShowWithStats; others: readonly ShowWithStats[] }) {
  const phase = showPhase(show);
  const base = `/shows/${show.slug}`;
  const hasTaste = (await tasteFor(user.id)).some((a) => a.liked);
  const now = whatNow(show, user.id, { hasTaste });
  const place = [show.venue, [show.city, show.region].filter(Boolean).join(", ")].filter(Boolean).join(" · ");
  return (
    <>
      <section className="felt">
        <div className="page-x py-6 md:py-10">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <PhasePill phase={phase} className={phase === "live" ? "" : "ring-1 ring-white/30"} />
            <p className="font-bold">{formatDateRange(show.starts_on, show.ends_on)}</p>
          </div>
          <h1 className="type-display mt-3 text-3xl wrap-break-word md:text-5xl">
            <Link href={base} className="underline decoration-white/40 decoration-2 underline-offset-6 hover:decoration-white">{show.name}</Link>
          </h1>
          {place && <p className="mt-2 text-lg text-on-felt">{place}</p>}
          <WhatNow showId={show.id} slug={show.slug} who={user.id} view={whatNowView(now)} />
          <SearchForm
            action={base} label={phase === "live" ? "Is this card at the show?" : "Will this card be at the show?"} placeholder="Card, player, set, grade…"
            scanHref={phase === "live" ? `${base}/scan` : undefined} className="mt-6 max-w-2xl [&_label]:type-title"
          />
          <p className="mt-3">
            <Link href={base} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">Everything at this show</Link>
          </p>
        </div>
      </section>
      <div className="page">
        {others.length > 0 && <ShowList title={phase === "live" ? "Other shows" : "Also coming up"} shows={others} />}
        <p className={others.length ? "mt-8" : undefined}>
          <Link href="/?about=1" prefetch={false} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">What ShowSwap is, to show somebody</Link>
        </p>
      </div>
    </>
  );
}
