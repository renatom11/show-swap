// For somebody who came by the link in a vendor's post: the cards of the picture, what of it is not there any more, and what is nearest to that.
import Link from "@/components/Link";
import { CardRow } from "@/components/CardTile";
import { BoothTag } from "@/components/BoothTag";
import { cardGradeLine, cardSetLine } from "@/components/format";
import { NotThePrice } from "@/components/MarketValue";
import { Button } from "@/components/ui";
import { askAt } from "@/lib/booths";
import type { LeftPicture, MarketValues, PostNews } from "@/lib/data";
import { formatDateRange, type ShowPhase } from "@/lib/format";
import type { CaseEntry } from "@/lib/types";

const HOW: Record<LeftPicture["how"], string> = { gone: "is gone", held: "is on hold for somebody", home: "is staying home after all" };
const CAPITAL = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function title({ size, left }: PostNews, phase: ShowPhase): string {
  if (phase === "past") return "This show is over";
  const there = size - left.length;
  if (!left.length) return size === 1 ? "The card in the picture is still here" : "Everything in the picture is still here";
  if (!there) return size === 1 ? "The card in the picture is not available now" : "None of the cards in the picture is available now";
  return left.length === 1 ? "One card in the picture is not available now" : `${there} of the ${size} cards in the picture ${there === 1 ? "is" : "are"} still here`;
}

export function FromPost({ news, entries, values, base, phase, booth, vendorName, wayHref }: {
  news: PostNews; /** The case, to show the nearest ones from. */ entries: readonly CaseEntry[]; values: MarketValues; base: string; phase: ShowPhase; booth: string; vendorName: string;
  /** To the booth on the map, when it is on one. */ wayHref: string | null;
}) {
  const near = news.left.map((l) => ({ ...l, card: entries.find((e) => e.show_card_id === l.nearest?.show_card_id) }));
  const there = phase === "past" ? [] : news.there.flatMap((id) => entries.find((e) => e.show_card_id === id) ?? []);
  return (
    <section aria-labelledby="from-post" className="mb-6 rounded-xl border-2 border-ink bg-surface p-4 md:p-5">
      <p className="font-bold wrap-anywhere">{vendorName}{booth && `, booth ${booth}`}</p>
      <h2 id="from-post" className="type-title text-xl">{title(news, phase)}</h2>
      {there.length > 0 && (
        <div className="mt-2">
          {there.some((e) => values[e.id]) && <NotThePrice at={askAt(booth)} className="mb-1!" />}
          <ul className="-mx-4 divide-y divide-line border-y border-line md:-mx-5" data-in-the-picture>
            {there.map((e) => <li key={e.show_card_id}><CardRow card={e} value={values[e.id]} location={e.location} href={`${base}/cards/${e.show_card_id}`} /></li>)}
          </ul>
        </div>
      )}
      {phase === "live" && (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <BoothTag booth={booth} />
          <p className="min-w-0 font-semibold">The show is on now.</p>
          {wayHref && <Button href={wayHref} size="sm" className="min-h-11">Show me the booth</Button>}
        </div>
      )}
      {phase === "past" ? (
        <p className="mt-2">
          {news.next
            ? <>{vendorName} is next at <Link href={`/shows/${news.next.slug}/vendors/${news.next.show_vendor_id}`} className="font-bold underline underline-offset-4">{news.next.name}</Link>, {formatDateRange(news.next.starts_on, news.next.ends_on)}{news.next.booth && `, booth ${news.next.booth}`}.</>
            : <>What {vendorName} had there is below. Ask them if they still have the card you saw.</>}
        </p>
      ) : near.length > 0 && (
        <ul className="mt-3 divide-y divide-line border-t border-line">
          {near.map((l, i) => (
            <li key={i} className="py-3 leading-relaxed wrap-anywhere">
              <p><b>{l.title}</b> {HOW[l.how]}.</p>
              {l.card
                ? <p className="mt-0.5">{CAPITAL(l.nearest!.how)}: <Link href={`${base}/cards/${l.card.show_card_id}`} className="font-bold underline underline-offset-4">{l.card.name}</Link><span className="text-muted">, {[cardSetLine(l.card), cardGradeLine(l.card)].filter(Boolean).join(", ")}</span></p>
                : <p className="mt-0.5 text-muted">Nothing quite like it is left. The rest of the case is below.</p>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
