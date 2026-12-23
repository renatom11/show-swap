import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { SearchForm } from "@/components/SearchForm";
import { plural } from "@/components/format";
import { Button, EmptyState, PageHeader, Panel, Select, SubmitButton } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { cardIdsInCase, countMyCards, getRegistration, getShowBySlug, listLists, listMyCards, marketValues, wantedCounts } from "@/lib/data";
import { ActionForm } from "../../../cards/_components/ActionForm";
import { LOCATION_OPTIONS, toId, type RouteProps } from "../../../cards/_lib/options";
import { applyListAction } from "../../actions";
import { AddPicker } from "./AddPicker";

const LIMIT = 200;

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
  const q = (Array.isArray(sp.q) ? sp.q[0] : sp.q ?? "").trim().slice(0, 200);
  const lists = listLists(user.id).filter((l) => l.card_count > 0);
  const listId = lists.find((l) => l.id === toId(Array.isArray(sp.list) ? sp.list[0] : sp.list))?.id;
  const owned = countMyCards(user.id);
  const matching = countMyCards(user.id, { q, listId });
  const inCase = new Set(cardIdsInCase(user.id, show.id));
  const mine = listMyCards(user.id, { q, listId, limit: LIMIT });
  const values = marketValues(mine.map((c) => c.id));
  const wanted = wantedCounts(user.id, show.id, mine.map((c) => c.id));
  const cards = mine.map((c) => ({
    id: c.id, name: c.name, category: c.category, set_name: c.set_name, card_number: c.card_number, year: c.year,
    variant: c.variant, condition: c.condition, grader: c.grader, grade: c.grade,
    image_url: c.image_url, intent: c.intent, inCase: inCase.has(c.id), value: values[c.id], wantedBy: wanted[c.id] ?? 0,
  }));
  const locations = LOCATION_OPTIONS.map((o) => ({ value: o.value, label: o.label }));

  return (
    <div className="page max-w-4xl!">
      <p className="mb-3 text-sm"><Link href={`/my-shows/${show.slug}`} className="font-bold underline underline-offset-4">My case at {show.name}</Link></p>
      <PageHeader title="Add cards to the case" subtitle={`${plural(inCase.size, "card")} in your case so far.`} />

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

          <h2 className="type-title mb-3 text-xl">Or pick cards from your collection</h2>
          <SearchForm action={`/my-shows/${show.slug}/add`} label="Search your collection" hideLabel placeholder="Name, set, number or grade" defaultValue={q} hidden={listId ? { list: String(listId) } : undefined} />
          {lists.length > 0 && (
            <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-2 text-sm">
              <span className="text-muted">Show only:</span>
              {lists.map((l) => {
                const on = l.id === listId;
                const params = new URLSearchParams({ ...(q ? { q } : {}), ...(on ? {} : { list: String(l.id) }) }).toString();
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
          <p className="mt-4 mb-2 text-sm text-muted">
            {plural(matching, "card")}{q || listId ? " match" : ""}
            {matching > LIMIT && `. Showing the first ${LIMIT}: search to narrow it down.`}
          </p>
          {cards.length === 0 ? (
            <EmptyState title="No cards match" action={<Button href={`/my-shows/${show.slug}/add`} variant="secondary">Show all my cards</Button>}>Try fewer words.</EmptyState>
          ) : (
            <AddPicker key={`${q}|${listId ?? ""}`} showId={show.id} cards={cards} locations={locations} />
          )}
        </>
      )}
    </div>
  );
}
