"use client";
// "Who here would buy this?" without signal: the last round this phone saw, for the person who is signed in on it.
import { useMemo } from "react";
import { SellRound } from "@/components/sell/SellRound";
import { readSell } from "@/components/sell/kept";
import { EmptyState } from "@/components/ui";
import type { PocketMine, PocketShow } from "@/lib/pocket/format";

export function SellView({ copy, mine, base }: { copy: PocketShow; mine: PocketMine | null; base: string }) {
  const who = mine?.owner ?? 0, slug = copy.show.slug, kept = useMemo(() => (who ? readSell(who, slug) : null), [who, slug]);
  return (
    <div className="page max-w-5xl!">
      <p className="mb-1"><a href={base} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">The whole show</a></p>
      <h1 className="type-display text-3xl md:text-4xl">Who here would buy this?</h1>
      <div className="mt-4">
        {kept ? <SellRound who={who} slug={slug} plan={null} map={copy.map} acts={null}><p className="text-muted">Show the cards and tick what sold as usual. Adding cards and asking a table first need signal.</p></SellRound>
          : <EmptyState title="Your round is not on this phone">Open this page once with signal, and the tables and your cards are here without it.</EmptyState>}
      </div>
    </div>
  );
}
