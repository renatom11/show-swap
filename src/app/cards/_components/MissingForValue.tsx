import Link from "@/components/Link";
import type { NoValue } from "@/lib/data";
import { TryPriceAgain } from "@/components/TryPriceAgain";

/** No price at a source that was asked is an answer. A source that did not answer is none, and somebody across the table would use it as one. */
export const LOOKED = { none: "No price found, nothing to add", waiting: "No answer from the price sites yet", nobody: "No price site for this card" };

/** For a card without a value: one tap to the field that is empty, or that there is nothing for them to do. */
export function MissingForValue({ id, name, gap, looked = "none" }: Pick<NoValue, "id" | "name" | "gap" | "looked">) {
  if (!gap && looked === "waiting") return <div className="text-sm text-muted" data-try-again><span>{LOOKED.waiting}.</span><TryPriceAgain cardId={id} /></div>;
  if (!gap) return <span className="text-sm text-muted">{LOOKED[looked]}</span>;
  return <Link href={`/cards/${id}?fill=${gap.fill}#fill`} prefetch={false} className="inline-flex min-h-11 items-center text-sm font-bold text-ink underline decoration-2 underline-offset-4">{gap.words}<span className="sr-only">: {name}</span></Link>;
}
