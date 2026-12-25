"use client";
// The latest about somebody's hold, in one line under the header of every page, until they press OK or open the card. The bell has all of them, "New"
// for as long.
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import Link from "@/components/Link";
import type { News } from "@/lib/data";
import { aloud } from "../aloud";
import { isCard, leftPage, readHolds, useNews, type Hold } from "./news";

const PLAIN = "inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4";
export function NewsStrip({ who, first }: { who: number; first: News }) {
  const heard = useNews(who), holds: Hold[] = heard?.holds ?? first.holds;
  const path = usePathname(), router = useRouter();
  // They have the card open. One that comes while they are there stays in sight, and the page says it too. Their list of holds may be open for another reason.
  const here = holds.filter((h) => h.href === path && isCard(path)), come = here.filter((h) => h.came === path).map((h) => h.key).join();
  const opened = here.filter((h) => h.came !== path).map((h) => h.id), key = opened.join();
  useEffect(() => () => leftPage(path), [path]);
  useEffect(() => { if (key) readHolds(key.split(",").map(Number)); }, [key]);
  useEffect(() => { if (come) router.refresh(); }, [come, router]);
  const list = holds.filter((h) => !opened.includes(h.id)), one = list[0];
  if (!one) return null;
  return (
    <div className="page-x flex flex-wrap items-center gap-x-5 border-b border-line-strong bg-sunken py-1 leading-snug print:hidden" data-hold-news>
      <p className="py-2 wrap-anywhere">{one.href === path ? <b>{one.text}</b> : <Link href={one.href} onClick={() => readHolds([one.id])} className="font-bold underline decoration-2 underline-offset-4">{one.text}</Link>}</p>
      <span className="flex gap-x-5">
        <button type="button" onClick={() => { readHolds([one.id]); aloud("Put away."); }} className={PLAIN}>OK</button>
        {list.length > 1 && <Link href="/alerts" className={PLAIN}>{list.length - 1} more</Link>}
      </span>
    </div>
  );
}
