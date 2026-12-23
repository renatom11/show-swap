"use client";
// The one answer at the top of a show, and "Not now". It asks again every other minute while the page is looked at, and when somebody
// comes back to it. Without signal it falls back to the route saved on the phone.
import Link from "@/components/Link";
import { useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import type { WhatNowView } from "@/app/_lib/whatNow";
import { poll } from "@/lib/poll";
import { readMine } from "@/components/pocket/store";
import { cx } from "@/components/cx";
import { Button } from "@/components/ui";
import { buttonClass } from "@/components/ui/Button";
import { passAction, passPlainAction } from "./whatNowActions";

/** Each answer reads the whole room for this person, so a page that lies open does not ask more often. */
const EVERY_MS = 120_000;
/** Coming back sooner than this shows what was there. */
const STALE_MS = 20_000;
const TIMEOUT_MS = 10_000;
const RUNNERS_UP = 2;
const BOX = "on-surface mt-5 max-w-2xl rounded-xl bg-surface p-4 md:p-5";

interface Props { showId: number; slug: string; who: number | null; view: WhatNowView }

export function WhatNow({ showId, slug, who, view }: Props) {
  const [latest, setLatest] = useState({ from: view, view });
  /** Put off here, whether or not the server has heard yet. */
  const [gone, setGone] = useState<readonly string[]>([]);
  const [offline, setOffline] = useState(false);
  const [forgetful, setForgetful] = useState(false);
  const [, start] = useTransition();
  const answer = useRef<HTMLParagraphElement>(null);
  // A page that was drawn again knows more than what was fetched before it.
  const now = latest.from === view ? latest.view : view;

  useEffect(() => {
    let busy = false, alive = true;
    const ask = async () => {
      if (busy || document.visibilityState !== "visible") return false;
      busy = true;
      try {
        const res = await fetch(`/api/what-now/${slug}`, { cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });
        if (!res.ok) throw new Error(String(res.status));
        const next = (await res.json()) as WhatNowView & { who: number | null };
        if (!alive) return true;
        setOffline(false);
        // Somebody else signed in from another tab: this page is not about them.
        if (next.who === who) setLatest({ from: view, view: next });
        return true;
      } catch {
        if (alive) setOffline(!navigator.onLine);
        return false;
      } finally {
        busy = false;
      }
    };
    const lost = () => setOffline(true);
    const online = () => void ask();
    const end = poll(ask, EVERY_MS, { fresh: STALE_MS });
    window.addEventListener("offline", lost);
    window.addEventListener("online", online);
    return () => {
      alive = false;
      end();
      window.removeEventListener("offline", lost);
      window.removeEventListener("online", online);
    };
  }, [slug, who, view]);

  const submit = (e: FormEvent<HTMLFormElement>, dropped: string | null) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    if (dropped) setGone((g) => [...g, dropped]);
    // The same button is still there, with something else above it to read.
    answer.current?.focus({ preventScroll: true });
    start(async () => {
      const next = await passAction(showId, form).catch(() => null);
      setForgetful(next === null);
      if (!next) return void (dropped === null && setGone([]));
      setLatest({ from: view, view: next });
      setGone((g) => (dropped ? g.filter((k) => k !== dropped) : []));
    });
  };

  if (offline) return <SavedNext slug={slug} />;
  const [first, ...others] = now.items.filter((i) => !gone.includes(i.key));
  if (!first && !now.passed && !gone.length) return null;
  return (
    <section aria-labelledby="what-now" className={BOX} data-what-now>
      <h2 id="what-now" className="text-sm font-bold text-muted">What now?</h2>
      <p ref={answer} tabIndex={-1} className="mt-1 text-xl leading-snug font-bold text-pretty outline-none wrap-anywhere md:text-2xl">
        {first ? first.text : "That is everything for now."}
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1">
        {first && <Button href={first.href} size="lg" className="flex-1 basis-48 px-4! sm:flex-none sm:px-6!">{first.action}</Button>}
        {who !== null && (first ? (
          <form action={passPlainAction.bind(null, showId)} onSubmit={(e) => submit(e, first.key)}>
            <input type="hidden" name="key" value={first.key} />
            <input type="hidden" name="level" value={first.level} />
            <button type="submit" className={cx(buttonClass({ variant: "ghost", size: "lg" }), "px-3!")}>Not now</button>
          </form>
        ) : (
          <form action={passPlainAction.bind(null, showId)} onSubmit={(e) => submit(e, null)}>
            <input type="hidden" name="back" value="1" />
            <button type="submit" className={buttonClass({ variant: "secondary", size: "lg" })}>Show what I put off</button>
          </form>
        ))}
      </div>
      {forgetful && <p role="status" className="mt-2 text-sm text-muted">We could not save that, so it may come back when you open the page again.</p>}
      {/* One next step in sight. What comes after it is one tap away. */}
      {who !== null && others.length > 0 && (
        <details className="mt-2 border-t border-line">
          <summary className="flex min-h-11 cursor-pointer items-center font-bold underline decoration-line-strong decoration-2 underline-offset-4">What comes after that</summary>
          <ul>
            {others.slice(0, RUNNERS_UP).map((i) => (
              <li key={i.key}>
                <Link href={i.href} className="flex min-h-11 items-center py-1.5 leading-snug underline decoration-line-strong decoration-2 underline-offset-4 wrap-anywhere hover:decoration-ink">{i.short}</Link>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

/** Without signal: the next booth of the route on this phone. The link is a full page load, which the saved copy answers. */
function SavedNext({ slug }: { slug: string }) {
  const [next, setNext] = useState<{ vendor_name: string; booth: string } | null>(null);
  useEffect(() => {
    let alive = true;
    void readMine(slug).then((mine) => { if (alive) setNext(mine?.stops[0] ?? null); });
    return () => { alive = false; };
  }, [slug]);
  return (
    <section aria-labelledby="what-now" className={BOX} data-what-now="saved" role="status">
      <h2 id="what-now" className="text-sm font-bold text-muted">What now?</h2>
      <p className="mt-1 text-xl leading-snug font-bold wrap-anywhere">
        {next ? `No signal. The next booth on your saved walk is ${next.booth ? `${next.booth}, ${next.vendor_name}` : next.vendor_name}.` : "No signal, so we cannot say what is next. This comes back by itself."}
      </p>
      {next && <p className="mt-4"><a href={`/shows/${slug}/walk?saved=1`} className={buttonClass({ size: "lg" })}>Open your saved walk</a></p>}
    </section>
  );
}
