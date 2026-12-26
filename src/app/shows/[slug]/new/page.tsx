import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { RouteProps } from "@/app/cards/_lib/options";
import { AutoRefresh } from "@/app/inbox/_components/AutoRefresh";
import { BoothTag } from "@/components/BoothTag";
import { CardFace } from "@/components/CardFace";
import { cardGradeLine, cardSetLine } from "@/components/format";
import Link from "@/components/Link";
import { More } from "@/components/More";
import { Button, EmptyState, PageHeader } from "@/components/ui";
import { withWord } from "@/components/word/with-word";
import { getCurrentUser } from "@/lib/auth";
import { cameIn, doorsNow, getCaseEntries, getShowBySlug, minuteAt, walkOverview } from "@/lib/data";
import { showPhase, showToday } from "@/lib/format";
import { clockText } from "@/lib/route";
import type { CaseEntry } from "@/lib/types";

/** Each card is read from the tables, so a busy afternoon does not make this a long page. */
const MOST = 40, AT_FIRST = 8;

export async function generateMetadata({ params }: RouteProps<"slug">): Promise<Metadata> {
  const show = getShowBySlug((await params).slug);
  return { title: show ? `New on the tables at ${show.name}` : "Show not found", robots: { index: false } };
}

async function NewPage({ params }: RouteProps<"slug">) {
  const show = getShowBySlug((await params).slug);
  if (!show) notFound();
  const base = `/shows/${show.slug}`, live = showPhase(show) === "live", user = await getCurrentUser();
  const now = new Date(), doors = doorsNow(show, now), news = cameIn(show, user?.id ?? null, now, doors);
  const back = [...news.since.values()], at = new Map(news.fresh.map((f) => [f.card.id, f.at]));
  // What is new to them comes first, then what came in today at the other tables.
  const told = new Set(back.flatMap((s) => s.cards)), others = news.fresh.filter((f) => f.today && !told.has(f.card.id));
  const ids = [...told, ...others.map((f) => f.card.id)], read = new Map(getCaseEntries(ids.slice(0, MOST)).map((e) => [e.show_card_id, e]));
  const walk = user && ids.length ? walkOverview(user.id, show.id, now).cards : {};
  const today = showToday(show.timezone, now);
  const clock = (ms: number) => {
    const day = showToday(show.timezone, new Date(ms)), time = `at ${clockText(minuteAt(show, new Date(ms)))}`;
    return day === today ? time : `on ${new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" })} ${time}`;
  };
  const rows = (cards: readonly number[], booth: boolean) => <Rows cards={cards.flatMap((id) => read.get(id) ?? [])} at={at} base={base} walk={walk} clock={clock} booth={booth} />;
  return (
    <div className="page-narrow">
      <p className="mb-1 text-sm"><Link href={base} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">{show.name}</Link></p>
      <PageHeader title="New on the tables" subtitle={ids.length ? "Vendors buy and trade all day. These cards were not out yet when the doors opened." : undefined} />
      {ids.length === 0 && (
        <EmptyState title={live ? "Nothing new so far" : "Nothing here right now"} action={<Button href={base}>Back to the show</Button>}>
          {live ? "Vendors buy and trade all day. What they put out from now on is listed here, newest first." : "While the show is on, this page lists what vendors put out after the doors opened."}
        </EmptyState>
      )}
      {back.map((s) => (
        <section key={s.show_vendor_id} id={`t${s.show_vendor_id}`} className="mt-6 scroll-mt-20">
          <h2 className="type-title text-xl wrap-anywhere">Since you were at {s.booth ? `booth ${s.booth}` : s.vendor_name}</h2>
          <p className="mt-0.5 mb-2 text-muted wrap-anywhere"><Link href={`${base}/vendors/${s.show_vendor_id}`} className="underline underline-offset-4">{s.vendor_name}</Link>. You were there {s.when}.</p>
          {rows(s.cards, false)}
        </section>
      ))}
      {others.length > 0 && (
        <section className="mt-6">
          <h2 className="type-title mb-2 text-xl">{back.length ? "New today at other tables" : "New today"}</h2>
          {rows(others.map((f) => f.card.id), true)}
        </section>
      )}
      {ids.length > MOST && <p className="mt-4 text-muted">These are {MOST} of {ids.length}.</p>}
      {ids.length > 0 && (
        <details className="mt-6">
          <summary className="flex min-h-11 w-fit cursor-pointer items-center underline underline-offset-4">What counts as new</summary>
          <div className="space-y-2 pb-2">
            <p>A card that a vendor put in their case after the doors opened that day.</p>
            <p>Not a card that moved from the box to the case, and not a table that was set up late: more than a dozen cards at once can be a case that is being filled.</p>
            {user && back.length > 0 && <p>We know where you have been from what you did there: a stop you marked as done, a stamp, a card you picked up. Only you see this. Vendors do not.</p>}
          </div>
        </details>
      )}
      {live && <AutoRefresh everyMs={120_000} />}
    </div>
  );
}

function Rows({ cards, at, base, walk, clock, booth }: { cards: CaseEntry[]; at: ReadonlyMap<number, number>; base: string; walk: Record<number, "saved" | "listed">; clock: (ms: number) => string; booth: boolean }) {
  const row = (c: CaseEntry) => (
    <li key={c.show_card_id} className="flex gap-3 py-3">
      <div className="w-12 shrink-0"><CardFace card={c} compact /></div>
      <div className="min-w-0 flex-1">
        <h3 className="font-bold wrap-anywhere"><Link href={`${base}/cards/${c.show_card_id}`} className="inline-flex min-h-11 items-center underline underline-offset-4">{c.name}</Link></h3>
        <p className="text-sm text-muted wrap-anywhere">{[cardGradeLine(c), cardSetLine(c)].filter(Boolean).join(" · ")}</p>
        {booth && <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1"><BoothTag card booth={c.booth} /><span className="min-w-0 wrap-anywhere">{c.vendor_name}</span></p>}
        <p className="mt-1">Put out {clock(at.get(c.show_card_id)!)}{c.location === "behind_case" && ", behind the case: ask for it"}{walk[c.show_card_id] && <>. <b>It is on your walk</b></>}</p>
      </div>
    </li>
  );
  const list = "divide-y divide-line border-y border-line";
  return (
    <>
      <ul className={list}>{cards.slice(0, AT_FIRST).map(row)}</ul>
      {cards.length > AT_FIRST && <div className="mt-3"><More label={`${cards.length - AT_FIRST} more`}><ul className={list}>{cards.slice(AT_FIRST).map(row)}</ul></More></div>}
    </>
  );
}

export default withWord(NewPage);
