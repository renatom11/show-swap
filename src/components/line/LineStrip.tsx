"use client";
// On every page, for somebody who has taken a number: how it stands, and their call. A phone without a number loads nothing and asks nobody.
import dynamic from "next/dynamic";
import { useLine } from "./kept";

const Bar = dynamic(() => import("@/components/line/LineBar").then((m) => m.LineBar), { ssr: false });
export function LineStrip({ who }: { who: number }) {
  const s = useLine(who);
  return s.kept ? <Bar kept={s.kept} lost={s.lost} shown={s.shown} /> : null;
}
