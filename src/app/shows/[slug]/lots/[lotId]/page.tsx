import type { Metadata } from "next";
import Link from "@/components/Link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { sweepLotsLater } from "@/app/_lib/lots";
import { refreshPricesLater } from "@/app/_lib/prices";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import { PullList } from "@/app/my-shows/[slug]/boxes/PullList";
import { AutoRefresh } from "@/app/inbox/_components/AutoRefresh";
import { BoothTag } from "@/components/BoothTag";
import { CardFace } from "@/components/CardFace";
import { cardGradeLine, cardSetLine, plural } from "@/components/format";
import { MarketValue } from "@/components/MarketValue";
import { Button, Notice, SubmitButton } from "@/components/ui";
import { getCurrentUser } from "@/lib/auth";
import { NoNew } from "@/components/FirstFrom";
import { withWord } from "@/components/word/with-word";
import { whyNoWords, getLotPage, getShowBySlug, marketValues, meetingChoices, myBoxes, pullAt, type LotCard, type LotPage, type MarketValues } from "@/lib/data";
import { seekAction } from "../actions";
import { ShareValue } from "./ShareValue";
import { SplitPanel } from "./SplitPanel";
import { VendorPanel } from "./VendorPanel";

type Props = { params: Promise<{ slug: string; lotId: string }> };

const load = cache((slug: string, lotId: string, userId: number | null): LotPage | null => {
  const show = getShowBySlug(slug);
  return show && /^\d{1,15}$/.test(lotId) ? getLotPage(userId, show.id, Number(lotId)) : null;
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug, lotId } = await params;
  const page = load(slug, lotId, null);
  if (!page) return { title: "Lot not found" };
  return { title: `${page.lot.name}, a lot of ${page.lot.size} at ${page.show.name}`, description: `${page.lot.vendor_name}${page.lot.booth && `, booth ${page.lot.booth}`}. ${page.lot.note}`.trim() };
}

async function LotDetailPage({ params }: Props) {
  const { slug, lotId } = await params;
  const user = await getCurrentUser();
  const page = load(slug, lotId, user?.id ?? null);
  if (!page) notFound();
  const { lot, show, split, i_am_vendor, past } = page;
  const base = `/shows/${show.slug}`;
  const caseHref = `${base}/vendors/${lot.show_vendor_id}`;
  const ids = lot.cards.flatMap((c) => c.entry?.id ?? []);
  const values = marketValues(ids);
  refreshPricesLater(ids);
  if (!past) sweepLotsLater(show.id, true);
  const standing = lot.status === "standing";
  // Until the vendor bundles it, a lot is cards in several places.
  const pull = user && i_am_vendor && standing ? pullAt(user.id, show.id, lot.cards.flatMap((c) => c.show_card_id ?? [])) : null;
  const inGroup = split !== null && !i_am_vendor && ["asking", "agreed", "held", "done"].includes(split.status);
  const shut = user && !i_am_vendor && !past ? whyNoWords(user.id, lot.vendor_id, { showId: show.id }) : null;
  const messageHref = `/inbox/new?vendor=${lot.vendor_id}&show=${show.id}`;

  return (
    <div className="page max-w-4xl!">
      <p className="mb-2"><Link href={caseHref} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4"><span aria-hidden="true" className="mr-1.5">←</span><span className="min-w-0 wrap-anywhere">{lot.vendor_name}’s case</span></Link></p>
      <header className="mb-6 flex items-start gap-4">
        <BoothTag booth={lot.booth} size="lg" />
        <div className="min-w-0">
          <h1 className="type-display text-heading wrap-anywhere md:text-4xl">{lot.name}</h1>
          <p className="mt-1.5 text-lg font-bold">{standing ? `${plural(lot.size, "card")}, sold together` : lot.status === "sold" ? "This lot has been sold" : "This lot has been broken up"}</p>
          {lot.note && <p className="mt-1 wrap-anywhere">{lot.note}</p>}
          {standing && !i_am_vendor && <p className="mt-1 text-muted">Ask {lot.vendor_name} for the price at the table.</p>}
        </div>
      </header>

      <div className="space-y-6">
        {past && standing && <Notice>This show is over.</Notice>}
        {i_am_vendor && <VendorPanel page={page} />}
        {pull && (
          <details className="border-y border-line">
            <summary className="flex min-h-12 items-center font-bold">Where they are in your boxes</summary>
            <PullList pull={pull} plan={{ ...myBoxes(user!.id), who: user!.id }} slug={show.slug} className="mt-2 mb-4" />
          </details>
        )}
        {split && !i_am_vendor && (split.status !== "off" || standing) && <SplitPanel page={page} split={split} values={values} times={split.status === "agreed" || split.status === "held" ? meetingChoices(show) : []} />}
        {standing && !past && !i_am_vendor && !inGroup ? (
          <Seek page={page} values={values} signedIn={user !== null} here={`${base}/lots/${lot.id}`} />
        ) : (
          <section aria-labelledby="cards-title">
            <h2 id="cards-title" className="type-title mb-1 text-xl">{plural(lot.size, "card")} in the lot</h2>
            <ShareValue cards={lot.cards} values={values} className="mb-3 text-sm text-muted" />
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">{lot.cards.map((c) => <li key={c.id} className="flex min-w-0"><Face card={c} values={values} base={base} why={standing ? page.wants[c.id] : undefined} /></li>)}</ul>
          </section>
        )}
        {!i_am_vendor && !past && (
          shut ? <NoNew why={shut} /> : <Button href={user ? messageHref : `/signin?next=${encodeURIComponent(messageHref)}`} prefetch={false} variant="secondary">Message {lot.vendor_name}</Button>
        )}
      </div>
      {user && <AutoRefresh everyMs={20_000} />}
    </div>
  );
}

