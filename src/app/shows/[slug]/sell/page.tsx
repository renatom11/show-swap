import type { Metadata } from "next";
import Link from "@/components/Link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import { AutoRefresh } from "@/app/inbox/_components/AutoRefresh";
import { CardRow } from "@/components/CardTile";
import { plural } from "@/components/format";
import { ROUTES } from "@/components/routes";
import { ScanMine } from "@/components/sell/ScanMine";
import { SellLine } from "@/components/sell/SellLine";
import { SellRound } from "@/components/sell/SellRound";
import { Button, EmptyState, Input, Panel, SubmitButton } from "@/components/ui";
import { withWord } from "@/components/word/with-word";
import { getCurrentUser } from "@/lib/auth";
import { countMyCards, getShowBySlug, listMyCards, ownValues, mySlabs, promisedBy, sellPlan, sellableIds } from "@/lib/data";
import { showPhase } from "@/lib/format";
import { sellDraft } from "@/lib/sell/draft";
import { KINDS } from "@/lib/sell/kinds";
import type { SellPlan } from "@/lib/sell/plan";
import type { Show } from "@/lib/types";
import { promisedMark } from "../../../cards/_lib/went";
import { one } from "../../../_lib/form";
import { refreshPricesLater } from "../../../_lib/prices";
import { addCardsAction, addLineAction, addSlabAction, askAheadAction, sayKindsAction, takeBackAskAction, takeOffAction } from "./actions";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };
const LISTED = 60;
const link = "inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const show = getShowBySlug((await params).slug);
  return { title: show ? `Sell or trade your cards at ${show.name}` : "Show not found" };
}

async function SellPage({ params, searchParams }: Props) {
  const show = getShowBySlug((await params).slug);
  if (!show) notFound();
  const user = await getCurrentUser(), sp = await searchParams;
  const base = `/shows/${show.slug}`, here = `${base}/sell`, phase = showPhase(show);
  const plan = user && sellPlan(user.id, show.id);
  const listed = plan ? Object.keys(plan.cards).length : 0;
  const how = one(sp.add), adding = phase !== "past" && (how !== "" || !listed);
  return (
    <div className="page max-w-5xl!">
      <p className="mb-1"><Link href={adding && listed ? here : base} className={link}><span aria-hidden="true" className="mr-1.5">←</span>{adding && listed ? "Your round" : show.name}</Link></p>
      <h1 className="type-display text-heading md:text-4xl">{adding && listed ? "Add to what you sell" : "Sell or trade my cards"}</h1>
      {phase === "past" ? <EmptyState className="mt-6" title="This show is over" action={<Button href={ROUTES.shows}>Find the next one</Button>}>What you had with you is no longer kept.</EmptyState>
        : !user ? (
          <div className="max-w-2xl">
            <Unknown here={here} />
            <Intro show={show} />
            <div className="mt-6 flex flex-wrap gap-3">
              <Button href={`${ROUTES.signIn}?next=${encodeURIComponent(here)}`} size="lg">Sign in to start</Button>
              <Button href={`${ROUTES.signUp}?next=${encodeURIComponent(here)}`} variant="secondary" size="lg">Create an account</Button>
            </div>
          </div>
        ) : (
          <>
            {(plan?.promised?.length ?? 0) > 0 && <p className="mt-3 max-w-2xl leading-snug wrap-anywhere" data-promised><b>Promised in a trade, so not on your round:</b> {plan!.promised!.join(", ")}. If the trade is stopped, {plan!.promised!.length > 1 ? "they are" : "it is"} back here. <Link href={ROUTES.trades} className={link}>My trades</Link></p>}
            {!adding && <NotYet show={show} userId={user.id} plan={plan!} />}
            {!listed && <><Unknown here={here} /><Intro show={show} /></>}
            {adding && <Add show={show} userId={user.id} how={how} q={one(sp.q).trim().slice(0, 100)} plan={plan!} here={here} />}
            {/* Also with nothing on the list: then the copy on this phone goes, and a sale can still be undone. */}
            {!(adding && listed) && <div className="mt-4">
              <SellRound who={user.id} slug={show.slug} plan={plan} kinds={KINDS} acts={{ ask: askAheadAction.bind(null, show.id), takeBack: takeBackAskAction.bind(null, show.id), say: sayKindsAction.bind(null, show.id) }}>
                {!adding && <YourList show={show} plan={plan!} here={here} />}
              </SellRound>
            </div>}
            {!adding && plan!.tables.some((t) => t.ask === "asked") && <AutoRefresh everyMs={30_000} />}
          </>
        )}
    </div>
  );
}

