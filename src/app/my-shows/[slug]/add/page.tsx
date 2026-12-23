import type { Metadata } from "next";
import Link from "@/components/Link";
import { notFound, redirect } from "next/navigation";
import { Instead } from "@/components/search/Instead";
import { SearchForm } from "@/components/SearchForm";
import { plural } from "@/components/format";
import { Button, EmptyState, PageHeader, Panel, Select, SubmitButton } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { cardIdsInCase, countMyCards, getRegistration, getShowBySlug, listLists, listMyCards, marketValues, meantAmongMine, wantedCounts } from "@/lib/data";
import { ActionForm } from "../../../cards/_components/ActionForm";
import { LOCATION_OPTIONS, toId, type RouteProps } from "../../../cards/_lib/options";
import { applyListAction } from "../../actions";
import { AddPicker } from "./AddPicker";

const LIMIT = 100;

export async function generateMetadata({ params }: RouteProps<"slug">): Promise<Metadata> {
  const { slug } = await params;
  const show = getShowBySlug(slug);
  return { title: show ? `Add cards to my case at ${show.name}` : "Show not found" };
}

export default async function AddToCasePage({ params, searchParams }: RouteProps<"slug">) {
  const { slug } = await params;
  const user = await requireUser(`/my-shows/${slug}/add`);
  const show = getShowBySlug(slug);
  if (!show) notFound();
  // Not signed up yet: the case page has the join form.
  if (!getRegistration(user.id, show.id)) redirect(`/my-shows/${show.slug}`);

  const sp = await searchParams;
  const typed = (Array.isArray(sp.q) ? sp.q[0] : sp.q ?? "").trim().slice(0, 200);
  const lists = listLists(user.id).filter((l) => l.card_count > 0);
  const listId = lists.find((l) => l.id === toId(Array.isArray(sp.list) ? sp.list[0] : sp.list))?.id;
  const owned = countMyCards(user.id);
  const inCase = cardIdsInCase(user.id, show.id).length;
  // What is in the case already is not here to be picked again: it would push the rest of a big collection off the page.
  const meant = typed && sp.exact !== "1" && !countMyCards(user.id, { q: typed, listId }) ? meantAmongMine(user.id, typed) : null;
  const q = meant?.found ? meant.q : typed;
  const filters = { q, listId, notAtShow: show.id };
  const total = countMyCards(user.id, filters);
  const there = countMyCards(user.id, { q, listId }) - total;
  const mine = listMyCards(user.id, { ...filters, limit: LIMIT });
  const values = marketValues(mine.map((c) => c.id));
  const wanted = wantedCounts(user.id, show.id, mine.map((c) => c.id));
  const cards = mine.map((c) => ({
    id: c.id, name: c.name, category: c.category, set_name: c.set_name, card_number: c.card_number, year: c.year,
    variant: c.variant, condition: c.condition, grader: c.grader, grade: c.grade,
    image_url: c.image_url, intent: c.intent, value: values[c.id], wantedBy: wanted[c.id] ?? 0,
  }));
  const locations = LOCATION_OPTIONS.map((o) => ({ value: o.value, label: o.label }));

  return (
    <div className="page max-w-4xl!">
      <p className="mb-1 text-sm"><Link href={`/my-shows/${show.slug}`} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">My case at {show.name}</Link></p>
      <PageHeader title="Add cards to the case" subtitle={`${plural(inCase, "card")} in your case so far.`} />

      {owned === 0 ? (
        <EmptyState
          title="Your collection is empty"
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
                <SubmitButton pendingLabel="Adding…" className="md:mt-[1.625rem]">Add the list</SubmitButton>
              </ActionForm>
            </Panel>
          )}

          <h2 className="type-title mb-3 text-xl">{lists.length > 0 ? "Or pick cards from your collection" : "Pick cards from your collection"}</h2>
          <SearchForm action={`/my-shows/${show.slug}/add`} label="Search your collection" hideLabel placeholder="Name, set, number or grade" defaultValue={typed} hidden={listId ? { list: String(listId) } : undefined} />
          {lists.length > 0 && (
            <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-2 text-sm">
              <span className="text-muted">Show only:</span>
              {lists.map((l) => {
                const on = l.id === listId;
                const params = new URLSearchParams({ ...(typed ? { q: typed } : {}), ...(on ? {} : { list: String(l.id) }) }).toString();
                return (
                  <Link
                    key={l.id} href={`/my-shows/${show.slug}/add${params ? `?${params}` : ""}`} aria-current={on ? "true" : undefined}
                    className={`inline-flex min-h-9 items-center rounded-full border-2 px-3 font-bold ${on ? "border-ink bg-ink text-bg" : "border-line-strong bg-surface hover:border-ink"}`}
                  >
                    {l.name}
                  </Link>
                );
              })}
            </p>
          )}
          {meant?.found && <Instead q={typed} meant={q} back={`/my-shows/${show.slug}/add?${new URLSearchParams({ q: typed, exact: "1", ...(listId ? { list: String(listId) } : {}) })}`} className="mt-3" />}
          <p className="mt-4 mb-2 text-sm text-muted">
            {total > 0 && <>{plural(total, "card")} {q || listId ? "match and are" : total === 1 ? "is" : "are"} not in your case yet{there > 0 && `, ${there.toLocaleString("en-US")} already in it`}.</>}
          </p>
          {cards.length === 0 ? (
            there > 0 ? (
              <EmptyState title={q || listId ? "All of these are in your case" : "Your whole collection is in your case"} action={<Button href={`/my-shows/${show.slug}`}>Go to my case</Button>}>Nothing left to add here.</EmptyState>
            ) : (
              <EmptyState title="No cards match" action={<Button href={`/my-shows/${show.slug}/add`} variant="secondary">Show all my cards</Button>}>Try fewer words.</EmptyState>
            )
          ) : (
            <AddPicker key={`${q}|${listId ?? ""}`} showId={show.id} cards={cards} total={total} q={q} listId={listId} locations={locations} />
          )}
        </>
      )}
    </div>
  );
}
