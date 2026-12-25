"use client";

import { useEffect } from "react";
import { carryOver } from "./wire";

const KEY = "showswap:reloaded", AGAIN_MS = 30_000;
/** The signal went while a page was coming in, or its scripts belong to a version of the site from before. The next full load is right. */
const halfway = (e: unknown) => !(e instanceof Error && "digest" in e) && /fetch|network|load|chunk|connection|server action|stream/i.test(String(e));

/** Instead of the framework's "This page couldn't load". Loads the page anew by itself once: without signal the saved copy opens then. */
export function Broken({ error }: { error: unknown }) {
  useEffect(() => {
    console.error(error);
    if (!halfway(error)) return;
    try {
      if (Date.now() - Number(sessionStorage.getItem(KEY)) < AGAIN_MS) return;
      sessionStorage.setItem(KEY, String(Date.now()));
    } catch { return; } // it could go round and round
    carryOver();
    location.reload();
  }, [error]);
  return (
    <div className="page-narrow">
      <h1 className="type-display text-heading">This page did not open</h1>
      <p className="mt-3 mb-6 text-lg">The signal may have gone, or something went wrong on our side. If you had just sent something, look on the page whether it is there before you send it again.</p>
      <p className="flex flex-wrap gap-3">
        <button type="button" onClick={() => location.reload()} className="inline-flex min-h-12 items-center justify-center rounded-lg bg-primary px-5 font-bold text-on-primary hover:bg-primary-hover">Open it again</button>
        {/* A full load on purpose: whatever broke is gone with this page. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/" className="inline-flex min-h-12 items-center px-3 font-bold underline decoration-2 underline-offset-4">ShowSwap’s first page</a>
      </p>
    </div>
  );
}
