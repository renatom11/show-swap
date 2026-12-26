import type { Metadata } from "next";
import Form from "next/form";
import Link from "@/components/Link";
import { KeepCards } from "@/app/handover/KeepCards";
import { waitingHolds } from "@/app/handover/holds";
import { Button, EmptyState, Notice, PageHeader, Select, Tabs, type TabItem } from "@/components/ui";
import { cx } from "@/components/cx";
import { plural } from "@/components/format";
import { SearchIcon } from "@/components/icons";
import { kindAsked } from "@/lib/search/spoken";
import { AlsoNamed, Instead, KindUnsaid } from "@/components/search/Instead";
import { withWord } from "@/components/word/with-word";
import { requireUser } from "@/lib/auth";
import { noteOff } from "@/lib/sell/kinds";
import { FILE_LISTS, INTENTS, SOURCES, casesOf, countHere, countHereBySource, fileListsOf, listMyCardIds, countMyCards, countUnsaid, listLists, listMyCards, listMyShows, fileNotesOf, gotAt, openToday, isDemoAccount, notesFromFiles, ownValues, promisedBy, whyNoValue, meantAmongMine, nearAmongMine, nowIso, shopMarksOf, showToSellAt, wentOf, type CardsHere } from "@/lib/data";
import { showPhase } from "@/lib/format";
import { SpareLine } from "../_home/SpareLine";
import { CollectionList, type CollectionCard } from "./_components/CollectionList";
import { NotesFromFiles } from "./_components/NotesFromFiles";
import { RefreshValuesButton } from "./_components/RefreshValuesButton";
import { INTENT_OPTIONS, SOURCE_LABEL, oneOf, toId, type RouteProps } from "./_lib/options";

export const metadata: Metadata = { title: "My cards" };

/** So many go in one tap (toIds). */
const PAGE_SIZE = 50, MAX_PICKED = 2000;
const SAVED: Record<string, string> = {
  added: "Card added to your collection.",
  updated: "Card saved.",
  deleted: "Card deleted.",
};

/** "6 sold or traded". Of some there are just none left, and nobody said why. */
const goneWords = (n: CardsHere) => (n.zero ? "sold, traded or gone" : "sold or traded");

function first(v: string | string[] | undefined): string {
  return (Array.isArray(v) ? v[0] : v) ?? "";
}

