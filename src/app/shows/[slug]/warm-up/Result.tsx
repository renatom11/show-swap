import Link from "@/components/Link";
import type { ReactNode } from "react";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import { BoothTag } from "@/components/BoothTag";
import { CardFace } from "@/components/CardFace";
import { cardGradeLine, cardSetLine, plural } from "@/components/format";
import { MarketValue, NotThePrice } from "@/components/MarketValue";
import { ROUTES } from "@/components/routes";
import { Button, Panel, SubmitButton } from "@/components/ui";
import { marketValues, walkOverview, warmUpResult, type KeptAnswer, type MarketValues, type TasteBooth, type WarmUpResult } from "@/lib/data";
import { showPhase } from "@/lib/format";
import type { Show } from "@/lib/types";
import { WalkMap } from "../walk/WalkMap";
import { acceptWantAction, walkTheseAction } from "./actions";

const link = "font-bold underline decoration-2 underline-offset-4";

/** What the answers come to: who they are, the booths to walk to, and wants to take over. */
export function Result({ show, userId, taste, back }: { show: Show; userId: number | null; taste: KeptAnswer[]; back: ReactNode }) {
  const base = `/shows/${show.slug}`;
  const live = showPhase(show) === "live";
  const r = warmUpResult(taste, show.id, userId);
  const { portrait: p, booths } = r;
  const ids = booths.flatMap((b) => b.cards.map((c) => c.card.show_card_id));
  const values = marketValues(booths.flatMap((b) => b.cards.map((c) => c.card.id)));
  const onWalk = userId === null ? {} : walkOverview(userId, show.id).cards;
  const allOn = ids.length > 0 && ids.every((id) => onWalk[id]);
  const here = taste.some((a) => a.show_id === show.id);
  const next = `?next=${encodeURIComponent(`${base}/warm-up`)}`;
  const mapped = booths.filter((b) => b.number !== null);

  return (
    <>
      <section className="felt">
        <div className="page-x pb-8 md:pb-12">
          {back}
          <h1 className="type-display mt-3 max-w-4xl text-4xl wrap-break-word md:text-6xl">{p.title}</h1>
          <div className="mt-4 max-w-2xl space-y-1.5 text-lg text-on-felt">{p.because.map((b) => <p key={b}>{b}</p>)}</div>
          <p className="mt-4 flex flex-wrap gap-x-5">
            <Link href={`${base}/warm-up?again=1`} className={`inline-flex min-h-11 items-center ${link}`}>{here ? "Not quite? Play again" : "Play with this show’s cards"}</Link>
            <Link href={ROUTES.taste} className={`inline-flex min-h-11 items-center ${link}`}>What you said, and erasing it</Link>
          </p>
        </div>
      </section>

      <div className="page">
        {userId === null && (
          <section aria-labelledby="keep-title" className="mb-6 rounded-xl border-2 border-line-strong bg-surface p-4 md:p-5">
            <h2 id="keep-title" className="type-title text-xl">Keep this</h2>
            <p className="mt-1 max-w-2xl text-muted">For now it is only on this device. With an account your booths become a walk with directions, and you hear when a vendor puts out a card you may like.</p>
            <div className="mt-4 flex flex-wrap gap-3">
              <Button href={ROUTES.signUp + next}>Create an account</Button>
              <Button href={ROUTES.signIn + next} variant="secondary">Sign in</Button>
            </div>
          </section>
        )}

        {booths.length > 0 ? (
          <section aria-labelledby="walk-title">
            <div className="mb-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
              <div className="min-w-0">
                <h2 id="walk-title" className="type-display text-2xl md:text-3xl">{live ? "Go and see them" : "Where they will be"}</h2>
                <p className="mt-1 text-muted">{walkText(r)}</p>
              </div>
              {userId !== null && (allOn ? <Button href={`${base}/walk`}>On my walk: see it</Button> : (
                <ActionForm action={walkTheseAction.bind(null, show.id, ids)}>
                  <SubmitButton pendingLabel="Planning…">Put {ids.length === 1 ? "it" : `these ${ids.length} cards`} on my walk</SubmitButton>
                </ActionForm>
              ))}
            </div>
            <div className={r.map && mapped.length ? "grid gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:items-start lg:gap-6" : undefined}>
              <div className="min-w-0">{Object.keys(values).length > 0 && <NotThePrice />}<ol className="space-y-4">{booths.map((b) => <Booth key={b.show_vendor_id} booth={b} base={base} values={values} />)}</ol></div>
              {r.map && mapped.length > 0 && (
                <div className="min-w-0 lg:sticky lg:top-20">
                  <WalkMap showId={show.id} map={r.map} start={r.start} live={false} stops={mapped.map((b) => ({ number: b.number!, booth: b.booth, path: b.path }))} done={[]} />
                </div>
              )}
            </div>
            {r.likely > ids.length && (
              <p className="mt-4"><Link href={`${base}?sort=taste#cards-title`} className={`inline-flex min-h-11 items-center ${link}`}>{plural(r.likely - ids.length, "more card")} like these at the show</Link></p>
            )}
          </section>
        ) : (
          <Others result={r} base={base} />
        )}

        {r.ideas.length > 0 && (
          <section aria-labelledby="ideas-title" className="mt-10">
            <h2 id="ideas-title" className="type-display text-2xl md:text-3xl">Want to hear when more turn up?</h2>
            <p className="mt-1 mb-4 max-w-2xl text-muted">Take these over to your want list, and you get an alert with the booth number whenever a vendor brings one, at any show.</p>
            <ul className="grid gap-3 md:grid-cols-3">
              {r.ideas.map((w) => (
                <li key={w.query} className="flex min-w-0 flex-col rounded-xl border border-line bg-surface p-4">
                  <h3 className="type-title text-lg wrap-anywhere">{w.query}{w.form !== "any" && <span className="font-semibold text-muted"> · {w.form} only</span>}</h3>
                  <p className="mt-1 mb-4 text-sm text-muted">{w.because} {plural(w.matches, "card")} here now.</p>
                  <div className="mt-auto">
                    {w.have ? (
                      <p className="font-bold" role="status">On your want list</p>
                    ) : userId === null ? (
                      <Button href={ROUTES.signUp + next} variant="secondary" size="sm">Sign up to add it</Button>
                    ) : (
                      <ActionForm action={acceptWantAction.bind(null, w.query, w.form)}>
                        <SubmitButton variant="secondary" size="sm" pendingLabel="Adding…">Add to my want list<span className="sr-only">: {w.query}</span></SubmitButton>
                      </ActionForm>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}
        <p className="mt-10 max-w-2xl text-sm text-muted">Only you see this. Vendors are never told what you said yes or no to. A want you add counts like any other want: vendors see how many people want a card once at least three do, never who.</p>
      </div>
    </>
  );
}

function walkText({ booths, walking, portrait }: WarmUpResult): string {
  const kind = portrait.kind === "clear" ? "a card you may like" : "a card you said yes to";
  const n = `${booths.length === 1 ? "One booth has" : `${booths.length} booths have`} ${kind}`;
  return walking ? `${n}, about ${plural(walking, "minute")} of walking.` : `${n}.`;
}

function Booth({ booth: b, base, values }: { booth: TasteBooth; base: string; values: MarketValues }) {
  return (
    <li className="rounded-xl border border-line bg-surface p-4">
      <div className="flex items-start gap-3">
        {b.number !== null && <span className="type-number grid size-8 shrink-0 place-items-center rounded-full bg-[#171500] text-lg text-[#ffe23d] ring-1 ring-line-strong"><span className="sr-only">Stop </span>{b.number}</span>}
        <div className="min-w-0 flex-1">
          <h3 className="flex flex-wrap items-center gap-x-2 gap-y-1 text-lg">
            <BoothTag booth={b.booth} />
            <Link href={`${base}/vendors/${b.show_vendor_id}`} className="type-title min-w-0 wrap-anywhere underline-offset-4 hover:underline">{b.vendor_name}</Link>
          </h3>
          {b.directions.length > 0 && <p className="mt-1 text-sm leading-snug text-muted">{b.directions.join(" ")}</p>}
        </div>
      </div>
      <ul className="mt-3 space-y-3">
        {b.cards.map(({ card, said }) => {
          const details = [cardGradeLine(card), cardSetLine(card)].filter(Boolean).join(" · ");
          const ask = [card.status === "reserved" ? "On hold for someone else right now." : "", card.intent === "pc" ? "Not for sale: ask to see it." : card.location === "behind_case" ? "Behind the case: ask for it." : ""].filter(Boolean).join(" ");
          return (
            <li key={card.show_card_id} className="flex items-start gap-3">
              <div className="w-14 shrink-0"><CardFace card={card} compact /></div>
              <div className="min-w-0 flex-1 leading-snug">
                <Link href={`${base}/cards/${card.show_card_id}`} className="font-bold wrap-anywhere underline-offset-4 hover:underline">{card.name}</Link>
                {details && <p className="text-sm text-muted wrap-anywhere">{details}</p>}
                {said && <p className="mt-0.5 text-sm font-bold">You said yes to this one</p>}
                {ask && <p className="mt-0.5 text-sm">{ask}</p>}
              </div>
              <MarketValue value={values[card.id]} layout="stack" className="shrink-0" />
            </li>
          );
        })}
      </ul>
    </li>
  );
}

/** A round without a yes, or with nothing left to see: names they were not shown, one tap from their booths. */
function Others({ result: r, base }: { result: WarmUpResult; base: string }) {
  if (!r.others.length) {
    return (
      <Panel title="Nothing like that here right now">
        <p className="text-muted">Vendors keep filling their cases until the doors open and after. Search the show, or put what you are after on your want list and hear about it.</p>
        <div className="mt-4 flex flex-wrap gap-3"><Button href={base}>Search the show</Button><Button href={ROUTES.wants} variant="secondary">Write a want list</Button></div>
      </Panel>
    );
  }
  return (
    <section aria-labelledby="others-title">
      <h2 id="others-title" className="type-display text-2xl md:text-3xl">Is it one of these?</h2>
      <p className="mt-1 mb-4 text-muted">They are here too, and we did not get to show you.</p>
      <ul className="flex flex-wrap gap-2">
        {r.others.map((o) => (
          <li key={o.name}><Link href={`${base}?q=${encodeURIComponent(o.name)}`} className="flex min-h-12 items-center gap-2 rounded-full border-2 border-line-strong bg-surface px-4 font-bold hover:border-ink">{o.name}<span className="type-number text-muted">{o.cards}</span></Link></li>
        ))}
      </ul>
      <p className="mt-5"><Link href={ROUTES.wants} className={`inline-flex min-h-11 items-center ${link}`}>Something else: write it on your want list</Link></p>
    </section>
  );
}
