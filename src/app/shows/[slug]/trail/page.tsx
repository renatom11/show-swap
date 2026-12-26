import type { Metadata } from "next";
import Link from "@/components/Link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import { BoothTag } from "@/components/BoothTag";
import { LOCATION_SHORT } from "@/components/badges";
import { CardFace } from "@/components/CardFace";
import { cardSetLine, plural } from "@/components/format";
import { ROUTES } from "@/components/routes";
import { Stamp, postmark } from "@/components/trail/Stamp";
import { Button, EmptyState, SubmitButton } from "@/components/ui";
import { withWord } from "@/components/word/with-word";
import { getCurrentUser } from "@/lib/auth";
import { getShowBySlug, seenLine, trailAtHome, type Exhibit } from "@/lib/data";
import { showPhase } from "@/lib/format";
import { walkTrailAction } from "./actions";
import { CodeForm } from "./CodeForm";
import { trailProgress } from "./progress";
import { WaitingStamps } from "./WaitingStamps";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const show = getShowBySlug((await params).slug);
  return show
    ? { title: `Cards just to see at ${show.name}`, description: `The personal collection cards at ${show.name}: not for sale, and their owners are glad to show them. Find the booth and go and see them.` }
    : { title: "Show not found" };
}

async function TrailPage({ params }: Props) {
  const show = getShowBySlug((await params).slug);
  if (!show) notFound();
  const base = `/shows/${show.slug}`;
  const phase = showPhase(show);
  const live = phase === "live";
  const user = await getCurrentUser();
  const { exhibits, stamps, left, total, finished, own } = trailProgress(show.id, user?.id);
  const stampOf = new Map(stamps.map((s) => [s.card_id, s]));
  const home = phase === "past" ? [] : trailAtHome(show.id);
  const booths = new Set(exhibits.map((e) => e.show_vendor_id)).size;

  return (
    <>
      <section className="felt">
        <div className="page-x py-6 md:py-10">
          <p className="mb-2"><Link href={base} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4"><span aria-hidden="true" className="mr-1.5">←</span>{show.name}</Link></p>
          <WaitingStamps signedIn={Boolean(user)} here={`${base}/trail`} />
          <h1 className="type-display text-4xl md:text-6xl">Cards just to see</h1>
          <p className="mt-3 max-w-xl text-lg leading-snug">
            {phase === "past"
              ? "These were in the room, and none of them was for sale."
              : live
                ? "Cards nobody here will sell you. Their owners brought them anyway, and they are glad to show you. Go and stand in front of one."
                : "Cards nobody there will sell you. Their owners are bringing them anyway, and they are glad to show you. Plan your walk now, and collect a stamp for each one you see once the show opens."}
          </p>
          {exhibits.length > 0 && <p className="type-number mt-3 text-lg text-on-felt-muted">{plural(exhibits.length, "exhibit")} at {plural(booths, "booth")}</p>}
          {exhibits.length > 0 && (
            <div className="mt-5 flex flex-wrap items-start gap-3">
              {phase !== "past" && left.length > 0 && (user ? (
                <ActionForm action={walkTrailAction.bind(null, show.id)}>
                  <SubmitButton size="lg" pendingLabel="Finding the way…">{stamps.length ? `Walk the other ${left.length}` : "Walk to all of them"}</SubmitButton>
                </ActionForm>
              ) : (
                <Button href={`${ROUTES.signIn}?next=${encodeURIComponent(`${base}/trail`)}`} size="lg">Sign in to plan your walk</Button>
              ))}
              {user && total > 0 && (
                <Button href={`${base}/trail/stamps`} variant="secondary" size="lg" className="on-surface">
                  {finished ? "You have seen them all" : `Your stamp card: ${stamps.length} of ${total}`}
                </Button>
              )}
            </div>
          )}
        </div>
      </section>

      <div className="page">
        {exhibits.length === 0 ? (
          <EmptyState title={phase === "past" ? "Nobody listed a personal collection card" : "No exhibits yet"} action={<Button href={base}>Back to the show</Button>}>
            {phase !== "past" && "When a vendor puts a personal collection card in their case for this show, it hangs here."}
          </EmptyState>
        ) : (
          <>
            {live && left.length > 0 && (
              <div className="mb-8 grid gap-4 rounded-xl border border-line bg-surface p-4 md:grid-cols-2 md:items-center md:p-5">
                <div>
                  <h2 className="type-title text-xl">Seen one? Get its stamp.</h2>
                  <p className="mt-1 text-muted">Ask to see the card. The vendor’s phone has a code for it: scan it with your camera, or type it here.</p>
                </div>
                <CodeForm target={{ showId: show.id }} label="The code on their screen" />
              </div>
            )}
            <ol className="grid gap-4 md:grid-cols-2 md:gap-5">
              {exhibits.map((e) => (
                <li key={e.show_card_id} className="flex min-w-0">
                  <Hung exhibit={e} href={`${base}/trail/${e.show_card_id}`} stamp={stampOf.get(e.id) && <Stamp card={e} postmark={postmark(stampOf.get(e.id)!)} />} mine={e.vendor_id === user?.id} />
                </li>
              ))}
            </ol>
            {own > 0 && <p className="mt-4 text-sm text-muted">Your own cards are here for everyone else. They are not on your stamp card.</p>}
          </>
        )}
        {home.length > 0 && (
          <section aria-labelledby="home-title" className="mt-10">
            <h2 id="home-title" className="type-title text-xl">Still at home</h2>
            <p className="mt-1 text-muted">Listed by their owners, but not in the room. Tell one you would come to see it and it might be.</p>
            <ul className="mt-3 divide-y divide-line rounded-xl border border-line bg-surface">
              {home.map((e) => (
                <li key={e.show_card_id}>
                  <Link href={`${base}/cards/${e.show_card_id}`} className="flex min-h-14 items-center gap-3 px-4 py-2 -outline-offset-3 hover:bg-sunken">
                    <span className="w-9 shrink-0"><CardFace card={e} compact /></span>
                    <span className="min-w-0 flex-1">
                      <b className="block truncate">{e.name}</b>
                      <span className="block truncate text-sm text-muted">{cardSetLine(e)} · {e.vendor_name}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </>
  );
}

function Hung({ exhibit: e, href, stamp, mine }: { exhibit: Exhibit; href: string; stamp?: React.ReactNode; mine: boolean }) {
  const seen = seenLine(e.seen);
  return (
    <article className="relative flex w-full min-w-0 overflow-hidden rounded-xl border border-line bg-surface has-[a:focus-visible]:outline-3 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-focus">
      <div className="felt relative flex w-32 shrink-0 items-center p-3 sm:w-36">
        <div className="spotlight absolute inset-0" />
        <div className="relative w-full"><CardFace card={e} /></div>
      </div>
      <div className="flex min-w-0 flex-1 flex-col p-3 md:p-4">
        <p className="type-number text-sm text-muted">Exhibit {e.number}</p>
        <h2 className="type-title text-lg wrap-anywhere"><Link href={href} className="outline-none after:absolute after:inset-0">{e.name}</Link></h2>
        <p className="mt-0.5 line-clamp-2 text-sm leading-snug text-muted">{cardSetLine(e)}</p>
        {e.story && <p className="mt-2 line-clamp-4 leading-snug font-semibold wrap-anywhere">“{e.story}”</p>}
        <div className="mt-auto flex items-end justify-between gap-2 pt-3">
          <div className="min-w-0 text-sm">
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1"><BoothTag card booth={e.booth} /><span className="min-w-0 truncate">{mine ? "Yours" : e.vendor_name}</span></p>
            <p className="mt-1 text-muted">{seen ?? LOCATION_SHORT[e.location]}</p>
          </div>
          {stamp && <div className="-my-1 w-14 shrink-0 rotate-3"><span className="sr-only">You have this stamp</span>{stamp}</div>}
        </div>
      </div>
    </article>
  );
}

export default withWord(TrailPage);
