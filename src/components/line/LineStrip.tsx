"use client";
// On every page, for somebody who has taken a number: how it stands, and their call. And what became of a hold they asked for (./news.ts). There
// is one question for both. A phone without a number asks only while its owner waits for an answer, and otherwise nobody.
import dynamic from "next/dynamic";
import { Suspense, useEffect } from "react";
import type { News } from "@/lib/data";
import { poll } from "@/lib/poll";
import { orNothing } from "../or-nothing";
import { ask, useLine } from "./kept";
import { NewsStrip } from "./NewsStrip";
import { askNews, pageNews, useNews } from "./news";

/** As often as for somebody who waits further back in a line. */
const NEWS_MS = 45_000;

const Given = dynamic(orNothing(() => import("@/components/line/LineBar").then((m) => m.Given)), { ssr: false });
const Bar = dynamic(orNothing(() => import("@/components/line/LineBar").then((m) => m.LineBar)), { ssr: false });
const EndedOnes = dynamic(orNothing(() => import("@/components/line/LineBar").then((m) => m.EndedOnes)), { ssr: false });
export function LineStrip({ who, news }: { who: number; news: News }) {
  const s = useLine(who), heard = useNews(who), waits = heard?.waits ?? news.waits, number = s.kept !== null;
  // Each time the page is read again, also after a tap.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { pageNews(who, news); }, [who, news.v]);
  useEffect(() => (waits && !number ? poll(() => askNews(), NEWS_MS, { fresh: 5000 }) : undefined), [waits, number]);
  // The phone was rung for a turn while this page was open: it says so at once, also when the number was taken on another phone.
  useEffect(() => {
    const hear = (e: MessageEvent) => { const slug = typeof e.data?.ring === "string" && /^\/shows\/([a-z0-9-]+)\/vendors\//.exec(e.data.ring)?.[1]; if (slug) void ask(who, slug); else if (e.data?.ring) void askNews(0); };
    navigator.serviceWorker?.addEventListener("message", hear);
    return () => navigator.serviceWorker?.removeEventListener("message", hear);
  }, [who]);
  // The number that still runs first, what is over last.
  return (
    <>
      {s.kept && <Bar kept={s.kept} lost={s.lost} shown={s.shown} news={(heard?.holds ?? news.holds).length > 0} />}
      {s.gave?.strip && <Given gave={s.gave} />}
      <Suspense><NewsStrip who={who} first={news} /></Suspense>
      {s.kept && <EndedOnes kept={s.kept} />}
    </>
  );
}
