import Link from "@/components/Link";
import { plural } from "@/components/format";
import { BoothTag } from "@/components/BoothTag";
import type { KindTable } from "@/lib/kids/types";

/** Tables that are glad to see kids, and whether a beginner can trade there. */
export function KindList({ slug, tables }: { slug: string; tables: readonly KindTable[] }) {
  return (
    <ul className="mt-1 divide-y divide-line">
      {tables.map((t) => (
        <li key={t.id} className="py-3 wrap-anywhere">
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">{t.booth && <BoothTag booth={t.booth} />}<Link href={`/shows/${slug}/vendors/${t.id}`} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">{t.name}</Link></span>
          “{t.line}”
          {t.trade !== undefined && <span className="block font-bold">{t.trade ? `${plural(t.trade, "card")} for trade` : "No cards for trade listed"}</span>}
        </li>
      ))}
    </ul>
  );
}
/** The list on its own, for "beginners" in the search box and the line in the menu. */
export function KindPage({ slug, tables, soon }: { slug: string; tables: readonly KindTable[]; /** The show is still to come. */ soon?: boolean }) {
  return (
    <>
      <h1 className="type-display text-heading md:text-4xl">Tables glad to see kids</h1>
      <p className="mt-2 text-lg leading-snug">New to cards, or here with a child? These tables said they are happy to help and to answer questions.</p>
      {tables.length ? <KindList slug={slug} tables={tables} /> : <p className="mt-4">No table here has said so yet. {soon ? "The day one does, it stands here." : "Ask at any table that is not busy."}</p>}
      <p className="mt-4"><Link href={`/shows/${slug}/kids`} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">Kids’ hunt: a few cards to spot together{soon && ", from the morning of the show"}</Link></p>
    </>
  );
}
