import type { ReactNode } from "react";
import { BoothTag } from "@/components/BoothTag";
import { Badge } from "@/components/ui";
import { NOW_WORDS, heard, saidWords, termsOf, type Row } from "@/lib/told/told";

/** One number: who said it, for which copy, when, and whether that copy is still to be had. Nothing about whether it is a good one. */
export function ToldRow({ row, now, tz, here, children }: { row: Row; /** 0: not known yet. */ now: number; tz: string; /** It is the copy on this page. */ here?: boolean; children?: ReactNode }) {
  const { note: n } = row, terms = termsOf(n), moved = row.booth !== n.booth && n.booth, gone = row.now === "sold" || row.now === "traded" || row.now === "left" || row.now === "home";
  return (
    <li className="py-3" data-told={n.id}>
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1"><BoothTag booth={row.booth} /><span className="min-w-0 font-bold wrap-anywhere">{n.vendor}</span></p>
      {moved && <p className="text-sm">They have moved here from {n.booth}.</p>}
      <p className="mt-1 leading-snug wrap-anywhere">{/* Translating a page sends its words away: not these. */}<span className="type-number text-2xl" translate={n.said === "number" ? "no" : undefined}>{saidWords(n)}</span>{terms && <span className="font-bold"> {terms}</span>}</p>
      <p className="leading-snug wrap-anywhere">For the <b>{n.label}</b>{here && " on this page"}{now > 0 && `, ${heard(n.at, now, tz)}`}{n.was && now > 0 && <span translate="no">{`. Before that: ${saidWords(n.was)}, ${heard(n.was.at, now, tz)}`}</span>}</p>
      {n.words && <p translate="no" className="mt-1 border-l-4 border-line-strong pl-2 wrap-anywhere">{n.words}</p>}
      {row.now && <p className="mt-1.5"><Badge tone={gone ? "sold" : row.now === "held" ? "reserved" : row.now === "yours" ? "sale" : "neutral"} className="whitespace-normal!">{NOW_WORDS[row.now]}</Badge></p>}
      {children && <div className="mt-1 flex flex-wrap items-center gap-x-5">{children}</div>}
    </li>
  );
}
export const SMALL_LINK = "inline-flex min-h-11 items-center text-left font-bold underline decoration-2 underline-offset-4";