async function MyCardsPage({ searchParams }: RouteProps) {
  const user = await requireUser("/cards");
  const sp = await searchParams;
  const q = first(sp.q).trim().slice(0, 200);
  const intent = oneOf(first(sp.intent), INTENTS);
  const source = oneOf(first(sp.source), SOURCES);
  const lists = listLists(user.id);
  const listId = lists.find((l) => l.id === toId(first(sp.list)))?.id;
  const only = oneOf(first(sp.only), FILE_LISTS), left = fileListsOf(user.id), many = (l: "missing" | "look") => (left[l].size ? countMyCards(user.id, { only: l }) : 0), missing = many("missing"), look = many("look");
  const page = Math.max(1, toId(first(sp.page)) ?? 1);
  const saved = SAVED[first(sp.saved)];

  // What is still here, or with the link beside its number what was sold or traded. The lists of an import have only what is here.
  const rest = first(sp.gone) === "1" && !only, bySource = countHereBySource(user.id), side = (n?: CardsHere) => n?.[rest ? "gone" : "here"] ?? 0;
  const every = Object.values(bySource).reduce((a, b) => ({ here: a.here + b.here, gone: a.gone + b.gone, zero: a.zero + b.zero }), { here: 0, gone: 0, zero: 0 }), total = every.here + every.gone;
  const filtered = Boolean(q || intent || source || listId || only);
  let filters = { q, intent, source, listId, only };
  let found = filtered ? countHere(user.id, filters) : every;
  const meant = q && !found.here && !found.gone && first(sp.exact) !== "1" ? meantAmongMine(user.id, q) : null;
  if (meant?.found) {
    filters = { ...filters, q: meant.q };
    found = countHere(user.id, filters);
  }
  const matching = side(found), others = only ? 0 : rest ? found.here : found.gone;
  const near = q && matching && !meant ? nearAmongMine(user.id, q) : "";
  const pages = Math.max(1, Math.ceil(matching / PAGE_SIZE));
  const current = Math.min(page, pages);
  const mine = listMyCards(user.id, { ...filters, [rest ? "went" : "here"]: true, limit: PAGE_SIZE, offset: (current - 1) * PAGE_SIZE }), fileNotes = fileNotesOf(user.id, mine.map((c) => c.id)), went = wentOf(user.id, mine.map((c) => c.id)), promised = promisedBy(user.id), marks = shopMarksOf(user.id, mine.map((c) => c.id));
  const at = only ? casesOf(user.id, mine.map((c) => c.id)) : new Map<number, { show: string }>(), all = only ? listMyCardIds(user.id, filters) : undefined;
  const values = ownValues(mine.map((c) => c.id), user.id);
  const bought = gotAt(user.id, mine.map((c) => c.id));
  const why = whyNoValue(mine.filter((c) => !values[c.id] && !went.get(c.id)?.as));
  const cards: CollectionCard[] = mine.map((c) => ({
    id: c.id, name: c.name, category: c.category, set_name: c.set_name, card_number: c.card_number, year: c.year,
    variant: c.variant, condition: c.condition, grader: c.grader, grade: c.grade, cert_number: c.cert_number, quantity: c.quantity,
    image_url: c.image_url, notes: c.notes, noteOff: noteOff(c.notes), intent: c.intent,
    ...(only && { at: at.get(c.id)?.show, unread: only === "look" ? left.look.get(c.id) : undefined }),
    sourceLabel: SOURCE_LABEL[c.source], fileNote: fileNotes.get(c.id), place: marks.get(c.id)?.place, went: went.get(c.id), promised: promised.get(c.id), bought: bought.get(c.id), ...why.get(c.id),
  }));
  const today = nowIso();
  const shows = listMyShows(user.id)
    .filter((s) => showPhase(s, today) !== "past")
    .map((s) => ({ id: s.id, name: s.name }));

  // Once, to whoever imported before notes stayed private.
  const open = SOURCES.some((s) => s !== "manual" && bySource[s]) && !isDemoAccount(user.email) ? notesFromFiles(user.id) : [];
  const sellAt = total > 0 ? showToSellAt(user.id) : null;

  const href = (patch: Record<string, string | undefined>) => {
    const next = new URLSearchParams();
    const all = { q, intent, source, list: listId ? String(listId) : undefined, only, gone: rest ? "1" : undefined, ...patch };
    for (const [k, v] of Object.entries(all)) if (v) next.set(k, v);
    const s = next.toString();
    return s ? `/cards?${s}` : "/cards";
  };
  const tabs: TabItem[] = [
    { key: "all", label: "All", href: href({ source: undefined }), count: side(every) },
    ...SOURCES.filter((s) => bySource[s]).map((s) => ({ key: s, label: SOURCE_LABEL[s], href: href({ source: s }), count: side(bySource[s]) })),
  ];

  return (
    <div className="page">
      <PageHeader
        title="My cards"
        subtitle={`${total ? "" : "Your whole collection, kept here between shows. "}Nobody else sees a card here until you show it.`}
        actions={total > 0 && <Button href="/cards/import">Import cards</Button>}
        className="mb-3! md:mb-4!"
      />
      {total > 0 && (
        <p className="mb-5 flex flex-wrap gap-x-5">
          {[["/cards/new", "Add one by hand"], ["/sets", "My sets"], ["/cards/lists", `My lists${lists.length ? ` (${lists.length})` : ""}`], ...(sellAt ? [[`/shows/${sellAt.slug}/sell`, `Sell at ${sellAt.name}`]] : [])].map(([to, label]) => (
            <Link key={to} href={to} className="inline-flex min-h-11 items-center font-bold underline decoration-line-strong decoration-2 underline-offset-4 hover:decoration-ink">{label}</Link>
          ))}
        </p>
      )}
      {(await waitingHolds()).length > 0 && <KeepCards />}
      {saved && <Notice tone="success" className="mb-4">{saved}</Notice>}
      {total > 0 && <SpareLine userId={user.id} email={user.email} boxed />}

      {total === 0 ? (
        <EmptyState
          title="No cards here yet"
          action={
            <>
              <Button href="/cards/import">Import your collection</Button>
              <Button href="/cards/new" variant="secondary">Add a card by hand</Button>
            </>
          }
        >
          Bring them over from Collectr, Alt, Card Ladder, Rare Candy or any spreadsheet. You do it once, and pick from them for every show.
        </EmptyState>
      ) : (
        <>
          <Form action="/cards" prefetch={false}>
            {source && <input type="hidden" name="source" value={source} />}
            {rest && <input type="hidden" name="gone" value="1" />}
            <label htmlFor="cards-q" className="sr-only">Search your cards</label>
            <div className="flex flex-wrap gap-2">
              <div className="relative min-w-0 grow-999 basis-36">
                <SearchIcon className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-muted" />
                <input
                  id="cards-q" type="search" name="q" defaultValue={q} placeholder="Name, set, number or grade" enterKeyHint="search" autoComplete="off"
                  className="h-12 w-full rounded-lg border-2 border-line-strong bg-surface pr-3 pl-11 text-base text-ink placeholder:text-muted hover:border-ink"
                />
              </div>
              <Button type="submit" variant="secondary" className="grow px-4!">Search</Button>
            </div>
            <details className="mt-1" open={Boolean(intent || listId || source || only) || undefined}>
              <summary className="flex min-h-11 w-fit cursor-pointer items-center font-bold underline decoration-line-strong decoration-2 underline-offset-4">Show only some</summary>
              <div className="grid gap-3 pt-1 pb-2 md:flex md:flex-wrap md:items-end">
                <Select
                  label="Marked as" name="intent" defaultValue={intent ?? ""} key={`i-${intent ?? ""}`}
                  options={[{ value: "", label: "Anything" }, ...INTENT_OPTIONS.map((o) => ({ value: o.value, label: o.label }))]}
                />
                <Select
                  label="In list" name="list" defaultValue={listId ? String(listId) : ""} key={`l-${listId ?? ""}`}
                  options={[{ value: "", label: "Any list" }, ...lists.map((l) => ({ value: String(l.id), label: `${l.name} (${l.card_count})` }))]}
                />
                {(missing > 0 || look > 0 || only) && (
                  <Select
                    label="After an import" name="only" defaultValue={only ?? ""} key={`o-${only ?? ""}`}
                    options={[{ value: "", label: "Anything" }, ...(missing || only === "missing" ? [{ value: "missing", label: `Not in my last file (${missing.toLocaleString("en-US")})` }] : []), ...(look || only === "look" ? [{ value: "look", label: `Needs a look (${look.toLocaleString("en-US")})` }] : [])]}
                  />
                )}
                <Button type="submit" variant="secondary">Show these</Button>
              </div>
              {(tabs.length > 2 || source) && <Tabs items={tabs} current={source ?? "all"} label="Where the cards came from" />}
            </details>
          </Form>

          <div className="mt-2 mb-2 flex min-h-11 flex-wrap items-center gap-x-4">
            <p className="text-sm text-muted" aria-live="polite">
              {filtered ? `${plural(matching, "card")} of ${side(every).toLocaleString("en-US")} ${rest ? goneWords(every) : "here"} match` : `${plural(matching, "card")} ${rest ? goneWords(every) : "here"}`}
              {pages > 1 && `, page ${current} of ${pages}`}
            </p>
            {others > 0 && <Link href={href({ gone: rest ? undefined : "1" })} className="inline-flex min-h-11 items-center text-sm font-bold underline decoration-2 underline-offset-4">{rest ? `${plural(others, "card")} here` : `${others.toLocaleString("en-US")} ${goneWords(found)}`}</Link>}
            {filtered && <Link href="/cards" className="inline-flex min-h-11 items-center text-sm font-bold underline decoration-2 underline-offset-4">Clear</Link>}
          </div>
          {open.length > 0 && <NotesFromFiles notes={open.slice(0, 500)} count={open.length} />}
          {meant?.found && <Instead q={q} meant={meant.q} back={href({ exact: "1" })} />}
          {near && <AlsoNamed near={near} to={href({ q: near })} />}
          {kindAsked(q) && <KindUnsaid q={q} cards={countUnsaid(user.id)} className="mb-3" />}
          {/* Also with nothing left in it: what was just done can be taken back there. */}
          <CollectionList who={user.id} open={openToday()} sellAt={sellAt} cards={cards} all={all?.slice(0, MAX_PICKED)} more={(all?.length ?? 0) > MAX_PICKED} look={only === "look"} values={values} lists={lists.map((l) => ({ id: l.id, name: l.name }))} shows={shows} />
          {cards.length === 0 && (
            <EmptyState title={only && !q ? "Nothing left to look at" : others ? rest ? filtered ? "None of these were sold or traded" : "Nothing is marked sold or traded" : filtered ? "None of these are here any more" : "No cards here any more" : "No cards match"} action={others ? <Button href={href({ gone: rest ? undefined : "1" })} variant="secondary">{rest ? `See ${plural(others, "card")} here` : `See ${others.toLocaleString("en-US")} ${goneWords(found)}`}</Button> : <Button href="/cards" variant="secondary">Show all cards</Button>}>
              {only && !q ? "The next file you import can bring something again." : others ? null : "Try fewer words, or clear the filters."}
            </EmptyState>
          )}

          {pages > 1 && (
            <nav aria-label="Pages" className="mt-5 flex flex-wrap items-center justify-between gap-3">
              <Button href={href({ page: String(current - 1) })} variant="secondary" aria-disabled={current <= 1} className={cx(current <= 1 && "pointer-events-none opacity-40")} tabIndex={current <= 1 ? -1 : undefined}>
                Previous
              </Button>
              <span className="text-sm text-muted">Page {current} of {pages}</span>
              <Button href={href({ page: String(current + 1) })} variant="secondary" aria-disabled={current >= pages} className={cx(current >= pages && "pointer-events-none opacity-40")} tabIndex={current >= pages ? -1 : undefined}>
                Next
              </Button>
            </nav>
          )}
          <div className="mt-6 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <p className="min-w-0 flex-1 basis-64 text-sm text-muted">The dollar figure by each card is a market value or the number from your own file, and says which. Visitors see it only for a card in your case at a show. You set your price in person.</p>
            <RefreshValuesButton />
          </div>
        </>
      )}
    </div>
  );
}

export default withWord(MyCardsPage);
