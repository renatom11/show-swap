import type { Metadata } from "next";
import { tablesOf } from "@/lib/booths";
import { withWordAlong } from "@/components/word/with-word";
import Link from "@/components/Link";
import { notFound, redirect } from "next/navigation";
import { TickNote } from "../../_components/TickNote";
import { TICK_OFF, noCards } from "@/lib/tables/none";
import { Instead } from "@/components/search/Instead";
import { SearchForm } from "@/components/SearchForm";
import { plural } from "@/components/format";
import { Button, EmptyState, PageHeader, Notice, Panel, Select, SubmitButton } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { showPhase } from "@/lib/format";
import type { Card } from "@/lib/types";
import { casePlaces, countCase, countMyCards, getRegistration, getShowBySlug, lastCase, listLists, listMyShows, listMyCards, marketValues, meantAmongMine, myCardsByValue, offersOpen, shopMarksOf, wantedCounts, waysToPlaces } from "@/lib/data";
import { ActionForm } from "../../../cards/_components/ActionForm";
import { LOCATION_OPTIONS, toId, type RouteProps } from "../../../cards/_lib/options";
import { applyListAction } from "../../actions";
import { caseCount } from "../../_lib/caseCount";
import { AddPicker } from "./AddPicker";
import { LastCase } from "./LastCase";

const LIMIT = 100;
/** Cards in a collection from which on there is a way to have only the slabs, or the highest value first. */
const LONG = 30;
const cardsAndValues = (cards: Card[]) => ({ cards, values: marketValues(cards.map((c) => c.id)) });

export async function generateMetadata({ params }: RouteProps<"slug">): Promise<Metadata> {
  const { slug } = await params;
  const show = getShowBySlug(slug);
  return { title: show ? `Add cards to my case at ${show.name}` : "Show not found" };
}

