import Link from "@/components/Link";

const LINK = "inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4";
/** The day's sales as a file for the vendor's own books (src/lib/data/sold-list.ts). */
export function SoldList({ slug, past }: { slug: string; past: boolean }) {
  return <a href={`/my-shows/${slug}/sold.csv`} download className={LINK}>{past ? "Download the list of sales" : "Download today’s list"}</a>;
}
/** To the same list as a page. `n`: soldToday. */
export function SoldToday({ slug, n }: { slug: string; n: string }) {
  return <Link href={`/my-shows/${slug}/sold`} className={LINK}>{n ? `Sold today: ${n}` : "See the list of sales"}</Link>;
}
