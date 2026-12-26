import Link from "@/components/Link";
import { CardFace } from "@/components/CardFace";
import { cardGradeLine, cardSetLine } from "@/components/format";
import { MarketValue } from "@/components/MarketValue";
import { marketValues } from "@/lib/data";
import type { CaseEntry } from "@/lib/types";

const link = "font-bold text-ink underline decoration-2 underline-offset-4";

/**
 * At a booth, for a visitor ShowSwap has no list to match with: the cards here of the kind they said yes to, or the way to find out.
 * Only the visitor sees this.
 */
export function TasteTalk({ base, here, cards, played, signedIn, vendorName }: { base: string; here: string; cards: CaseEntry[]; played: boolean; signedIn: boolean; vendorName: string }) {
  if (!cards.length) {
    return (
      <p className="mb-5 text-muted">
        {played ? <>Nothing in this case is like the cards you said yes to. <Link href={`${base}/warm-up`} className={link}>See the booths that have them</Link>.</>
          : <><Link href={`${base}/warm-up`} className={link}>Say yes or no to a dozen cards</Link>, and this page picks out the ones you and {vendorName} should talk about.{!signedIn && <> Have a want list already? <Link href={`/signin?next=${encodeURIComponent(here)}`} className={link}>Sign in</Link>.</>}</>}
      </p>
    );
  }
  const values = marketValues(cards.map((c) => c.id));
  return (
    <section aria-labelledby="taste-talk" className="mb-6 rounded-xl border-2 border-line-strong bg-surface p-4 md:p-5">
      <h2 id="taste-talk" className="type-title text-xl leading-tight md:text-2xl">{cards.length === 1 ? "You may like one card here" : "You may like these"}</h2>
      <ul className="mt-4 grid gap-4 md:grid-cols-3">
        {cards.map((c) => (
          <li key={c.show_card_id} className="flex items-start gap-3">
            <span className="w-11 shrink-0"><CardFace card={c} compact /></span>
            <span className="min-w-0 flex-1 leading-snug">
              <Link href={`${base}/cards/${c.show_card_id}`} className="block font-bold wrap-anywhere underline-offset-4 hover:underline">{c.name}</Link>
              <span className="block text-sm text-muted wrap-anywhere">{[cardGradeLine(c), cardSetLine(c)].filter(Boolean).join(" · ")}</span>
              {c.intent === "pc" ? <span className="block text-sm font-semibold">Not for sale: ask to see it</span> : c.location === "behind_case" && <span className="block text-sm font-semibold">Behind the case, ask for it</span>}
            </span>
            <MarketValue value={values[c.id]} layout="stack" className="shrink-0" />
          </li>
        ))}
      </ul>
      <p className="mt-4 text-sm text-muted">Picked from <Link href={`${base}/warm-up#taste`} className="underline underline-offset-4">the cards you said yes to</Link>. Only you can see this.</p>
    </section>
  );
}
