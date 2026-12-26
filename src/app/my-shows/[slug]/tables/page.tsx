// "Case A, 40 cards → E01 / E02 / E03": for a vendor with several tables whose file says where a card is kept. One tap for each place, and it is
// remembered for the next file. Nobody with one table ever comes here.
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { notFound, redirect } from "next/navigation";
import { withWordAlong } from "@/components/word/with-word";
import Link from "@/components/Link";
import { plural } from "@/components/format";
import { Notice, PageHeader, SubmitButton } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { tablesOf } from "@/lib/booths";
import { byShelf, casePlaces, getRegistration, getShowBySlug, noPlaceNoTable, type CasePlace } from "@/lib/data";
import { ActionForm } from "../../../cards/_components/ActionForm";
import { toId, type RouteProps } from "../../../cards/_lib/options";
import { sayPlacesAction } from "../../actions";

export const metadata: Metadata = { title: "Which table is what on?" };

async function PlacesPage({ params, searchParams }: RouteProps<"slug">) {
  const { slug } = await params;
  const user = await requireUser(`/my-shows/${slug}/tables`);
  const show = getShowBySlug(slug);
  if (!show) notFound();
  const reg = getRegistration(user.id, show.id), tables = reg ? tablesOf(reg.booth) : [], places = reg && tables.length ? casePlaces(user.id, reg.id) : [], rest = reg && tables.length ? noPlaceNoTable(user.id, reg.id) : 0;
  if (!reg || (!places.length && !rest)) redirect(`/my-shows/${show.slug}`);
  const said = (await searchParams).added, added = toId(Array.isArray(said) ? said[0] : said);
  const { shelves, others } = byShelf(places), nth = new Map([...shelves.flatMap((s) => s.places), ...others].map((p, i) => [p.place, i])); // in the order of the form
  const one = (p: CasePlace) => (
    <Which key={p.place} name={`table-${nth.get(p.place)}`} tables={tables} table={p.table} title={p.place} cards={p.cards}><input type="hidden" name="place" value={p.place} /><input type="hidden" name={`was-${nth.get(p.place)}`} value={p.table} /></Which>
  );
  return (
    <div className="page-narrow">
      <p className="mb-1 text-sm"><Link href={`/my-shows/${show.slug}`} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">My case at {show.name}</Link></p>
      <PageHeader title="Which table is what on?" subtitle={places.length ? "As your file names the places. We remember it for your next file." : "One tap for all of them. Move single cards later in your case."} />
      {added && <Notice tone="success" className="mb-4">{plural(added, "card")} added to your case.</Notice>}
      <ActionForm action={sayPlacesAction.bind(null, reg.id)} className="space-y-5">
        {shelves.map((s) => (
          <div key={s.letter}>
            <Which name={`letter-${s.letter}`} tables={tables} table={s.table} title={`${s.letter} shelves`} cards={s.cards} />
            <details>
              <summary className="flex min-h-11 w-fit cursor-pointer items-center font-bold underline decoration-2 underline-offset-4">One by one<span className="sr-only">: {s.letter} shelves</span>{s.table === null && ", on several tables now"}</summary>
              <div className="space-y-5 border-l-4 border-line pl-3"><p className="text-sm">Tap only the ones that are on another table than the rest of the {s.letter} shelves.</p>{s.places.map(one)}</div>
            </details>
          </div>
        ))}
        {others.map(one)}
        {rest > 0 && <Which name="rest" tables={tables} table="" title={places.length ? "All others without a table" : "Cards without a table"} cards={rest} />}
        <SubmitButton size="lg" block pendingLabel="Saving…">Save</SubmitButton>
      </ActionForm>
    </div>
  );
}

/** One pick: these cards are on this table. */
function Which({ name, tables, table, title, cards, children }: { name: string; tables: readonly string[]; table: string | null; title: string; cards: number; children?: ReactNode }) {
  return (
    <fieldset>
      <legend className="mb-1.5 wrap-anywhere"><b className="text-lg">{title}</b>, {plural(cards, "card")}</legend>
      {children}
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(5rem,100%),1fr))] gap-2">
        {[...tables, ""].map((t) => (
          <label key={t} className="flex min-h-12 cursor-pointer items-center justify-center rounded-lg border-2 border-line-strong bg-surface px-2 text-center leading-tight font-bold has-checked:border-ink has-checked:bg-ink has-checked:text-bg has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus">
            <input type="radio" name={name} value={t} defaultChecked={table === t} className="sr-only" />
            <span className={t ? "type-number text-lg" : undefined}>{t || "Not said"}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export default withWordAlong(PlacesPage);
