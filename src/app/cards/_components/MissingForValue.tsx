import Link from "@/components/Link";
import type { NoValue } from "@/lib/data";

/** For a card without a value: one tap to the field that is empty, or that there is nothing for them to do. */
export function MissingForValue({ id, name, gap }: Pick<NoValue, "id" | "name" | "gap">) {
  if (!gap) return <span className="text-sm text-muted">No price found, nothing to add</span>;
  return <Link href={`/cards/${id}?fill=${gap.fill}#fill`} prefetch={false} className="inline-flex min-h-11 items-center text-sm font-bold text-ink underline decoration-2 underline-offset-4">{gap.words}<span className="sr-only">: {name}</span></Link>;
}
