"use client";
// "Across the table": one phone does the talking for two people who stand opposite each other. This part is all a page carries: it opens the
// screen (./Screen.tsx) over the page for every link to one of HASH, so that a list of links can hold one like any other and
// the phone's back button closes it. The screen and its phrases come in when somebody opens it.
import type { ComponentType } from "react";
import { CANT_TALK, STAFF_HASH } from "@/lib/across/cant-talk";
import type { AcrossCard, MyHold, Names } from "@/lib/across/card";
import type { Side } from "@/lib/across/talk";
import { AcrossIcon } from "../icons";
import { Late, useLate, useOver } from "../over";
import type { ScreenProps } from "./Screen";

const HASH: Record<ScreenProps["side"], string> = { visitor: "#across", vendor: "#ask-a-customer", staff: STAFF_HASH };
const sideOf = (hash: string | null) => (Object.keys(HASH) as ScreenProps["side"][]).find((s) => HASH[s] === hash) ?? null;
const load = () => import("@/components/across/Screen").then((m) => m.Screen as ComponentType<ScreenProps>);

export interface AcrossProps {
  slug: string;
  card?: AcrossCard | null;
  hold?: MyHold | null;
  /** Draws the line that opens it, for this side. Without it something else on the page has the link. */
  line?: Side;
  /** The saved copy of a show (src/app/pocket) brings everything along: it cannot fetch. */
  parts?: { Screen: ComponentType<ScreenProps>; names: () => Names };
}

export function Across({ slug, card = null, hold, line, parts }: AcrossProps) {
  const { at: side, close } = useOver(sideOf, Boolean(parts));
  const { got, lost } = useLate(side !== null && !parts, slug, load), Screen = parts?.Screen ?? got;
  return (
    <>
      {line && <AcrossLine side={line} />}
      {side && !Screen && <Late lost={lost} />}
      {side && Screen && <Screen side={side} card={card} hold={hold} names={parts?.names} onClose={close} />}
    </>
  );
}

/** The line on a card's page. */
export function AcrossLine({ side }: { side: Side }) {
  return (
    <p>
      <a href={HASH[side]} className="inline-flex min-h-11 items-center gap-2 leading-snug font-bold underline decoration-2 underline-offset-4" data-across-line>
        <AcrossIcon className="shrink-0 text-muted" />{side === "visitor" ? CANT_TALK : "Ask a customer on the screen"}
      </a>
    </p>
  );
}
