import type { Metadata } from "next";
import { headers } from "next/headers";
import { SHELL_HEADER } from "@/lib/pocket/names";
import { PocketApp } from "./PocketApp";
import { SavedShows } from "./SavedShows";

export const metadata: Metadata = { title: "Saved on this phone", robots: { index: false } };

/**
 * Two things. Opened by a person: the shows saved on this phone. Fetched by the service worker (src/lib/pocket/worker.ts): the page
 * that stands in for any page that cannot be loaded, which reads the address it was opened at and draws it from the saved copy.
 */
export default async function PocketPage() {
  if ((await headers()).has(SHELL_HEADER)) return <PocketApp />;
  return (
    <div className="page">
      <h1 className="type-display text-heading md:text-4xl">Saved on this phone</h1>
      <p className="mt-2 mb-6 max-w-2xl text-muted md:text-lg">
        Open a show that is on, or starts within a week, and every case, the floor map and your walk are kept here. They open without signal.
      </p>
      <SavedShows manage />
    </div>
  );
}
