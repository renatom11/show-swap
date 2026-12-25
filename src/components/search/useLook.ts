"use client";

import { useState } from "react";
import type { NamedCard } from "@/lib/search/correct";
import { lookIn } from "@/lib/search/look";
import { useWords } from "./useWords";

/**
 * A search box over cards that are already on the phone, with the same rules as the search at a show. `meant` is set when nothing is
 * spelled as typed and something else is shown: say so with <Instead back={only} />. `exactly`: they went back to what they typed.
 */
export function useLook<T extends NamedCard>(items: readonly T[], textOf: (item: T) => string, q: string, noteOf?: (item: T) => string | undefined): { found: T[]; noted?: ReadonlySet<T>; meant: string; surname?: string; only: () => void; exactly: boolean } {
  const [literal, setLiteral] = useState("");
  const { found, meant, nothing, noted, surname } = lookIn(items, textOf, q, q !== literal, noteOf);
  // Draws this again when the words are there.
  useWords(q, nothing);
  return { found, noted, meant, surname, only: () => setLiteral(q), exactly: q !== "" && q === literal };
}
