import type { Metadata } from "next";
import Link from "@/components/Link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import { BoothTag } from "@/components/BoothTag";
import { cx } from "@/components/cx";
import { formatDateRange, plural } from "@/components/format";
import { ROUTES } from "@/components/routes";
import { Stamp, StampGap, postmark } from "@/components/trail/Stamp";
import { Button, EmptyState, SubmitButton } from "@/components/ui";
import { withWord } from "@/components/word/with-word";
import { getCurrentUser } from "@/lib/auth";
import { getShowBySlug } from "@/lib/data";
import { showPhase } from "@/lib/format";
import { walkTrailAction } from "../actions";
import { trailProgress } from "../progress";
import { WaitingStamps } from "../WaitingStamps";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const show = getShowBySlug((await params).slug);
  return { title: show ? `Your stamp card for ${show.name}` : "Show not found" };
}

async function StampCardPage({ params }: Props) {
  const show = getShowBySlug((await params).slug);
  if (!show) notFound();
  const trail = `/shows/${show.slug}/trail`;
  const user = await getCurrentUser();
  const { stamps, left, total, finished } = trailProgress(show.id, user?.id);
  const phase = showPhase(show);
  const back = <p className="mb-3"><Link href={trail} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4"><span aria-hidden="true" className="mr-1.5">←</span>Cards just to see</Link></p>;

  if (!user || total === 0) {
    return (
      <div className="page max-w-2xl!">
        {back}
        <WaitingStamps signedIn={Boolean(user)} here={`${trail}/stamps`} />
        <h1 className="sr-only">Your stamp card</h1>
        {user ? (
          <EmptyState title="No exhibits to stamp" action={<Button href={`/shows/${show.slug}`}>Back to the show</Button>}>No vendor has brought a card just to show yet.</EmptyState>
        ) : (
          <EmptyState title="A stamp for every one you stood in front of" action={<Button href={`${ROUTES.signIn}?next=${encodeURIComponent(`${trail}/stamps`)}`}>Sign in for your card</Button>}>
            Each card on the trail has its own stamp, and you can only get it at the table.
          </EmptyState>
        )}
      </div>
    );
  }
  // Few stamps are printed large; a long trail still fits a phone screen or two.
  const cols = total <= 4 ? "grid-cols-2 sm:grid-cols-4" : total % 3 === 0 && total <= 9 ? "grid-cols-3" : total <= 12 ? "grid-cols-3 sm:grid-cols-4" : "grid-cols-4 sm:grid-cols-6";
  return (
    <div className="page max-w-3xl!">
      {back}
      <WaitingStamps signedIn here={`${trail}/stamps`} />
      <section className={cx("overflow-hidden rounded-xl border-4 shadow-case", finished ? "border-[#e0b32e]" : "border-line-strong")}>
        <header className={cx("px-4 py-4 md:px-6", finished ? "bg-[#ffe23d] text-[#171500]" : "bg-surface")}>
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <h1 className={cx("type-display wrap-anywhere", finished ? "text-3xl md:text-4xl" : "text-2xl md:text-3xl")}>{finished ? "Saw every one of them" : "Your stamp card"}</h1>
              <p className="mt-1.5 leading-snug font-bold wrap-anywhere">{show.name}</p>
              <p className={cx("text-sm", !finished && "text-muted")}>{formatDateRange(show.starts_on, show.ends_on)}{finished && ` · ${user.name}`}</p>
            </div>
            <p className="type-number shrink-0 text-right leading-none">
              <span className="text-5xl md:text-6xl">{stamps.length}</span><span className="text-2xl md:text-3xl">/{total}</span>
              <span className="mt-1 block text-sm">seen in person</span>
            </p>
          </div>
        </header>
        <div className="felt px-4 pt-5 pb-6 md:px-6">
          <ul className={cx("grid gap-x-4 gap-y-5 md:gap-x-6", cols)}>
            {stamps.map((s) => (
              <li key={s.id} className="min-w-0">
                <Named href={s.show_card_id && `${trail}/${s.show_card_id}`} label={`${s.name}, stamped`}><Stamp card={s} postmark={postmark(s)} /></Named>
              </li>
            ))}
            {left.map((e) => (
              <li key={e.show_card_id} className="min-w-0">
                <Named href={`${trail}/${e.show_card_id}`} label={`${e.name}, not seen yet`}><StampGap number={e.number} /></Named>
              </li>
            ))}
          </ul>
          <p className="mt-6 text-center text-sm font-bold text-on-felt-muted">Cards just to see · ShowSwap</p>
        </div>
      </section>

      {left.length > 0 && (
        <section aria-labelledby="left-title" className="mt-8">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h2 id="left-title" className="type-title text-xl">{phase === "past" ? "The ones you missed" : "Still to see"}</h2>
            {phase !== "past" && (
              <ActionForm action={walkTrailAction.bind(null, show.id)}>
                <SubmitButton size="sm" pendingLabel="Finding the way…">Walk to {left.length === 1 ? "it" : `these ${left.length}`}</SubmitButton>
              </ActionForm>
            )}
          </div>
          <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
            {left.map((e) => (
              <li key={e.show_card_id}>
                <Link href={`${trail}/${e.show_card_id}`} className="flex min-h-14 items-center gap-3 px-4 py-2 -outline-offset-3 hover:bg-sunken">
                  <span className="type-number w-7 shrink-0 text-xl">{e.number}</span>
                  <span className="min-w-0 flex-1"><b className="block truncate">{e.name}</b><span className="block truncate text-sm text-muted">{e.vendor_name}</span></span>
                  <BoothTag card booth={e.booth} />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="mt-8 text-muted">
        {plural(stamps.length, "stamp")} here, kept with every other card you have seen in person at <Link href={ROUTES.seen} className="font-bold text-ink underline decoration-2 underline-offset-4">Seen in person</Link>. Only you can see it. A card’s owner is told how many people came, not who.
      </p>
    </div>
  );
}

function Named({ href, label, children }: { href: string | null | 0; label: string; children: React.ReactNode }) {
  if (!href) return <><span className="sr-only">{label}</span>{children}</>;
  return <Link href={href} aria-label={label} className="block rounded-sm transition-transform hover:-translate-y-0.5">{children}</Link>;
}

export default withWord(StampCardPage);
