"use client";

import { SearchIcon } from "@/components/icons";

export const FIND_ID = "case-find";

/** Somebody stands at the table and asks for a card, or buys one: one tap to the search box of the case, wherever that is on the page. */
export function AskFor() {
  const go = () => {
    const box = document.getElementById(FIND_ID);
    if (!box) return;
    // The focus has to come in the tap itself, or a phone keeps its keyboard down.
    box.focus({ preventScroll: true });
    box.scrollIntoView({ block: "start" });
  };
  return (
    <button type="button" onClick={go} className="mb-4 flex min-h-12 w-full items-center gap-3 rounded-lg border-2 border-line-strong bg-surface px-3 text-left font-bold hover:border-ink">
      <SearchIcon className="size-5 shrink-0 text-muted" />
      <span className="min-w-0">“Do you have…?” <span className="font-normal text-muted">Find it, sell it, move it</span></span>
    </button>
  );
}
