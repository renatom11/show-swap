import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "@/components/Link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { altText, dayParam } from "@/app/shows/[slug]/day/draw";
import { svgUrl } from "@/app/shows/[slug]/day/picture";
import { formatDateRange } from "@/components/format";
import { Report } from "@/components/Report";
import { getCurrentUser } from "@/lib/auth";
import { myOpenReports, publicDay } from "@/lib/data";
import { drawPoster } from "@/lib/day-art/poster";
import { POSTER, PREVIEW } from "@/lib/day-art/size";
import { dayWords } from "@/lib/day/words";
import { showPhase } from "@/lib/format";
import { siteOrigin } from "@/lib/origin";
import type { Show } from "@/lib/types";

type Props = { params: Promise<{ token: string }> };
const read = cache(async (token: string) => publicDay(token, (await getCurrentUser())?.id ?? null));

const aboutShow = (s: Show) => [s.venue || s.city, s.venue ? [s.city, s.region].filter(Boolean).join(", ") : s.region, formatDateRange(s.starts_on, s.ends_on)].filter(Boolean).join(", ");

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { token } = await params;
  const page = await read(token);
  // For the person it was sent to, and not for a search engine. No address of it goes along to other sites either.
  const hidden = { robots: { index: false, follow: false }, referrer: "no-referrer" } as const;
  if (!page) return { title: "Page not found", ...hidden };
  const origin = siteOrigin(await headers());
  const title = dayWords(page.facts).headline, description = `A day at ${page.show.name}. ${aboutShow(page.show)}.`;
  const images = page.picture && origin ? [{ url: `${origin}/day/${token}/preview?v=${page.version}`, ...PREVIEW, type: "image/jpeg", alt: title }] : undefined;
  return {
    title, description, ...hidden,
    openGraph: { title, description, siteName: "ShowSwap", type: "website", ...(origin && { url: `${origin}/day/${token}` }), images },
    twitter: { card: images ? "summary_large_image" : "summary", title, description, images: images?.map((i) => i.url) },
  };
}

/** The picture and one line about the show. Whoever wants more goes there. */
export default async function SharedDayPage({ params }: Props) {
  const { token } = await params;
  const page = await read(token);
  if (!page) notFound();
  const { facts, show, id, own } = page;
  const user = await getCurrentUser();
  return (
    <div className="page max-w-xl!">
      <h1 className="sr-only">A day at {show.name}</h1>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={svgUrl(drawPoster(facts))} width={POSTER.width} height={POSTER.height} alt={altText(facts)} className="mx-auto block h-auto w-full rounded-lg shadow-case" />
      <p className="mt-5 text-lg">
        <Link href={`/shows/${show.slug}`} className="font-bold underline decoration-2 underline-offset-4">{show.name}</Link>
        <span className="block text-base text-muted">{showPhase(show) === "past" ? "" : "Find cards there before the doors open. "}{aboutShow(show)}</span>
      </p>
      {own ? (
        <p className="mt-3 text-sm"><Link href={`/shows/${show.slug}/day?${own.side === "table" ? "side=table&" : ""}day=${dayParam(own.day)}`} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">This is your page. Change it or switch it off</Link></p>
      ) : (
        <Report kind="day" id={id} label="Report this page" className="mt-3" signInFrom={user ? undefined : `/day/${token}`} reported={user ? myOpenReports(user.id, "day").has(id) : false} />
      )}
    </div>
  );
}