/** For whoever came here with a box from an attic: no list, no account and no word they do not know. */
const Unknown = ({ here }: { here: string }) => (
  <Panel as="section" className="mt-4 max-w-2xl">
    <h2 className="type-title text-xl">Found a box, and don’t know what is in it?</h2>
    <p className="mt-1 leading-snug">Answer a few questions by looking at the cards, and see which tables to go to.</p>
    <Button href={`${here}/box`} size="lg" block className="mt-3">I don’t know what I have</Button>
  </Panel>
);

function Private() {
  return (
    <details className="max-w-2xl rounded-lg bg-sunken px-4 leading-snug" data-private>
      <summary className="flex min-h-11 cursor-pointer items-center py-2 font-bold">Only you see this list. What that means</summary>
      <p className="pb-3">No vendor, organizer or visitor can see what you carry, or that you brought cards to sell. A vendor sees cards only when you show them your screen, or ask that table first. The most anybody is told is a number, such as “4 people came to sell hockey”, never fewer than three and never who.</p>
    </details>
  );
}
function Intro({ show }: { show: Show }) {
  return (
    <div className="mt-3 space-y-4">
      <p className="max-w-2xl text-lg leading-snug">Know your cards? Say what you brought to {show.name}, to sell or to trade. You get the few tables that are likely to want it, in walking order, and which cards to have on top at each.</p>
      <Private />
      <p className="max-w-2xl text-muted">You agree a price at the table. ShowSwap does not record offers.</p>
    </div>
  );
}

function Add({ show, userId, how, q, plan, here }: { show: Show; userId: number; how: string; q: string; plan: SellPlan; here: string }) {
  const on = new Set(Object.keys(plan.cards)), total = countMyCards(userId);
  const add = addCardsAction.bind(null, show.id);
  if (how === "scan") {
    return (
      <Panel className="mt-5 max-w-2xl" title="Scan your slabs">
        <ScanMine slabs={mySlabs(userId)} add={addSlabAction.bind(null, show.id)} />
        <p className="mt-4 flex flex-wrap gap-x-6"><Link href={`${here}?add=1`} className={link}>Pick from My cards</Link>{on.size > 0 && <Link href={here} className={link}>Done, see my round</Link>}</p>
      </Panel>
    );
  }
  const cards = total ? listMyCards(userId, { q, limit: 2000 }).filter((c) => c.quantity > 0).sort((a, b) => Number(a.intent === "pc") - Number(b.intent === "pc")) : [], shown = cards.slice(0, LISTED), values = ownValues(shown.map((c) => c.id), userId);
  refreshPricesLater(shown.map((c) => c.id));
  const promised = promisedBy(userId), kept = (c: (typeof cards)[number]) => (promised.get(c.id)?.n ?? 0) >= c.quantity;
  const forSale = total ? sellableIds(userId).filter((id) => !on.has(`c${id}`)).length : 0;
  return (
    <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] lg:items-start">
      <Panel as="section" title="From My cards" className={total ? "" : "max-lg:order-last"}>
        {total === 0 ? (
          <p>You have no cards on ShowSwap yet. <Link href={`/cards/import?sell=${show.slug}`} className="font-bold underline underline-offset-4">Import your collection</Link> once, or write a line about what you brought.</p>
        ) : (
          <>
            {forSale > 0 && !q && (
              <ActionForm action={add} className="mb-4 border-b border-line pb-4">
                <SubmitButton name="all" value="yes" block pendingLabel="Finding tables…">{forSale === 1 ? "The one card I marked for sale or trade" : `All ${forSale.toLocaleString("en-US")} I marked for sale or trade`}</SubmitButton>
                <p className="mt-2 text-sm text-muted">Or tick the ones you have with you.</p>
              </ActionForm>
            )}
            <form action={here} className="flex flex-wrap items-end gap-2">
              <input type="hidden" name="add" value="1" />
              <Input label="Search My cards" name="q" type="search" defaultValue={q} placeholder="Name, set or grade" className="min-w-0 flex-1 basis-44" />
              <Button type="submit" variant="secondary">Search</Button>
            </form>
            <ActionForm action={add}>
              <ul className="mt-3 divide-y divide-line">
                {shown.map((c) => (
                  <li key={c.id}>
                    <CardRow card={c} value={values[c.id]} promised={promisedMark(promised.get(c.id), c.quantity)} className="px-0! md:px-0!" leading={on.has(`c${c.id}`)
                      ? <span className="flex size-11 items-center justify-center text-xs font-bold text-muted">On it</span>
                      : kept(c) ? <span className="block size-7" /> : <label className="-m-2 flex size-11 cursor-pointer items-center justify-center"><input type="checkbox" name="card" value={c.id} className="size-6 accent-primary" aria-label={`Sell ${c.name}`} /></label>} />
                  </li>
                ))}
              </ul>
              {!shown.length && <p className="mt-3">No card of yours matches “{q}”.</p>}
              {cards.length > LISTED && <p className="mt-2 text-sm text-muted">The first {LISTED} of {q ? "the matches" : `your ${total.toLocaleString("en-US")}`}. Search for the others.</p>}
              {shown.length > 0 && <div className="sticky bottom-[calc(var(--tabs-h)+env(safe-area-inset-bottom))] z-10 -mx-4 mt-3 border-t border-line bg-surface p-3 md:bottom-0"><SubmitButton block pendingLabel="Finding tables…">Add the ticked cards</SubmitButton></div>}
            </ActionForm>
          </>
        )}
      </Panel>
      <div className="space-y-6">
        <Panel as="section" title="Not in My cards? Write it">
          <ActionForm action={addLineAction.bind(null, show.id)} className="space-y-3">
            <SellLine draft={sellDraft(userId, show.slug)} slug={show.slug} />
          </ActionForm>
        </Panel>
        {total > 0 && <p><Link href={`${here}?add=scan`} className={link}>Scan slabs you have in My cards</Link></p>}
      </div>
    </div>
  );
}

