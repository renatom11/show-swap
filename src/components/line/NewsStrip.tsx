"use client";
// The answers about somebody's holds and trades, under the header of every page, until they press OK or open the card: one as a sentence, several as
// a short line each, with a sign for yes and one for no. The bell has all of them, "New" for as long.
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import Link from "@/components/Link";
import type { News } from "@/lib/data";
import { signsOf } from "@/lib/hold-words";
import { aloud } from "../aloud";
import { YesNo } from "../icons";
import { askHref, askWords, isAt, isOpen, leftPage, numberWords, putAsked, readHolds, useNews, type Hold } from "./news";

/** As many as a phone shows without scrolling. */
const MOST = 3;
const PLAIN = "inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4";
export function NewsStrip({ who, first }: { who: number; first: News }) {
  const heard = useNews(who), holds: Hold[] = heard?.holds ?? first.holds;
  const path = usePathname(), router = useRouter();
  // They have the card open. One that comes while they are there stays in sight, and the page says it too. Their list of holds may be open for another reason.
  const here = holds.filter((h) => isAt(h, path)), come = here.filter((h) => h.came === path).map((h) => h.key).join();
  const opened = here.filter((h) => h.came !== path).map((h) => h.id), key = opened.join();
  useEffect(() => () => leftPage(path), [path]);
  useEffect(() => { if (key) readHolds(key.split(",").map(Number)); }, [key]);
  useEffect(() => { if (come) router.refresh(); }, [come, router]);
  const list = holds.filter((h) => !opened.includes(h.id)), on = list.slice(0, MOST);
  // What somebody wants from the table they stand behind. On the page where they answer it is on that page.
  const asked = heard?.wanted ?? [], to = asked[0] && askHref(asked[0]), there = to !== undefined && isOpen(to), waits = heard?.first && !isOpen(heard.first.href) ? heard.first : undefined, newest = asked[0]?.id ?? 0;
  // The list of requests, and "Needs you now" on My case.
  useEffect(() => { if (newest && (path === "/reservations" || /^\/my-shows\/[^/]+$/.test(path))) router.refresh(); }, [newest, path, router]);
  const wants = [...(asked.length && !there ? [{ text: askWords(asked), href: to! }] : []), ...(waits ? [{ text: numberWords(waits), href: waits.href }] : [])];
  if (!on.length && !wants.length) return null;
  const rows = on.flatMap((h) => { const signs = signsOf(h.text), short = on.length > 1 || signs.length > 1; return short && signs.length ? signs.map((s) => ({ h, yes: s.yes as boolean | undefined, text: `${s.label}: ${s.card}` })) : [{ h, yes: signs[0]?.yes, text: h.text }]; });
  return (
    <div className="page-x flex flex-wrap items-center gap-x-5 border-b border-line-strong bg-sunken py-1 leading-snug print:hidden" data-hold-news>
      <ul>
        {wants.map((w) => <li key={w.href} className="py-2 wrap-anywhere" data-wants><Link href={w.href} onClick={putAsked} className="font-bold underline decoration-2 underline-offset-4">{w.text}</Link></li>)}
        {rows.map(({ h, yes, text }) => (
          <li key={h.key + text} className="flex items-start gap-2 py-2" data-sign={yes === undefined ? undefined : yes ? "yes" : "no"}>
            <YesNo yes={yes} className="shrink-0" />
            <span className="min-w-0 wrap-anywhere">{h.href === path ? <b>{text}</b> : <Link href={h.href} onClick={() => readHolds([h.id])} className="font-bold underline decoration-2 underline-offset-4">{text}</Link>}</span>
          </li>
        ))}
      </ul>
      <span className="flex gap-x-5">
        <button type="button" onClick={() => { putAsked(); readHolds(on.map((h) => h.id)); aloud("Put away."); }} className={PLAIN}>OK</button>
        {list.length > on.length && <Link href="/alerts" className={PLAIN}>{list.length - on.length} more</Link>}
      </span>
    </div>
  );
}
