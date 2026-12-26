// "Sold: 23" on My case, "Sold today: 23" when packing and beside the helpers: the same list as in the file "Download today's list".
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { RouteProps } from "@/app/cards/_lib/options";
import { withWordAlong } from "@/components/word/with-word";
import { plural } from "@/components/format";
import Link from "@/components/Link";
import { PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getShowOnly, soldCount, soldLines, type SoldLine } from "@/lib/data";
import { dayText } from "@/lib/format";
import { SoldList } from "../../_components/SoldList";
import { UndoSale } from "./UndoSale";

export const metadata: Metadata = { title: "Sold at your table" };

async function SoldPage({ params }: RouteProps<"slug">) {
  const { slug } = await params, user = await requireUser(`/my-shows/${slug}/sold`), show = getShowOnly(slug), list = show && soldLines(user.id, show);
  if (!show || !list) notFound();
  const days = [...Map.groupBy(list.lines, (l) => l.day)];
  return (
    <div className="page-narrow">
      <p className="mb-1 text-sm"><Link href={`/my-shows/${show.slug}`} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">My case at {show.name}</Link></p>
      <PageHeader title="Sold at your table" subtitle="Your own sales and those of whoever helps you. Only you see this list." />
      {!list.lines.length ? <p>Nothing is marked sold yet.</p> : <p><SoldList slug={show.slug} past={!list.today} /></p>}
      {days.map(([day, lines]) => (
        <section key={day} aria-labelledby={`d${day}`} className="mt-5">
          <h2 id={`d${day}`} className="type-title mb-2 text-xl">{day === list.today ? "Sold today" : `Sold on ${dayText(day)}`}: {soldCount(lines)}</h2>
          <ul className="divide-y divide-line rounded-xl border border-line bg-surface">{lines.map((l, i) => <Sale key={i} l={l} slug={show.slug} />)}</ul>
        </section>
      ))}
      {list.elsewhere > 0 && <p className="mt-5 text-muted">{plural(list.elsewhere, "more card")} in this case {list.elsewhere === 1 ? "was" : "were"} sold or traded at another show, and {list.elsewhere === 1 ? "is" : "are"} in the list of that one.</p>}
    </div>
  );
}

function Sale({ l, slug }: { l: SoldLine; slug: string }) {
  return (
    <li className="px-4 py-2.5 leading-snug wrap-anywhere">
      <p><b>{l.copies > 1 && `${l.copies} × `}{l.title}</b></p>
      <p className="text-sm">{[l.about, l.sku].filter(Boolean).join(" · ")}</p>
      <p className="text-sm text-muted">{l.status === "sold" ? "Sold" : "Traded"} {l.came && `for ${l.came}, `}{l.time}, marked by {l.by}{l.booth && `, booth ${l.booth}`}</p>
      {l.entry > 0 && (
        <p className="flex flex-wrap items-center gap-x-5 text-sm">
          {!l.asks && <UndoSale id={l.entry} title={l.title} several={l.copies > 1} />}
          <Link prefetch={false} href={`/my-shows/${slug}/handover/${l.entry}`} aria-label={`Hand it over: ${l.title}`} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">Hand it over</Link>
        </p>
      )}
    </li>
  );
}

export default withWordAlong(SoldPage);
