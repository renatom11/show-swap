import Link from "@/components/Link";
import { cx } from "@/components/cx";
import { allOf, leftOut } from "@/lib/search/correct";
import { kindAsked } from "@/lib/search/spoken";
import { properLabel } from "@/lib/search/label";

export interface InsteadProps {
  /** What was typed. */
  q: string;
  /** What is shown for it (Meant.q). */
  meant: string;
  /** The way back: the same page searching for exactly what was typed, or what to do on a phone. */
  back: string | (() => void);
  /** Only the names in it were understood (src/lib/search/named.ts). */
  named?: boolean;
  /** The same card is here, only not in that grade: otherGrades in @/lib/search/worth. */
  grades?: string;
  /** Where it was looked for: more of theirs can lie at home. */
  where?: string;
  className?: string;
}
export const ONLY_NAMED = " The other words were not used.";
/** A guess always says that it is one. */
export function Instead({ q, meant, back, named, grades, where = "here", className }: InsteadProps) {
  const link = "inline-flex min-h-11 items-center font-bold underline underline-offset-4";
  const label = <>Only “{q}”</>;
  // "Kobe or LeBron", "soccer cards": all of it is understood.
  if (!named && !grades && allOf(q, meant)) return <p className={cx("leading-snug wrap-anywhere", className)} data-instead>Showing <b>{properLabel(meant)}</b>.</p>;
  const out = named ? "" : leftOut(q, meant);
  return (
    <p className={cx("flex flex-wrap items-center gap-x-3 leading-snug", className)} data-instead>
      {grades ? <b className="min-w-0 wrap-anywhere">{grades}</b> : <span className="min-w-0 wrap-anywhere">{out ? `No card ${where} with ${out}` : `Nothing for “${q}”${where === "here" ? "" : ` ${where}`}`}. Showing <b>{properLabel(meant)}</b>.{named && ONLY_NAMED}</span>}
      {typeof back === "string" ? <Link href={back} className={link}>{label}</Link> : <button type="button" onClick={back} className={link}>{label}</button>}
    </p>
  );
}

/** The name as typed is here, and this one too: "Isiah Thomas" beside "Isaiah Thomas". */
export function AlsoNamed({ near, to, saved, className }: { near: string; to: string | (() => void); /** A page of the copy on this phone: a plain link, which works without signal. */ saved?: boolean; className?: string }) {
  const link = "inline-flex min-h-11 items-center font-bold underline underline-offset-4";
  return (
    <p className={cx("flex flex-wrap items-center gap-x-2 leading-snug", className)} data-near>
      Also here: {typeof to === "string" && saved ? <a href={to} className={link}>{properLabel(near)}</a> : typeof to === "string" ? <Link href={to} className={link}>{properLabel(near)}</Link> : <button type="button" onClick={to} className={link}>{properLabel(near)}</button>}
    </p>
  );
}

/** "Hockey" finds the cards that say so, and these say nothing: the number would be wrong without a word about them. `cards`: all of one's own. */
export function KindUnsaid({ q, cards, className }: { q: string; cards: readonly { category: string }[] | number; className?: string }) {
  const kind = kindAsked(q), n = !kind ? 0 : typeof cards === "number" ? cards : cards.filter((c) => !c.category.trim()).length;
  return n > 0 && <p className={cx("leading-snug", className)} data-unsaid>{n === 1 ? "1 more of your cards does not say" : `${n.toLocaleString("en-US")} more of your cards do not say`} which sport or game {n === 1 ? "it is" : "they are"}. Search a name or a set for {n === 1 ? "that one" : "those"}.</p>;
}