/** Only lines are on the list, and cards of theirs are not: whoever saved them since then reads here that they are missing. */
function NotYet({ show, userId, plan }: { show: Show; userId: number; plan: SellPlan }) {
  const n = Object.keys(plan.cards).some((k) => k.startsWith("c")) ? 0 : sellableIds(userId).length;
  return n > 0 && (
    <Panel className="mt-4 max-w-2xl">
      <ActionForm action={addCardsAction.bind(null, show.id)} className="space-y-3">
        <p className="font-bold">{n === 1 ? "The card you saved is" : `The ${n.toLocaleString("en-US")} cards you saved are`} not on this list yet.</p>
        <SubmitButton name="all" value="yes" block className="h-auto! min-h-12 py-2 whitespace-normal" pendingLabel="Finding tables…">{n === 1 ? "Add it" : `Add all ${n.toLocaleString("en-US")}`}</SubmitButton>
      </ActionForm>
    </Panel>
  );
}

function YourList({ show, plan, here }: { show: Show; plan: SellPlan; here: string }) {
  const cards = Object.values(plan.cards);
  return (
    <section aria-labelledby="sell-list" className="space-y-3 border-t border-line pt-5">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
        <Button href={`${here}?add=1`} variant="secondary">Add more</Button>
        <Link href={`/shows/${show.slug}/walk`} className={link}>My walk, for the cards I want</Link>
      </div>
      <details>
        <summary id="sell-list" className={`${link} w-fit cursor-pointer`}>What you brought: {plural(cards.length, "entry", "entries")}</summary>
        <ul className="mt-1 divide-y divide-line rounded-xl border border-line bg-surface">
          {cards.map((c) => (
            <li key={c.key} className="flex flex-wrap items-center gap-x-3 px-4 py-1">
              <span className="min-w-0 flex-1 basis-40 leading-snug wrap-anywhere"><b>{c.name}</b>{c.face && <span className="text-muted"> {[c.face.set_name, c.face.grader && `${c.face.grader} ${c.face.grade}`].filter(Boolean).join(", ")}</span>}</span>
              <ActionForm action={takeOffAction.bind(null, show.id, [c.key])}><SubmitButton variant="ghost" size="sm" className="-mr-3 min-h-11!">Take off<span className="sr-only"> {c.name}</span></SubmitButton></ActionForm>
            </li>
          ))}
        </ul>
        <ActionForm action={takeOffAction.bind(null, show.id, null)} className="mt-1"><SubmitButton variant="ghost" size="sm" className="-ml-3 min-h-11!">Clear the whole list</SubmitButton></ActionForm>
        <p className="text-sm text-muted">Taking a card off changes nothing in My cards. The list is deleted after the show.</p>
      </details>
      <Private />
    </section>
  );
}

export default withWord(SellPage);
