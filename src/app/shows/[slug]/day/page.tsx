import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "@/components/Link";
import { notFound } from "next/navigation";
import { one } from "@/app/_lib/form";
import type { RouteProps } from "@/app/cards/_lib/options";
import { formatDateRange } from "@/components/format";
import { Button, EmptyState, PageHeader, Tabs } from "@/components/ui";
import { withWord } from "@/components/word/with-word";
import { requireUser } from "@/lib/auth";
import { getDay, getDayShare, getShowBySlug, type DayPage } from "@/lib/data";
import { MAX_RINGS } from "@/lib/day-art/poster";
import { NO_CHOICES, type DayFacts } from "@/lib/day/facts";
import { nthLine, provenance } from "@/lib/day/words";
import { showPhase } from "@/lib/format";
import { siteOrigin } from "@/lib/origin";
import { DayStudio, type TickGroup } from "./DayStudio";
import { dayParam, draw, fromParam } from "./draw";

export async function generateMetadata({ params }: RouteProps<"slug">): Promise<Metadata> {
  const show = getShowBySlug((await params).slug);
  return { title: show ? `Your day at ${show.name}` : "Show not found", robots: { index: false } };
}

async function DayAtShowPage({ params, searchParams }: RouteProps<"slug">) {
  const { slug } = await params;
  const show = getShowBySlug(slug);
  if (!show) notFound();
  const base = `/shows/${show.slug}`;
  const sp = await searchParams;
  const side = one(sp.side) === "table" ? "table" : "walk", asked = one(sp.day);
  const user = await requireUser(`${base}/day${side === "table" ? "?side=table" : ""}`);
  const page = getDay(user.id, show.id, { side, day: asked ? fromParam(asked) : undefined });
  const back = <p className="mb-3 text-sm"><Link href={base} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">{show.name}</Link></p>;

  if (!page) {
    const upcoming = showPhase(show) === "upcoming";
    return (
      <div className="page-narrow">
        {back}
        <h1 className="sr-only">Your day at {show.name}</h1>
        <EmptyState title={upcoming ? "Your day has yet to come" : "There is nothing to draw from yet"} action={<Button href={base}>See the show</Button>}>
          {upcoming ? `When the doors have closed, this page has a picture of what you did at the show, ${formatDateRange(show.starts_on, show.ends_on)}.`
            : "The picture is made from what happens on ShowSwap at the show: stops you finish on your walk, stamps, trades, and cards you bring home. We know of none of yours here."}
        </EmptyState>
      </div>
    );
  }
  const { facts } = page;
  const share = getDayShare(user.id, show.id, page.side, page.day);
  const choices = share?.choices ?? NO_CHOICES;
  const origin = siteOrigin(await headers()) ?? "";
  const to = (s: typeof page.side, day?: string) => `${base}/day?${new URLSearchParams({ ...(s === "table" ? { side: "table" } : {}), ...(day === undefined ? {} : { day: dayParam(day) }) })}`;
  return (
    <div className="page">
      {back}
      <PageHeader
        title={page.day || page.days.length < 2 ? (page.side === "table" ? "Your day behind the table" : "Your day at the show") : page.side === "table" ? "Your show behind the table" : "Your whole show"}
        subtitle={page.open ? "The doors are still open, so there may be more to come." : undefined}
        className="mb-4! md:mb-6!"
      />
      {page.sides.length > 1 && (
        <p className="mb-2 text-sm"><Link href={to(page.side === "table" ? "walk" : "table")} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">{page.side === "table" ? "What you did away from your table" : "The day behind your table"}</Link></p>
      )}
      {page.days.length > 1 && <Tabs label="Day of the show" className="mb-6" current={page.day} items={page.days.map((d) => ({ key: d.day, label: d.label, href: to(page.side, d.day) }))} />}
      <DayStudio
        key={`${page.side}|${page.day}`}
        which={{ slug: show.slug, side: page.side, day: page.day }}
        first={draw(user.id, page, choices)}
        choices={choices}
        groups={ticks(page, user.name)}
        link={share && !share.removed ? `${origin}/day/${share.token}` : null}
        takenDown={share?.removed ?? false}
        fileName={`${show.slug}${page.day && `-${page.day}`}.png`}
      />
      <p className="mt-8 max-w-2xl text-sm text-muted">{truth(facts)}</p>
    </div>
  );
}

/** Where the picture gets it from, for whoever wonders. */
function truth(f: DayFacts): string {
  if (f.side === "table") {
    const rings = f.top?.people ?? f.people;
    return `${rings && rings <= MAX_RINGS ? `There is one ring around your table for each of the ${rings} people we know ${f.top ? "came to see that card" : "stopped by"}. ` : ""}ShowSwap counts stamps, stops people finished on their walk, and holds they came for. It leaves out any number below three.`;
  }
  return `${f.walks.some((w) => w.cells.length > 1) ? "The line joins the booths you were at, in order, by the shortest way through the hall. " : ""}ShowSwap only knows of a stop when something happened there: a stamp, a stop you finished on your walk, a card that got a new owner.`;
}

function ticks({ facts: f }: DayPage, name: string): TickGroup[] {
  const groups: TickGroup[] = [];
  const more: TickGroup = { title: "The rest", ticks: [] };
  if (f.side === "walk") {
    if (f.cards.length) groups.push({ title: "Came home", ticks: f.cards.map((c) => ({ id: c.id, label: c.name, hint: provenance(c) })) });
    if (f.stamps.length) groups.push({ title: "Not for sale, and you stood in front of it", ticks: f.stamps.map((s) => ({ id: s.id, label: s.name, hint: [s.from, s.booth && `booth ${s.booth}`].filter(Boolean).join(", ") || undefined })) });
    if (f.sets.length) more.ticks.push({ id: "sets", label: f.sets.map((s) => `${s.name}, ${s.from} to ${s.to}`).join("; "), hint: "Goes too when you leave off a card that is in it" });
    if (f.looks.length) more.ticks.push({ id: "looks", label: `That you looked at ${f.looks.length === 1 ? "a card" : `${f.looks.length} cards`} for somebody`, hint: "Never who asked" });
    const stops = [...new Set(f.walks.flatMap((w) => w.stops.map((s) => s.booth || s.name)))].filter(Boolean);
    if (stops.length || f.walks.some((w) => w.cells.length)) more.ticks.push({ id: "line", label: "Your way through the hall", hint: stops.length ? `${stops.length > 1 ? "Booths" : "Booth"} ${stops.join(", ")}` : undefined });
    if ([...f.cards, ...f.stamps].some((x) => x.from)) more.ticks.push({ id: "vendors", label: "Names of vendors", hint: "They are public at the show. Booth numbers stay." });
  } else {
    if (f.people || f.top) more.ticks.push({ id: "people", label: "How many people came", hint: f.top ? `${f.top.people} for the ${f.top.name}` : undefined });
    if (f.searched) more.ticks.push({ id: "searched", label: `${f.searched.people} searches the ${f.searched.name} answered` });
    if (f.went_count) more.ticks.push({ id: "went", label: `Cards that went home with somebody new, ${f.went_count}`, hint: "Never with whom" });
  }
  if (nthLine(f)) more.ticks.push({ id: "nth", label: nthLine(f) });
  more.ticks.push({ id: "me", label: `Your name, ${name}`, hint: "Off unless you tick it" });
  return [...groups, more];
}

export default withWord(DayAtShowPage);
