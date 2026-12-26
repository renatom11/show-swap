import type { Metadata } from "next";
import Link from "@/components/Link";
import { notFound, redirect } from "next/navigation";
import { one } from "@/app/_lib/form";
import { toId } from "@/app/cards/_lib/options";
import { BoothTag } from "@/components/BoothTag";
import { LocationDot } from "@/components/badges";
import { CardFace } from "@/components/CardFace";
import { cx } from "@/components/cx";
import { FindBooth } from "@/components/floormap/FindBooth";
import { Placard } from "@/components/trail/Placard";
import { Stamp, StampGap, postmark } from "@/components/trail/Stamp";
import { Button, Notice } from "@/components/ui";
import { withWord } from "@/components/word/with-word";
import { getCurrentUser } from "@/lib/auth";
import { getCaseEntry, getShowBySlug, getShowMap, getStories, onTrail, seenLine, stampsClosed } from "@/lib/data";
import { cardTitle, showPhase } from "@/lib/format";
import { CodeForm } from "../CodeForm";
import { trailProgress } from "../progress";
import { WaitingStamps } from "../WaitingStamps";

type Props = { params: Promise<{ slug: string; showCardId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

function load(slug: string, id: string) {
  const show = getShowBySlug(slug);
  const entry = getCaseEntry(toId(id) ?? 0);
  return show && entry?.show_id === show.id ? { show, entry } : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug, showCardId } = await params;
  const found = load(slug, showCardId);
  if (!found) return { title: "Card not found" };
  const story = found.entry.lent ? undefined : getStories([found.entry.id]).get(found.entry.id);
  return { title: `${cardTitle(found.entry)} just to see`, description: story ? `“${story}” ${found.entry.vendor_name}, at ${found.show.name}.` : `From the collection of ${found.entry.vendor_name}, at ${found.show.name}. Not for sale: go and see it.` };
}

/** What came of a scan (see src/app/stamp). Anything else in the address is ignored. */
const REFUSED: Record<string, string> = {
  old: "That code has changed since you scanned it. Ask to see the new one and scan again.",
  wrong: "That is not this card’s code. Scan it again, or type what is on their screen.",
  wait: "That was a lot of wrong codes. Try again in ten minutes.",
  own: "This one is yours. Stamps are for the people who come to see it.",
};

const link = "inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4";

async function ExhibitPage({ params, searchParams }: Props) {
  const { slug, showCardId } = await params;
  const found = load(slug, showCardId);
  if (!found) notFound();
  const { show, entry } = found;
  const base = `/shows/${show.slug}`;
  // Sold, taken home or put up for sale: the ordinary card page tells the rest.
  if (!onTrail(entry)) redirect(`${base}/cards/${entry.show_card_id}`);
  const user = await getCurrentUser();
  const { exhibits, stamps, left, total, finished } = trailProgress(show.id, user?.id);
  const at = exhibits.findIndex((e) => e.show_card_id === entry.show_card_id);
  const exhibit = exhibits[at];
  if (!exhibit) notFound();
  const [before, after] = [exhibits[at - 1], exhibits[at + 1]];
  const stamp = stamps.find((s) => s.card_id === exhibit.id);
  const mine = user?.id === exhibit.vendor_id;
  const outcome = one((await searchParams).stamp);
  const closed = stampsClosed(exhibit, show);
  const seen = seenLine(exhibit.seen);
  /** The next one to go to: onwards from here, then from the start. */
  const next = left.find((e) => e.number > exhibit.number) ?? left[0];
  const landed = Boolean(stamp) && outcome === "new";
  const past = showPhase(show) === "past";
  const booth = exhibit.booth ? `booth ${exhibit.booth}` : "their booth";

  return (
    <>
      <section className="felt relative overflow-hidden">
        <div className="spotlight absolute inset-0" />
        <div className="page-x relative pt-4 pb-8 md:pb-14">
          <div className="flex items-center justify-between gap-3">
            <Link href={`${base}/trail`} className={link}><span aria-hidden="true" className="mr-1.5">←</span>Cards just to see</Link>
            <p className="type-number text-lg text-on-felt-muted">{exhibit.number} of {exhibits.length}</p>
          </div>
          <WaitingStamps signedIn={Boolean(user)} here={`${base}/trail/${exhibit.show_card_id}`} />
          {REFUSED[outcome] && !stamp && <Notice tone="error" className="mb-4">{REFUSED[outcome]}</Notice>}
          {outcome === "closed" && closed && !stamp && <Notice className="mb-4">{closed}.</Notice>}
          {outcome === "had" && stamp && <Notice className="mb-4">You already have this stamp.</Notice>}

          {landed && stamp && (
            <div role="status" className="mx-auto max-w-md py-4 text-center">
              <Stamp card={stamp} postmark={postmark(stamp)} landing className="mx-auto max-w-60" />
              <p className="type-display mt-6 text-heading">You stood in front of it</p>
              <p className="mt-2 text-lg">
                {finished ? <>That was the last one. You have seen every one of them.</> : <>{stamps.length} of {total} at this show.</>}
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-3">
                {!finished && next && <Button href={`${base}/trail/${next.show_card_id}`} size="lg">Next: {next.name}{next.booth && `, ${next.booth}`}</Button>}
                <Button href={`${base}/trail/stamps`} size="lg" variant={finished ? "primary" : "secondary"} className={finished ? undefined : "on-surface"}>{finished ? "See your finished card" : "Your stamp card"}</Button>
              </div>
            </div>
          )}

          <div className={cx("grid items-center gap-7 md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] md:gap-12", landed ? "mt-10" : "mt-4 md:mt-8")}>
            <div className="mx-auto w-full max-w-60 md:max-w-80"><CardFace card={exhibit} /></div>
            <Placard card={exhibit} story={exhibit.story} owner={exhibit.vendor_name} number={exhibit.number} as="h1" size="lg" className="mx-auto w-full max-w-xl md:mx-0">
              {seen && <p className="mt-1 text-sm font-bold">{seen}</p>}
            </Placard>
          </div>
        </div>
      </section>

      <div className="page grid gap-6 md:grid-cols-2 md:items-start md:gap-8">
        <section aria-labelledby="where-title" className="min-w-0 space-y-4">
          <div className="flex items-start gap-4">
            <BoothTag booth={exhibit.booth} size="lg" />
            <div className="min-w-0">
              <h2 id="where-title" className="type-title text-xl wrap-anywhere">
                <Link href={`${base}/vendors/${exhibit.show_vendor_id}`} className="underline-offset-4 hover:underline">{exhibit.vendor_name}</Link>
              </h2>
              <p className="mt-1 flex gap-2 leading-snug">
                <LocationDot location={exhibit.location} className="mt-1 size-4" />
                {past ? (exhibit.location === "behind_case" ? "It was behind the case, for whoever asked." : "It was in the case.")
                  : exhibit.location === "behind_case" ? "Behind the case. Ask, and they will bring it out." : "In the case. Walk up and look."}
              </p>
              <p className="mt-1 text-muted">{past ? "It was not for sale." : "It is not for sale."}</p>
            </div>
          </div>
          {!past && <FindBooth map={getShowMap(show.id)} booth={exhibit.booth} slug={show.slug} />}
          <Link href={`${base}/cards/${exhibit.show_card_id}`} className={link}>{mine || past ? "The card’s own page" : `Hold it, or message ${exhibit.vendor_name}`}</Link>
        </section>

        {!landed && (
          <section aria-labelledby="stamp-title" className="min-w-0 rounded-xl border border-line bg-surface p-4 md:p-5">
            <div className="flex items-start gap-4">
              <div className="w-24 shrink-0 text-muted md:w-28">{stamp ? <Stamp card={stamp} postmark={postmark(stamp)} /> : <StampGap number={exhibit.number} />}</div>
              <div className="min-w-0">
                <h2 id="stamp-title" className="type-title text-xl">{stamp ? "You have seen this one" : mine ? "Your exhibit" : closed ? "Its stamp" : "Get its stamp"}</h2>
                <p className="mt-1 leading-snug text-muted">
                  {stamp ? <>Stamped {postmark(stamp).day}, {postmark(stamp).year}{stamp.booth && `, booth ${stamp.booth}`}.</>
                    : mine ? (past ? "The show is over, so its stamp can no longer be collected." : "When somebody comes to see it, show them its code and they get the stamp.")
                    : closed ? (showPhase(show) === "upcoming" ? "You can only get it at the table, once the show has opened." : `${closed}.`)
                    : `Go to ${booth} and ask to see the card. ${exhibit.vendor_name}’s phone has a code for it: scan it with your camera, or type it here.`}
                </p>
              </div>
            </div>
            {mine && <Button href={closed ? `/my-shows/${show.slug}/stamp` : `/my-shows/${show.slug}/stamp/${exhibit.show_card_id}`} block className="mt-4">{closed ? "Your cards just to see" : "Show its code"}</Button>}
            {!stamp && !mine && !closed && <CodeForm target={{ showCardId: exhibit.show_card_id }} label="The code on their screen" className="mt-5" />}
          </section>
        )}

        <nav aria-label="Exhibits" className="flex items-stretch justify-between gap-3 border-t border-line pt-4 md:col-span-2">
          {before ? <Step to={`${base}/trail/${before.show_card_id}`} label="Before" name={before.name} /> : <span />}
          {after ? <Step to={`${base}/trail/${after.show_card_id}`} label="After" name={after.name} end /> : <span />}
        </nav>
      </div>
    </>
  );
}

function Step({ to, label, name, end }: { to: string; label: string; name: string; end?: boolean }) {
  return (
    <Link href={to} className={cx("flex min-h-14 min-w-0 flex-col justify-center rounded-lg px-2", end && "items-end text-right")}>
      <span className="text-sm text-muted">{end ? `${label} →` : `← ${label}`}</span>
      <span className="line-clamp-1 font-bold wrap-anywhere underline decoration-2 underline-offset-4">{name}</span>
    </Link>
  );
}

export default withWord(ExhibitPage);
