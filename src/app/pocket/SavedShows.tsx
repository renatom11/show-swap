"use client";

import { useEffect, useState } from "react";
import { forgetShows, savedShows } from "@/components/pocket/store";
import { formatDateRange, plural } from "@/components/format";
import { Button, EmptyState } from "@/components/ui";
import { agoText } from "@/lib/pocket/find";

type Saved = Awaited<ReturnType<typeof savedShows>>;

/** The shows on this phone. Ordinary links, so the service worker gets to answer them. */
export function SavedShows({ manage }: { manage?: boolean }) {
  const [shows, setShows] = useState<{ list: Saved; now: number } | null>(null);
  useEffect(() => {
    savedShows().catch(() => []).then((list) => setShows({ list, now: Date.now() }));
  }, []);
  if (!shows) return <p className="text-muted">Looking on this phone…</p>;
  if (!shows.list.length) {
    return (
      <EmptyState title="No shows saved on this phone" action={manage && <Button href="/shows">Browse shows</Button>}>
        A show is saved by itself when you open it while it is on, or in the week before. It needs signal once.
      </EmptyState>
    );
  }
  return (
    <>
      <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
        {shows.list.map(({ show, savedAt, cards }) => (
          <li key={show.slug}>
            <a href={`/shows/${show.slug}`} className="flex min-h-16 flex-wrap items-center justify-between gap-x-4 px-4 py-3 hover:bg-sunken">
              <span className="min-w-0">
                <span className="type-title block text-lg">{show.name}</span>
                <span className="block text-sm text-muted">{formatDateRange(show.starts_on, show.ends_on)} · {plural(cards, "card")}</span>
              </span>
              <span className="text-sm">Saved {agoText(shows.now - savedAt)}</span>
            </a>
          </li>
        ))}
      </ul>
      {manage && (
        <Button variant="ghost" className="mt-4 -ml-5" onClick={() => void forgetShows().then(() => setShows({ list: [], now: 0 }))}>
          Take them off this phone
        </Button>
      )}
    </>
  );
}
