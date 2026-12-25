/** The day's sales as a file for the vendor's own books (src/lib/data/sold-list.ts). */
export function SoldList({ slug, past }: { slug: string; past: boolean }) {
  return <a href={`/my-shows/${slug}/sold.csv`} download className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">{past ? "Download the list of sales" : "Download today’s list"}</a>;
}
