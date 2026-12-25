import Link from "@/components/Link";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import { endTableAction } from "@/app/shows/[slug]/vendors/[showVendorId]/table/actions";
import { CardFace } from "@/components/CardFace";
import { cardGradeLine, cardSetLine, plural } from "@/components/format";
import { MarketValue } from "@/components/MarketValue";
import { Button, SubmitButton } from "@/components/ui";
import type { Overlap, TalkCard } from "@/lib/data";
import { endsAt } from "./time";

const FIRST = 2;

function Row({ card }: { card: TalkCard }) {
  return (
    <li className="flex items-start gap-3">
      <span className="w-9 shrink-0"><CardFace card={card} compact /></span>
      <span className="min-w-0 flex-1 leading-snug">
        <b className="block wrap-anywhere">{card.name}{cardGradeLine(card) && <span className="font-semibold"> · {cardGradeLine(card)}</span>}</b>
        <span className="line-clamp-1 text-sm text-muted">{cardSetLine(card)}</span>
        <span className="block text-sm font-semibold wrap-anywhere">{card.why}{card.location === "behind_case" && ". Behind the case, ask for it"}</span>
      </span>
      <MarketValue value={card.value} layout="stack" className="shrink-0" />
    </li>
  );
}
function Rows({ title, cards }: { title: string; cards: TalkCard[] }) {
  if (!cards.length) return null;
  const rest = cards.slice(FIRST);
  return (
    <div className="min-w-0">
      <h3 className="mb-2 text-sm font-bold">{title}</h3>
      <ul className="space-y-3">{cards.slice(0, FIRST).map((c) => <Row key={c.card_id} card={c} />)}</ul>
      {rest.length > 0 && (
        <details className="mt-1">
          <summary className="flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">{rest.length} more</summary>
          <ul className="mt-2 space-y-3">{rest.map((c) => <Row key={c.card_id} card={c} />)}</ul>
        </details>
      )}
    </div>
  );
}

const line = "mb-5 text-muted";
const link = "font-bold text-ink underline decoration-2 underline-offset-4";

/**
 * The first thing a visitor sees at a booth: what the two of them should talk about. Only the visitor sees this. `overlap` null
 * and signed out: one line that says what signing in is for.
 */
export function TalkPanel({ overlap: o, here, vendorName }: { overlap: Overlap | null; here: string; vendorName: string }) {
  if (!o) {
    return (
      <p className={line}>
        <Link href={`/signin?next=${encodeURIComponent(here)}`} className={link}>Sign in</Link> and this page picks out the cards you and {vendorName} should talk about.
      </p>
    );
  }
  const n = o.here.length + o.bag.length;
  const live = o.phase === "live";
  if (o.sharing) {
    return (
      <section aria-label="What you are showing" className="mb-6 rounded-xl border-2 border-primary bg-surface p-4 md:p-5">
        <p className="type-title text-xl leading-tight">You are showing {o.vendor.name} {plural(o.sharing.cards, "card")}</p>
        <p className="mt-1 text-muted">Until {endsAt(o.sharing.expires_at, o.show.timezone)}, or until one of you ends it.</p>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Button href={`${here}/table?on=1`} prefetch={false}>Open the list</Button>
          <ActionForm action={endTableAction.bind(null, o.sharing.id)}><SubmitButton variant="secondary" pendingLabel="Ending…">Stop showing</SubmitButton></ActionForm>
        </div>
      </section>
    );
  }
  if (!n && !o.exhibits.length) {
    return (
      <p className={line}>
        {o.known ? <>Nothing in this case matches your want list, sets or walk right now.</>
          : <><Link href="/wants" className={link}>Write down what you are looking for</Link>, and this page picks out the cards you and {o.vendor.name} should talk about.</>}
      </p>
    );
  }
  const exhibits = `${plural(o.exhibits.length, "exhibit")} here you have no stamp for: ${o.exhibits.map((e) => e.name).join(", ")}`;
  return (
    <section aria-labelledby="talk-title" className="mb-6 rounded-xl border-2 border-line-strong bg-surface p-4 md:p-5">
      <h2 id="talk-title" className="type-title text-xl leading-tight md:text-2xl">
        {n ? <>You and {o.vendor.name} {live ? "should talk" : "will want to talk"} about {n === 1 ? "this card" : `these ${n} cards`}</>
          : <>{o.exhibits.length === 1 ? "One card" : `${o.exhibits.length} cards`} here to see and get a stamp for</>}
      </h2>
      {n > 0 && (
        <div className="mt-4 grid gap-5 md:grid-cols-2 md:gap-8">
          <Rows title="In their case" cards={o.here} />
          <Rows title={live ? "In your bag? Have these ready" : "Bring these from your collection"} cards={o.bag} />
        </div>
      )}
      {o.exhibits.length > 0 && <p className="mt-4 text-sm wrap-anywhere">{n ? `And ${exhibits}.` : `${o.exhibits.map((e) => e.name).join(", ")}. Not for sale: ask to see ${o.exhibits.length === 1 ? "it" : "them"}.`}</p>}
      {o.more > 0 && <p className="mt-2 text-sm text-muted">{plural(o.more, "more card")} between you two {o.more === 1 ? "matches" : "match"}, left out to keep this short.</p>}
      <div className="mt-4 border-t border-line pt-4">
        {o.closed ? <p className="text-sm text-muted">Only you can see this. {o.closed}.</p> : (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <Button href={`${here}/table`} prefetch={false} className="w-full md:w-auto">Show them</Button>
            <p className="min-w-0 flex-1 basis-56 text-sm text-muted">Only you can see this so far. You pick what {o.vendor.name} sees on the next screen.</p>
          </div>
        )}
      </div>
    </section>
  );
}
