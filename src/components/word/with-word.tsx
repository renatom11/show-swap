// Around the pages that visitors open: each brings the organizer's word with it (./WordLine), because the layouts, which show it, stay as they
// are when the next page is opened with a tap. It asks the phone for nothing, and reads no row while no word stands (src/lib/data/word.ts).
import type { JSX, ReactNode } from "react";
import { getCurrentUser } from "@/lib/auth";
import { anyWord, wordAt, wordFor } from "@/lib/data";
import { HearWord } from "./WordLine";

type Drawn<P extends unknown[]> = (...props: P) => ReactNode | Promise<ReactNode>;
/** `own`: it is a page of the show in its address. What a vendor opens behind the table has a show in it too (/my-shows/…), and none of that show's lines around it. */
export function withWord<P extends unknown[]>(Page: Drawn<P>, own = true) {
  return async function PageWithWord(...props: P): Promise<JSX.Element> {
    const page = await Page(...props), slug = own && (await (props[0] as { params?: Promise<{ slug?: string }> } | undefined)?.params)?.slug;
    if (slug) return <>{page}<HearWord of={slug} word={wordAt(slug)} /></>;
    const user = anyWord() ? await getCurrentUser() : null;
    return <>{page}<HearWord of={null} word={user && wordFor(user.id)} /></>;
  };
}
/** For My case and everything behind the table: the word of the show where this person has it, or helps. */
export const withWordAlong = <P extends unknown[]>(Page: Drawn<P>) => withWord(Page, false);
