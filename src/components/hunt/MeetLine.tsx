"use client";
// Where friends who hunt together meet, on top of every page of the show, until that time has passed. Another phone may set, change or answer it
// while this one lies there, so it asks once a minute.
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import Link from "@/components/Link";
import { hearNews, withNews } from "@/components/line/news";
import type { News } from "@/lib/data";
import { poll } from "@/lib/poll";

export function MeetLine({ slug, first }: { slug: string; first: string }) {
  const [text, setText] = useState(first), at = usePathname(), base = `/shows/${slug}`;
  useEffect(() => poll(async () => {
    const res = await fetch(withNews(`${base}/live?of=meet`), { signal: AbortSignal.timeout(12_000) });
    if (!res.ok) return false;
    const { meet, news } = (await res.json()) as { meet?: string; news?: News | null };
    hearNews(news);
    setText(meet ?? "");
  }, 60_000), [base]);
  // Those two pages say it themselves, as it was when they were opened.
  const told = text === first && (at === `${base}/together` || at === `${base}/walk`);
  return (
    <div role="status" className="print:hidden">
      {text && !told && (
        <p className="page-x border-b border-line bg-reserved-bg text-reserved-fg" data-meet>
          <Link href={`${base}/together`} className="flex min-h-11 items-center py-1 leading-snug font-bold underline decoration-2 underline-offset-4">{text}</Link>
        </p>
      )}
    </div>
  );
}
