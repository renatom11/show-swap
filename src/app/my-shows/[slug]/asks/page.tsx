import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import type { ReactNode } from "react";
import { CardRow } from "@/components/CardTile";
import { plural } from "@/components/format";
import { Badge, Button, EmptyState, Notice, PageHeader, Panel, SubmitButton } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { MIN_ASKERS, cardsBuildersMiss, getMyCard, getRegistration, getShowBySlug, marketValues, vendorAsks, type AskCount, type HomeCard, type VendorAsks } from "@/lib/data";
import { AutoRefresh } from "../../../inbox/_components/AutoRefresh";
import { one } from "../../../_lib/form";
import { ActionForm } from "../../../cards/_components/ActionForm";
import { toId, type RouteProps } from "../../../cards/_lib/options";
import { answerAskAction, putOnFloorAction } from "./actions";

/** Cards listed under one question before "and 4 more". */
const CARDS = 3;
const MORE_AFTER = 12;

export async function generateMetadata({ params }: RouteProps<"slug">): Promise<Metadata> {
  const show = getShowBySlug((await params).slug);
  return { title: show ? `What people ask for at ${show.name}` : "Show not found" };
}

export default async function AsksPage({ params, searchParams }: RouteProps<"slug">) {
  const { slug } = await params;
  const user = await requireUser(`/my-shows/${slug}/asks`);
  const show = getShowBySlug(slug);
  if (!show) notFound();
  if (!getRegistration(user.id, show.id)) redirect(`/my-shows/${show.slug}`);
  const asks = vendorAsks(user.id, show.id);
  const values = marketValues([...asks.canAnswer.flatMap((a) => a.cards.map((c) => c.card.id)), ...asks.have.flatMap((a) => a.cards.slice(0, CARDS).map((c) => c.card.id))]);
  const past = asks.phase === "past";
  const empty = !asks.canAnswer.length && !asks.missing.length && !asks.have.length;

  const setCards = past ? 0 : cardsBuildersMiss(user.id, show.id).length;

  const sp = await searchParams;
  const changed = toId(one(sp.answered)) ?? toId(one(sp.floor));
  const card = changed ? ownCard(user.id, changed) : null;
  const told = toId(one(sp.told)) ?? 0;

  return (
    <div className="page max-w-4xl!">
      <AutoRefresh everyMs={60_000} />
      <p className="mb-1 text-sm"><Link href={`/my-shows/${show.slug}`} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">My case at {show.name}</Link></p>
      <PageHeader
        title="What people ask for"
        subtitle={
          asks.people < MIN_ASKERS ? "Every card search at this show, next to what you own."
            : `${plural(asks.people, "person", "people")} ${past ? "searched" : "have searched"} for cards at this show. Here is what they ${past ? "were" : "are"} after, next to what you own.`
        }
      />
      {card && (
        <Notice tone="success" className="mb-6">
          {sp.floor ? `${card.name} is on the floor now.`
            : told ? `${card.name} is in your case. ${plural(told, "person", "people")} who wanted one ${told === 1 ? "has" : "have"} an alert about it.`
            : `${card.name} is in your case. The next person who searches for it finds you.`}
        </Notice>
      )}
      {setCards > 0 && (
        <p className="mb-6">
          <Link href={`/my-shows/${show.slug}/asks/sets`} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">
            Set builders coming to this show are missing {plural(setCards, "card")} you own
          </Link>
        </p>
      )}
      {empty ? (
        <EmptyState title={past ? "Not enough people searched" : "Nothing to show yet"} action={<Button href={`/my-shows/${show.slug}`}>Back to my case</Button>}>
          A search shows up here once {MIN_ASKERS} different people have made it{past ? "." : ". Put your booth sign out: it opens the search."}
        </EmptyState>
      ) : (
        <>
          {(asks.canAnswer.length > 0 || asks.missing.length > 0) && (
            <section aria-labelledby="nobody">
              <h2 id="nobody" className="type-title text-xl md:text-2xl">{past ? "Nobody had it" : "Nobody has it"}</h2>
              <p className="mt-1 mb-4 text-muted">
                {past ? "Asked for at the show, and in no case there." : "People ask for these and no case at the show holds one."}
              </p>
              {asks.canAnswer.length > 0 && (
                <ul className="mb-6 space-y-4">
                  {asks.canAnswer.map((a) => (
                    <li key={a.cards[0].card.id}>
                      <Panel padded={false} className="overflow-hidden border-2! border-primary!">
                        <Asked count={a}>
                          <p className="font-semibold">{owned(a.cards)}</p>
                        </Asked>
                        <ul className="divide-y divide-line border-t border-line">
                          {a.cards.slice(0, CARDS).map((c) => (
                            <li key={c.card.id}>
                              <CardRow card={c.card} value={values[c.card.id]} location={c.show_card_id ? "off_site" : undefined} />
                              {!past && <Answer showId={show.id} item={c} live={asks.phase === "live"} />}
                            </li>
                          ))}
                        </ul>
                        <More n={a.cards.length - CARDS} href="/cards" />
                      </Panel>
                    </li>
                  ))}
                </ul>
              )}
              {asks.missing.length > 0 && (
                <Panel padded={false} title={asks.canAnswer.length ? "And you don’t either" : undefined}>
                  <MissingList items={asks.missing.slice(0, MORE_AFTER)} />
                  {asks.missing.length > MORE_AFTER && (
                    <details className="border-t border-line">
                      <summary className="min-h-11 px-4 py-2.5 font-bold">Show {asks.missing.length - MORE_AFTER} more</summary>
                      <MissingList items={asks.missing.slice(MORE_AFTER)} />
                    </details>
                  )}
                </Panel>
              )}
            </section>
          )}

          {asks.have.length > 0 && (
            <section aria-labelledby="have" className="mt-10">
              <h2 id="have" className="type-title text-xl md:text-2xl">Asked for, and you {past ? "had" : "have"} it</h2>
              <p className="mt-1 mb-4 text-muted">{past ? "Searches your case answered." : "Searches your case answers. Cards nobody can see come first."}</p>
              <ul className="space-y-4">
                {asks.have.slice(0, MORE_AFTER).map((a) => (
                  <li key={a.label}>
                    <Panel padded={false} className="overflow-hidden">
                      <Asked count={a}>
                        {a.behind && !past && (
                          <p className="font-semibold">{a.cards.length === 1 ? "It’s behind your case" : "Yours are all behind the case"}, so nobody walking past knows.</p>
                        )}
                        {a.only && <p className="text-sm text-muted">Nobody else {past ? "had" : "here has"} one.</p>}
                      </Asked>
                      <ul className="divide-y divide-line border-t border-line">
                        {a.cards.slice(0, CARDS).map((c) => (
                          <li key={c.show_card_id}>
                            <CardRow
                              card={c.card} value={values[c.card.id]} location={c.location} href={`/shows/${show.slug}/cards/${c.show_card_id}`}
                              actions={a.behind && !past && (
                                <ActionForm action={putOnFloorAction.bind(null, c.show_card_id)}>
                                  <SubmitButton variant="secondary" size="sm" pendingLabel="Saving…">Put it on the floor<span className="sr-only">: {c.card.name}</span></SubmitButton>
                                </ActionForm>
                              )}
                            />
                          </li>
                        ))}
                      </ul>
                      <More n={a.cards.length - CARDS} href={`/my-shows/${show.slug}`} />
                    </Panel>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <p className="mt-8 text-sm text-muted">
            People are counted once however often they search. A search is shown only after {MIN_ASKERS} different people have made it, and nobody can see who they were.
          </p>
        </>
      )}
    </div>
  );
}

function ownCard(userId: number, cardId: number) {
  try {
    return getMyCard(userId, cardId);
  } catch {
    return null;
  }
}

/** The count, the card and what to know about it. */
function Asked({ count, children }: { count: AskCount; children?: ReactNode }) {
  return (
    <div className="flex items-start gap-4 p-4">
      <p className="w-16 shrink-0 text-center">
        <span className="type-number block text-4xl leading-9">{count.people}</span>
        <span className="text-sm text-muted">people</span>
      </p>
      <div className="min-w-0 flex-1">
        <h3 className="type-title text-lg wrap-anywhere">{count.label}</h3>
        {children}
        <Also count={count} />
        <Today count={count} />
      </div>
    </div>
  );
}

function Also({ count }: { count: AskCount }) {
  const other = count.also.filter((l) => l !== count.label).slice(0, 2);
  if (!other.length) return null;
  return <span className="mt-0.5 block text-sm text-muted">Also searched as {other.map((l) => `“${l}”`).join(", ")}</span>;
}

function Today({ count }: { count: AskCount }) {
  if (!count.today) return null;
  return <span className="mt-0.5 block text-sm text-muted">{count.today === count.people ? "All of them today" : `${count.today} of them today`}</span>;
}

function owned(cards: HomeCard[]): string {
  if (cards.length > 1) return `You own ${cards.length}. None of them is at your booth, as far as your case says.`;
  return cards[0].show_card_id ? "You have one. Your case says it isn’t at the show." : "You have one, and it isn’t in your case.";
}

function Answer({ showId, item, live }: { showId: number; item: HomeCard; live: boolean }) {
  const { card, show_card_id, waiting } = item;
  return (
    <ActionForm action={answerAskAction.bind(null, showId, card.id)} className="px-3 pb-4 md:px-4">
      {card.intent === "pc" && !show_card_id && <p className="mb-2 text-sm text-muted">It’s your personal collection: people will see it marked that way, not for sale.</p>}
      {waiting > 0 && <p className="mb-2 text-sm font-bold">{waiting === 1 ? "1 person asked to be told. They get an alert when you add it." : `${waiting} people asked to be told. They get an alert when you add it.`}</p>}
      <div className="flex flex-wrap gap-2">
        <SubmitButton name="location" value="on_floor" pendingLabel="Adding…">
          {show_card_id ? (live ? "It’s here now" : "I’ll bring it") : live ? "Add it to my case" : "Bring it: add it to my case"}<span className="sr-only">: {card.name}</span>
        </SubmitButton>
        {!show_card_id && live && (
          <SubmitButton name="location" value="off_site" variant="secondary" pendingLabel="Adding…">It’s at home, list it<span className="sr-only">: {card.name}</span></SubmitButton>
        )}
      </div>
    </ActionForm>
  );
}

function More({ n, href }: { n: number; href: string }) {
  if (n <= 0) return null;
  return <p className="border-t border-line px-4 py-1"><Link href={href} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">And {n} more</Link></p>;
}

function MissingList({ items }: { items: VendorAsks["missing"] }) {
  return (
    <ul className="divide-y divide-line">
      {items.map((m) => (
        <li key={m.label} className="flex items-center gap-4 px-4 py-3">
          <span className="w-16 shrink-0 text-center">
            <span className="type-number block text-2xl leading-7">{m.people}</span>
            <span className="text-sm text-muted">people</span>
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-bold wrap-anywhere">{m.label}</span>
            <Also count={m} />
            <Today count={m} />
          </span>
          {m.gone && <Badge tone="sold">Was here, now gone</Badge>}
        </li>
      ))}
    </ul>
  );
}
