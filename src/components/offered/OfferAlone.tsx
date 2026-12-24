"use client";
// An empty case on a show day: somebody can still hold a card out, and it becomes the first one in it.
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, Input } from "@/components/ui";
import { OfferHere } from "./OfferHere";

const FIELD = "offer-find";
export function OfferAlone({ slug, who, table, skip, first }: { slug: string; who: number; table: number; skip: readonly number[]; first: string }) {
  const [query, setQuery] = useState(first), [bought, setBought] = useState(false), router = useRouter();
  return (
    <section aria-labelledby="offer" className="mt-8">
      <h2 id="offer" className="type-title text-xl">“Want to buy it?”</h2>
      <p className="mb-2 text-muted">Somebody holds a card out: see how many people look for it and which tables have one.</p>
      <Input id={FIELD} type="search" label="Which card is it?" value={query} onChange={(e) => setQuery(e.target.value)} autoComplete="off" autoCapitalize="none" autoCorrect="off" enterKeyHint="search" />
      <OfferHere slug={slug} who={who} table={table} skip={skip} query={query} setQuery={setQuery} field={FIELD} onBought={() => setBought(true)} />
      {bought && <Button variant="secondary" className="mt-4" onClick={() => router.refresh()}>Show my case</Button>}
    </section>
  );
}