async function AddToCasePage({ params, searchParams }: RouteProps<"slug">) {
  const { slug } = await params;
  const user = await requireUser(`/my-shows/${slug}/add`);
  const show = getShowBySlug(slug);
  if (!show) notFound();
  // Not signed up yet: the case page has the join form.
  const reg = getRegistration(user.id, show.id);
  if (!reg) redirect(`/my-shows/${show.slug}`);
  const tables = tablesOf(reg.booth), places = tables.length > 0 && casePlaces(user.id, reg.id).length > 0;

  const sp = await searchParams;
  const typed = (Array.isArray(sp.q) ? sp.q[0] : sp.q ?? "").trim().slice(0, 200);
  const lists = listLists(user.id).filter((l) => l.card_count > 0);
  const listId = lists.find((l) => l.id === toId(Array.isArray(sp.list) ? sp.list[0] : sp.list))?.id;
  const owned = countMyCards(user.id);
  /** Only what lies in another case of theirs (./LastCase.tsx). */
  const from = [toId(Array.isArray(sp.from) ? sp.from[0] : sp.from)].map((id) => (id ? listMyShows(user.id).find((s) => s.id === id && s.id !== show.id) : undefined))[0];
  const inCase = countCase(reg.id, user.id);
  // What is in the case already is not here to be picked again: it would push the rest of a big collection off the page.
  const meant = typed && sp.exact !== "1" && !countMyCards(user.id, { q: typed, listId }) ? meantAmongMine(user.id, typed) : null;
  const q = meant?.found ? meant.q : typed;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  // Only for a collection that is long to look through: with ten cards these would be more to read than the cards.
  const long = owned > LONG, graded = long && one(sp.graded) === "1", byValue = long && one(sp.sort) === "value";
  const filters = { q, listId, graded, notAtShow: show.id, ...(from && { inShow: from.id }) };
  const total = countMyCards(user.id, filters);
  // Sold or traded, at this show or another: there is no card to put anywhere.
  const went = countMyCards(user.id, { ...filters, went: true });
  const there = countMyCards(user.id, { q, listId, graded, inShow: from?.id }) - total - went;
  const { cards: mine, values } = byValue ? myCardsByValue(user.id, filters, LIMIT) : cardsAndValues(listMyCards(user.id, { ...filters, limit: LIMIT }));
  const stay = toId(one(sp.stay)) ?? 0, added = toId(one(sp.added)) ?? 0, skippedSold = toId(one(sp.sold)) ?? 0;
  const last = from || inCase.there || showPhase(show) === "past" ? null : lastCase(user.id, show.id);
  const link = (change: Record<string, string>) => {
    const p = new URLSearchParams(Object.entries({ q: typed, list: listId ? String(listId) : "", from: from ? String(from.id) : "", graded: graded ? "1" : "", sort: byValue ? "value" : "", ...change }).filter(([, v]) => v)).toString();
    return `/my-shows/${show.slug}/add${p ? `?${p}` : ""}`;
  };
  const narrowed = Boolean(q || listId || graded || from);
  // A card that was bought a minute ago is in no collection yet: "Want to buy it?" of My case while that is open, or the page to type cards in.
  const enter = offersOpen(show) && !reg.removed_at ? `/my-shows/${show.slug}?offer=#case-find` : showPhase(show) === "past" || reg.removed_at ? "/cards/new" : `/my-shows/${show.slug}/quick`;
  const wanted = wantedCounts(user.id, show.id, mine.map((c) => c.id));
  const marks = shopMarksOf(user.id, mine.map((c) => c.id)), ways = waysToPlaces(user.id);
  const cards = mine.map((c) => ({
    id: c.id, name: c.name, category: c.category, set_name: c.set_name, card_number: c.card_number, year: c.year,
    variant: c.variant, condition: c.condition, grader: c.grader, grade: c.grade,
    image_url: c.image_url, intent: c.intent, value: values[c.id], wantedBy: wanted[c.id] ?? 0, place: marks.get(c.id)?.place,
  }));
  const locations = LOCATION_OPTIONS.map((o) => ({ value: o.value, label: o.label }));

  return (
    <div className="page max-w-4xl!">
      <p className="mb-1 text-sm"><Link href={`/my-shows/${show.slug}`} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">{noCards(reg) ? "My table" : "My case"} at {show.name}</Link></p>
      <PageHeader title="Add cards to the case" subtitle={`${caseCount(inCase, noCards(reg))}.`} />
      <TickNote reg={reg} />
      {places && <p className="-mt-2 mb-4"><Link href={`/my-shows/${show.slug}/tables`} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">Which table is what on?</Link></p>}

      {added > 0 && (
        <Notice tone="success" className="mb-4">
          {plural(added, "card")} added to your case.{one(sp.tick) === "off" && !noCards(reg) && ` ${TICK_OFF}`}{skippedSold > 0 && ` ${plural(skippedSold, "card")} left out: sold or traded at another show.`}{stay > 0 && ` ${plural(stay, "card")} ${stay === 1 ? "stays" : "stay"} at your other show.`} Go on picking, or <Link href={`/my-shows/${show.slug}`} className="font-bold underline underline-offset-4">see your case</Link>.
        </Notice>
      )}
      {last && <LastCase showId={show.id} slug={show.slug} last={last} className="mb-6" />}

      {owned === 0 ? (
        <EmptyState
          title={noCards(reg) ? "No cards in your collection" : "Your collection is empty"}
          action={
            <>
              <Button href="/cards/import">Import your collection</Button>
              <Button href="/cards/new" variant="secondary">Add a card by hand</Button>
            </>
          }
        >
          Bring your cards into ShowSwap first. Then come back here and put them in the case.
        </EmptyState>
      ) : (
        <>
          {lists.length > 0 && (
            <Panel title="Drop in a whole list" className="mb-6">
              <ActionForm action={applyListAction.bind(null, show.id)} className="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] md:items-start">
                <Select label="List" name="list" options={lists.map((l) => ({ value: String(l.id), label: `${l.name} (${plural(l.card_count, "card")})` }))} />
                <Select label="Where will the cards be?" name="location" options={locations} hint="Cards already in the case are left as they are." />
                {tables.length > 0 && <Select label="Which table?" name="table" options={[{ value: "", label: "Not said" }, ...tables.map((t) => ({ value: t, label: t }))]} />}
                <SubmitButton pendingLabel="Adding…" className="md:mt-[1.625rem]">Add the list</SubmitButton>
              </ActionForm>
            </Panel>
          )}

          <h2 className="type-title mb-3 text-xl wrap-anywhere">{from ? `Pick cards from your ${from.name} case` : lists.length > 0 ? "Or pick cards from your collection" : "Pick cards from your collection"}</h2>
          <SearchForm action={`/my-shows/${show.slug}/add`} label="Search your collection" hideLabel placeholder="Name, set, number or grade" defaultValue={typed} hidden={{ ...(from && { from: String(from.id) }), ...(listId && { list: String(listId) }), ...(graded && { graded: "1" }), ...(byValue && { sort: "value" }) }} />
          {ways.length > 0 && <p className="mt-2 text-sm text-muted">Type {ways.map((w) => `“${w}”`).join(" or ")} to see what lies there, then “Select all”.</p>}
          {(lists.length > 0 || long) && (
            <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-2 text-sm">
              {long && <Chip href={link({ graded: graded ? "" : "1" })} on={graded}>Graded</Chip>}
              {long && <Chip href={link({ sort: byValue ? "" : "value" })} on={byValue}>Highest value first</Chip>}
              {lists.length > 0 && <span className="text-muted">Show only:</span>}
              {lists.map((l) => <Chip key={l.id} href={link({ list: l.id === listId ? "" : String(l.id) })} on={l.id === listId}>{l.name}</Chip>)}
            </p>
          )}
          {meant?.found && <Instead q={typed} meant={q} back={link({ exact: "1" })} className="mt-3" />}
          <p className="mt-4 mb-2 text-sm text-muted">
            {total > 0 && <>{plural(total, "card")} {narrowed ? "match and are" : total === 1 ? "is" : "are"} not in your case yet{there > 0 && `, ${there.toLocaleString("en-US")} already in it`}.{went > 0 && " "}</>}
            {went > 0 && `${plural(went, "card")} you sold or traded ${went === 1 ? "is" : "are"} left out.`}
          </p>
          {cards.length === 0 ? (
            there + went > 0 ? (
              <EmptyState title={went ? "Nothing left to add" : narrowed ? "All of these are in your case" : "Your whole collection is in your case"} action={narrowed && countMyCards(user.id, { notAtShow: show.id }) ? <Button href={`/my-shows/${show.slug}/add`} variant="secondary">Show all my cards</Button> : <><Button href={`/my-shows/${show.slug}`}>Go to my case</Button><Button href={enter} variant="secondary">Enter a card I just bought</Button></>}>{went ? "What is still yours is in your case." : "Nothing left to add here."}</EmptyState>
            ) : (
              <EmptyState title="No cards match" action={<Button href={`/my-shows/${show.slug}/add`} variant="secondary">Show all my cards</Button>}>Try fewer words.</EmptyState>
            )
          ) : (
            <AddPicker key={`${from?.id ?? ""}|${q}|${listId ?? ""}|${graded}|${byValue}|${inCase.there}`} showId={show.id} who={user.id} cards={cards} total={total} q={q} listId={listId} from={from?.id} graded={graded} byValue={byValue} locations={locations} tables={tables} />
          )}
        </>
      )}
    </div>
  );
}

function Chip({ href, on, children }: { href: string; on: boolean; children: React.ReactNode }) {
  return (
    <Link href={href} scroll={false} aria-current={on ? "true" : undefined} className={`inline-flex min-h-11 items-center rounded-full border-2 px-3 font-bold wrap-anywhere ${on ? "border-ink bg-ink text-bg" : "border-line-strong bg-surface hover:border-ink"}`}>
      {children}
    </Link>
  );
}

export default withWordAlong(AddToCasePage);
