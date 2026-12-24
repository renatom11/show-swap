"use client";

import { flushSync } from "react-dom";
import { SearchIcon } from "@/components/icons";

export const FIND_ID = "case-find";
/** Which of the two questions the search field of the case answers. */
export type Asks = "have" | "buy";
const ASKS = "case:asks";
export const askCase = (asks: Asks) => dispatchEvent(new CustomEvent(ASKS, { detail: asks }));
export function onAskCase(f: (asks: Asks) => void): () => void {
  const heard = (e: Event) => flushSync(() => f((e as CustomEvent<Asks>).detail));
  addEventListener(ASKS, heard);
  return () => removeEventListener(ASKS, heard);
}
/** So that the page opens again where it was, also after a reload in the middle of a stack. */
export function noteAsks(asks: Asks) {
  const at = new URL(location.href);
  if (asks === "buy") at.searchParams.set("offer", ""); else at.searchParams.delete("offer");
  history.replaceState(null, "", at);
}

/** Somebody stands at the table and asks for a card, or holds one out: one tap to the search field of the case, wherever that is on the page. */
export function AskFor({ have = true, buy }: { /** Not before the show: there is no hall to ask yet. */ have?: boolean; buy: boolean }) {
  const go = (asks: Asks) => {
    askCase(asks);
    const box = document.getElementById(FIND_ID);
    if (!box) return;
    // The focus has to come in the tap itself, or a phone keeps its keyboard down.
    box.focus({ preventScroll: true });
    box.scrollIntoView({ block: "start" });
  };
  const look = "flex min-h-12 min-w-0 flex-1 basis-60 items-center gap-3 rounded-lg border-2 border-line-strong bg-surface px-3 py-1 text-left leading-snug font-bold hover:border-ink";
  return (
    <div className="mb-4 flex flex-wrap gap-2">
      {have && <button type="button" onClick={() => go("have")} className={look}>
        <SearchIcon className="size-5 shrink-0 text-muted" />
        <span className="min-w-0">“Do you have…?” <span className="font-normal text-muted">Find it, sell it, move it</span></span>
      </button>}
      {buy && <button type="button" onClick={() => go("buy")} className={look}>
        <SearchIcon className="size-5 shrink-0 text-muted" />
        <span className="min-w-0">“Want to buy it?” <span className="font-normal text-muted">Who looks for it, who has it</span></span>
      </button>}
    </div>
  );
}
