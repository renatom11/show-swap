"use client";
// "What do I say?": the missing half of "Ask the vendor for their price". This part is all a page carries; the sentences and the practice
// round are fetched, because few people need them.
import { useEffect, type ComponentType } from "react";
import type { SayCard } from "@/lib/say/card";
import { cx } from "../cx";
import { Late, useLate, useOver } from "../over";
import type { CoachProps } from "./Coach";

const read = (hash: string | null) => (hash === "#say" ? "say" : null);
const load = () => import("@/components/say/Coach").then((m) => m.Coach as ComponentType<CoachProps>);
const SOON_MS = 1500;

export interface SayProps {
  slug: string;
  /** The card and the table. Null: at any table. */
  card?: SayCard | null;
  /** The show is on. */
  live: boolean;
  /** The line is in sight: fetched a moment after the page, so that it is there when the hall has no signal. */
  soon?: boolean;
  /** The saved copy of a show (src/app/pocket) brings everything along: it cannot fetch. */
  parts?: { Coach: ComponentType<CoachProps>; Practice: CoachProps["practice"] };
}
export function Say({ slug, card = null, live, soon, parts }: SayProps) {
  const { at, close } = useOver(read, Boolean(parts));
  const { got, lost } = useLate(at !== null && !parts, slug, load), Coach = parts?.Coach ?? got;
  useEffect(() => {
    if (!soon) return;
    const t = setTimeout(() => load().catch(() => {}), SOON_MS);
    return () => clearTimeout(t);
  }, [soon]);
  if (!at) return null;
  return Coach ? <Coach card={card} live={live} slug={slug} practice={parts?.Practice} onClose={close} /> : <Late lost={lost} />;
}

export function SayLink({ className }: { className?: string }) {
  return <a href="#say" className={cx("inline-flex min-h-11 items-center text-base font-bold underline decoration-2 underline-offset-4", className)} data-say-link>What do I say?</a>;
}
