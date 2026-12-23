import Link from "@/components/Link";
import { BoothTag } from "@/components/BoothTag";
import { CardFace } from "@/components/CardFace";
import { plural } from "@/components/format";
import type { LotSummary } from "@/lib/data";

/** One lot: its name, how many cards, the first few of them fanned out. Links to the lot's page. */
export function LotStrip({ lot, slug, booth, note, level: Heading = "h3" }: { /** h2 where no other heading comes before the lots. */ level?: "h2" | "h3"; lot: LotSummary; slug: string; booth?: boolean; note?: string }) {
  const shown = lot.cards.filter((c) => c.entry).slice(0, 3);
  return (
    <article className="on-surface relative flex min-w-0 flex-wrap items-center gap-4 rounded-xl border border-line bg-surface p-3 hover:border-ink has-[a:focus-visible]:outline-3 has-[a:focus-visible]:outline-focus md:p-4">
      <div aria-hidden="true" className="flex shrink-0 -space-x-7">
        {shown.map((c) => <div key={c.id} className="w-12 rounded shadow-case"><CardFace card={c.entry!} compact /></div>)}
      </div>
      <div className="min-w-0 flex-1 basis-32">
        <Heading className="type-title text-lg wrap-anywhere">
          <Link href={`/shows/${slug}/lots/${lot.id}`} className="outline-none after:absolute after:inset-0">{lot.name}</Link>
        </Heading>
        <p className="text-sm font-bold">{plural(lot.size, "card")}, sold together</p>
        {booth && <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm"><BoothTag booth={lot.booth} /><span className="wrap-anywhere">{lot.vendor_name}</span></p>}
        {lot.note && <p className="mt-0.5 text-sm text-muted wrap-anywhere">{lot.note}</p>}
        {note && <p className="mt-1 text-sm font-bold text-primary">{note}</p>}
      </div>
    </article>
  );
}
