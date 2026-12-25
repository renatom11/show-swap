"use client";
// On every page, for somebody who has taken a number: how it stands, and their call. A phone without a number loads nothing and asks nobody.
import dynamic from "next/dynamic";
import { useEffect } from "react";
import { orNothing } from "../or-nothing";
import { ask, useLine } from "./kept";

const Given = dynamic(orNothing(() => import("@/components/line/LineBar").then((m) => m.Given)), { ssr: false });
const Bar = dynamic(orNothing(() => import("@/components/line/LineBar").then((m) => m.LineBar)), { ssr: false });
export function LineStrip({ who }: { who: number }) {
  const s = useLine(who);
  // The phone was rung for a turn while this page was open: it says so at once, also when the number was taken on another phone.
  useEffect(() => {
    const hear = (e: MessageEvent) => { const slug = typeof e.data?.ring === "string" && /^\/shows\/([a-z0-9-]+)\/vendors\//.exec(e.data.ring)?.[1]; if (slug) void ask(who, slug); };
    navigator.serviceWorker?.addEventListener("message", hear);
    return () => navigator.serviceWorker?.removeEventListener("message", hear);
  }, [who]);
  return <>{s.gave?.strip && <Given gave={s.gave} />}{s.kept && <Bar kept={s.kept} lost={s.lost} shown={s.shown} />}</>;
}
