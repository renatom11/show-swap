// "What went, all shows" on My table: every sale and trade by month, under the show where it went. Each show has its own list with Undo, and is linked.
import type { Metadata } from "next";
import type { RouteProps } from "@/app/cards/_lib/options";
import Link from "@/components/Link";
import { plural } from "@/components/format";
import { EmptyState, PageHeader } from "@/components/ui";
import { withWord } from "@/components/word/with-word";
import { requireUser } from "@/lib/auth";
import { wentByMonth, wentCount, type WentAt, type WentMonth } from "@/lib/data";
import { dayText } from "@/lib/format";

export const metadata: Metadata = { title: "What went, all shows" };

const LINK = "inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4";
const monthText = (month: string) => new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
/** "7 sold, 1 traded, 3 shows" */
const sumOf = (m: WentMonth) => [wentCount(m), m.shows && plural(m.shows, "show")].filter(Boolean).join(", ");

async function WhatWentPage({ searchParams }: RouteProps) {
  const user = await requireUser("/my-shows/what-went"), asked = (await searchParams).month, months = wentByMonth(user.id);
  const open = months.find((m) => m.month === asked) ?? months[0], rest = months.filter((m) => m !== open);
  return (
    <div className="page-narrow">
      <p className="mb-1 text-sm"><Link href="/my-shows" className={LINK}>My table</Link></p>
      <PageHeader title="What went, all shows" subtitle="Your own sales and trades, by month. Only you see this list." />
      {!open && <EmptyState title="Nothing is marked sold yet">Cards you mark sold or traded are listed here, under the show where they went.</EmptyState>}
      {open && (
        <section aria-labelledby="month">
          <h2 id="month" className="type-title text-xl">{monthText(open.month)}: {sumOf(open)}</h2>
          <p className="flex flex-wrap gap-x-5">
            <a href={`/my-shows/what-went.csv?month=${open.month}`} download className={LINK}>Download {monthText(open.month)}</a>
            {rest.length > 0 && <a href="/my-shows/what-went.csv" download className={LINK}>Download all months</a>}
          </p>
          {open.at.map((a) => <At key={a.show?.slug ?? ""} a={a} />)}
        </section>
      )}
      {rest.length > 0 && (
        <nav aria-labelledby="others" className="mt-8">
          <h2 id="others" className="type-title text-xl">Other months</h2>
          <ul>{rest.map((m) => <li key={m.month}><Link href={`/my-shows/what-went?month=${m.month}`} className={LINK}>{monthText(m.month)}: {sumOf(m)}</Link></li>)}</ul>
        </nav>
      )}
    </div>
  );
}

function At({ a }: { a: WentAt }) {
  const days = [...Map.groupBy(a.lines, (l) => l.day)];
  return (
    <section className="mt-5">
      <h3 className="text-lg font-bold wrap-anywhere">{a.show?.name ?? "Without a show"}: {wentCount(a)}</h3>
      {a.show ? a.show.open && <p><Link href={`/my-shows/${a.show.slug}/sold`} className={LINK}>That show’s list, with Undo</Link></p>
        : <p><Link href="/cards?gone=1" className={LINK}>Undo in My cards</Link></p>}
      {days.map(([day, lines]) => (
        <div key={day} className="mt-2">
          <h4 className="mb-1 font-bold">{dayText(day)}</h4>
          <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
            {lines.map((l, i) => (
              <li key={i} className="px-4 py-2.5 leading-snug wrap-anywhere">
                <p><b>{l.copies > 1 && `${l.copies.toLocaleString("en-US")} × `}{l.title}</b></p>
                <p className="text-sm text-muted">{[{ sold: "Sold", traded: "Traded", gone: "Sold or gone" }[l.how], l.about].filter(Boolean).join(" · ")}</p>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

export default withWord(WhatWentPage);