function Face({ card, values, base, why }: { card: LotCard; values: MarketValues; base?: string; why?: string }) {
  const e = card.entry;
  return (
    <div className="flex w-full min-w-0 flex-col overflow-hidden rounded-xl border border-line bg-surface">
      {e && <div className="felt px-5 py-3"><CardFace card={e} /></div>}
      {e && <MarketValue value={values[e.id]} />}
      <div className="p-2.5">
        <p className="type-title text-sm wrap-anywhere">{e && base ? <Link href={`${base}/cards/${e.show_card_id}`} className="underline decoration-line-strong underline-offset-4">{e.name}</Link> : e?.name ?? card.title}</p>
        {e && <p className="text-xs leading-snug text-muted wrap-anywhere">{[cardGradeLine(e), cardSetLine(e)].filter(Boolean).join(" · ")}</p>}
        {why && <p className="mt-1 text-xs font-bold text-primary wrap-anywhere">{why}</p>}
      </div>
    </div>
  );
}

/** Tick what you would take. What ShowSwap knows they want is ticked already. */
function Seek({ page, values, signedIn, here }: { page: LotPage; values: MarketValues; signedIn: boolean; here: string }) {
  const { lot, wants, seeking } = page;
  const ticked = new Set(seeking ?? Object.keys(wants).map(Number));
  // Its fields start again from what was saved.
  return (
    <ActionForm action={seekAction.bind(null, lot.id)} key={[...ticked].join()}>
      <section aria-labelledby="seek-title">
        <h2 id="seek-title" className="type-title text-xl">{seeking ? `You would take ${seeking.length}. Looking for somebody for the rest` : "Want only some of them?"}</h2>
        <p className="mt-1 mb-1 max-w-2xl">
          {seeking
            ? "You get an alert as soon as people here want enough of the others. Change your cards at any time."
            : `Tick the cards you would take${Object.keys(wants).length ? " (the ones you are looking for are ticked)" : ""}. ShowSwap finds people at this show who want the rest.`}
        </p>
        <p className="mb-3 text-sm text-muted">
          Nobody is told who you are or what you ticked until everybody in the group has said yes.
          {lot.seekers > (seeking ? 1 : 0) && ` ${lot.seekers - (seeking ? 1 : 0) === 1 ? "One other person is" : `${lot.seekers - (seeking ? 1 : 0)} other people are`} looking for somebody to split this lot with.`}
        </p>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
          {lot.cards.map((c) => (
            <li key={c.id} className="flex min-w-0">
              <label className="relative flex w-full min-w-0 cursor-pointer rounded-xl has-checked:ring-4 has-checked:ring-primary has-focus-visible:outline-3 has-focus-visible:outline-offset-4 has-focus-visible:outline-focus">
                <input type="checkbox" name="card" value={c.id} defaultChecked={ticked.has(c.id)} aria-label={c.title} className="absolute top-2 left-2 z-10 size-6 accent-primary" />
                <Face card={c} values={values} why={wants[c.id]} />
              </label>
            </li>
          ))}
        </ul>
        <div className="sticky bottom-[calc(var(--tabs-h)+0.5rem+env(safe-area-inset-bottom))] z-20 mt-4 flex flex-wrap items-center gap-2 rounded-xl border-2 border-line-strong bg-surface p-3 shadow-case md:bottom-4">
          {signedIn ? (
            <>
              <SubmitButton className="flex-1" pendingLabel="Looking…">{seeking ? "Save my cards" : "I’d take these, find me someone for the rest"}</SubmitButton>
              {seeking && <SubmitButton name="op" value="stop" variant="ghost">Stop looking</SubmitButton>}
            </>
          ) : <Button href={`/signin?next=${encodeURIComponent(here)}`} block>Sign in to find somebody for the rest</Button>}
        </div>
      </section>
    </ActionForm>
  );
}

export default withWord(LotDetailPage);
