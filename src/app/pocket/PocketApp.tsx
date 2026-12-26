"use client";
// The page that opens when a page cannot: it draws the address it was opened at from the copy on this phone.
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Logo } from "@/components/Logo";
import { Button, EmptyState } from "@/components/ui";
import { onSaved, readMine, readShow, savedShows, syncMine, syncShow, type Copy } from "@/components/pocket/store";
import { agoText, kindInPocket } from "@/lib/pocket/find";
import { SIGNAL, TAPPED } from "@/components/signal/names";
import { onTicksSent, useTicks } from "@/components/walk/ticks";
import { withTicks } from "@/lib/pocket/ticks";
import { KindPage } from "@/components/kids/KindList";
import type { PocketMine } from "@/lib/pocket/format";
import { POCKET_PATH, liveUrl } from "@/lib/pocket/names";
import { isQuiet } from "@/lib/poll";
import { ourAnswer } from "@/components/answer";
import { Across } from "@/components/across/Across";
import { PARTS } from "@/components/across/pocket";
import { SAY_PARTS } from "@/components/say/pocket";
import { Say } from "@/components/say/Say";
import { WordLine } from "@/components/word/WordLine";
import { showPhase } from "@/lib/format";
import { onlyThose } from "@/lib/word";
import { sayCard } from "@/lib/say/card";
import { BeforeRound } from "@/components/before/BeforeRound";
import { readBefore } from "@/components/before/kept";
import { keptHunt } from "@/components/kids/kept";
import { KidsHunt } from "@/components/kids/KidsHunt";
import { KeptTable } from "@/components/trade-night/KeptTable";
import { keptTable } from "@/components/trade-night/kept";
import { NotebookView } from "./ToldView";
import { CopiesView } from "./CopiesView";
import { OWN_PAGES, OwnView } from "./OwnView";
import { SavedShows } from "./SavedShows";
import { SellView } from "./SellView";
import { CardView, DigView, MapView, ScanView, ShowView, VendorView, WalkView, WayView, type ViewProps } from "./views";

const RETRY_MS = 20_000;
/** For a page that has no show to bring up to date. */
const reached = async () => { try { return await ourAnswer(await fetch("/shows/-/live?of=tap", { cache: "no-store", signal: AbortSignal.timeout(8000) }), "tap") !== null; } catch { return false; } };
const moved = "pocket:moved";

function subscribe(listener: () => void) {
  window.addEventListener("popstate", listener);
  window.addEventListener(moved, listener);
  return () => {
    window.removeEventListener("popstate", listener);
    window.removeEventListener(moved, listener);
  };
}
/** "" while the page is being put together: the server does not know at which address it will be shown. */
const useAddress = () => useSyncExternalStore(subscribe, () => location.pathname + location.search, () => "");

function go(href: string, replace = false) {
  history[replace ? "replaceState" : "pushState"](null, "", href);
  window.dispatchEvent(new Event(moved));
  if (!replace) scrollTo(0, 0);
}

/** The card on the page, for the screen that two people share. */
function acrossCard({ show }: Copy, id: number) {
  const card = show.cards.find((c) => c.show_card_id === id);
  return card ? { ...card, image_url: "" } : null;
}

/** The copy cannot know whether the table still keeps it. That they asked for it is true either way. */
const myHold = (mine: PocketMine | null, id: number) => (mine?.holds.some((h) => h.show_card_id === id) ? { confirmed: false } : null);

/** The same for "What do I say?". */
function said({ show }: Copy, mine: PocketMine | null, id: number) {
  const card = show.cards.find((c) => c.show_card_id === id), hold = mine?.holds.find((h) => h.show_card_id === id);
  return card ? sayCard(card, { hold: hold?.confirmed ? "yes" : hold ? "asked" : undefined, lot: card.lot }) : null;
}

export function PocketApp() {
  const address = useAddress();
  const [slug, setSlug] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<{ slug: string; copy: Copy | null; mine: PocketMine | null } | null>(null);
  const [now, setNow] = useState(0);
  /** The server answered since this page opened. */
  const [signal, setSignal] = useState(false);
  const [from, setFrom] = useState<string | null>(null);

  const url = new URL(address || "/", "http://x");
  const path = POCKET_PATH.exec(url.pathname);
  const inPath = path?.[1] ?? null;
  const today = url.pathname === "/today";

  // Which show: the one in the address, or for the installed app's start page the one that is on.
  useEffect(() => {
    if (!address) return;
    let alive = true;
    void (today ? savedShows().then((s) => s[0]?.show.slug ?? "") : Promise.resolve(inPath ?? "")).then((s) => { if (alive) setSlug(s); });
    return () => { alive = false; };
  }, [address, inPath, today]);

  const load = useCallback(async (s: string) => {
    const [copy, mine] = s ? await Promise.all([readShow(s), readMine(s)]) : [null, null];
    setLoaded({ slug: s, copy, mine });
    setNow(Date.now());
  }, []);
  useEffect(() => {
    if (slug === null) return;
    void Promise.resolve().then(() => load(slug));
    const again = async () => { if (document.visibilityState === "visible" && !isQuiet()) setSignal(await (slug ? syncShow(slug) : reached())); };
    void again();
    const stop = onSaved(() => void load(slug));
    const tick = setInterval(() => setNow(Date.now()), RETRY_MS);
    const retry = setInterval(again, RETRY_MS);
    const online = () => void again();
    const heard = () => setSignal(true);
    window.addEventListener("online", online);
    window.addEventListener(SIGNAL, heard);
    return () => {
      window.removeEventListener(SIGNAL, heard);
      stop();
      clearInterval(tick);
      clearInterval(retry);
      window.removeEventListener("online", online);
    };
  }, [slug, load]);

  // Taps that the copy can answer stay in the copy, so nobody waits for a dead network at every step. All others are full page
  // loads: this page was made for nobody in particular, and must not hang around under a live one.
  const copy = loaded && loaded.slug === slug ? loaded.copy : null;
  const here = copy ? `/shows/${loaded!.slug}` : null;
  useEffect(() => {
    const click = (e: MouseEvent) => {
      const a = e.target instanceof Element ? e.target.closest("a") : null;
      if (!a?.href || a.target || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const to = new URL(a.href);
      if (to.origin !== location.origin || (to.hash && to.pathname === location.pathname)) return;
      e.preventDefault();
      e.stopPropagation();
      if (here && !a.dataset.live && POCKET_PATH.exec(to.pathname)?.[1] === here.slice(7)) go(to.pathname + to.search);
      else location.assign(a.href);
    };
    document.addEventListener("click", click, true);
    return () => document.removeEventListener("click", click, true);
  }, [here]);

  // What was ticked since the walk was saved.
  const owner = copy ? loaded!.mine?.owner ?? 0 : 0, { ticks, trouble } = useTicks(owner, here ?? "");
  const mine = useMemo(() => (copy && loaded!.mine ? withTicks(loaded!.mine, copy.show.map, ticks) : null), [copy, loaded, ticks]);
  useEffect(() => {
    if (!owner || !slug) return;
    // A hold that arrived just before the signal went is in the copy as soon as there is signal.
    const mineNow = () => void syncMine(slug, owner), quit = onTicksSent(mineNow);
    window.addEventListener(TAPPED, mineNow);
    return () => { quit(); window.removeEventListener(TAPPED, mineNow); };
  }, [owner, slug]);

  const title = copy ? `${copy.show.show.name} (saved copy)` : "No signal";
  useEffect(() => { document.title = `${title} | ShowSwap`; }, [title]);

  if (!address || slug === null || loaded?.slug !== slug) {
    return <div className="page"><Logo className="text-xl" /><p className="mt-6 text-muted">Opening the copy on this phone…</p></div>;
  }

  const live = liveUrl(url), toLive = <Button size="sm" className="min-h-11!" onClick={() => location.replace(live)}>Open the live page</Button>;
  if (!copy || !(path || today)) {
    const table = keptTable(url.pathname);
    if (table) return <div className="page"><Logo className="text-xl" /><KeptTable t={table} /></div>;
    const hunting = path?.[2] === "kids" ? path[1] : "";
    if (hunting && keptHunt(hunting)) return <div className="page max-w-2xl!"><KidsHunt slug={hunting} show="" welcome={[]} saved /></div>;
    const early = /^\/my-shows\/([^/]+)\/before$/.exec(url.pathname)?.[1];
    if (early && readBefore(early, null)) {
      return (
        <div className="page max-w-5xl!">
          <Logo className="text-xl" />
          <p className="mt-3 rounded-lg bg-sunken px-4 py-2.5 font-semibold" role="status">{signal ? <><b>You have signal again.</b> This is still the round on your phone. {toLive}</> : "No signal. This is the round on your phone, and cards may have sold since."}</p>
          <h1 className="type-display mt-5 mb-4 text-heading md:text-4xl">Before the doors</h1>
          <BeforeRound slug={early} view={null} />
        </div>
      );
    }
    if (OWN_PAGES.has(url.pathname)) return <OwnView page={url.pathname} live={signal && toLive} />;
    return (
      <div className="page">
        <Logo className="text-xl" />
        <EmptyState className="mt-6 mb-8" title={signal ? "You have signal again" : "No signal"} action={signal ? toLive : <Button onClick={() => location.reload()}>Try again</Button>}>
          {signal ? "You can open the page now." : path ? "This show is not saved on this phone yet. Open it once with signal and it is." : /^\/shows\/[^/]+\/sell\/box$/.test(url.pathname) ? "Finding the tables for your box needs it once. Your answers are kept, so try again in a moment. There is no hurry, and nobody has to sell today." : `This page needs a connection.${url.pathname.startsWith("/inbox") ? " Messages are never kept on this phone." : ""}${url.pathname.startsWith("/my-shows/") ? " Anything you ticked on a packing list is still on this phone and is sent when you open the list with signal." : ""}`}
        </EmptyState>
        <h2 className="type-title mb-3 text-xl">On this phone</h2>
        <SavedShows />
      </div>
    );
  }

  // The walk is as old as they last saw it. The rest of the page is the show.
  const savedAt = (/^(walk|together)\b/.test(path?.[2] ?? "") && mine?.savedAt) || copy.savedAt;
  const props: ViewProps = { copy: copy.show, mine, base: here!, query: new URL(live, url).searchParams, from: from ?? (mine?.start?.kind === "booth" ? mine.start.label : null), setFrom, go };
  const [kind, id, part] = (path?.[2] ?? "").split("/");
  return (
    <>
      <div className="sticky top-(--notes-h,0px) z-40 border-b border-line bg-surface" data-pocket-bar>
        <div className="page-x flex min-h-15 flex-wrap items-center justify-between gap-x-5 gap-y-1 py-2">
          <a href={here!} className="flex min-h-11 items-center text-xl" aria-label="The whole show"><Logo /></a>
          <p className="min-w-0 flex-1 basis-52 text-sm leading-snug" role="status">
            {signal
              ? <><b>You have signal again.</b> This is still the copy on your phone, updated {agoText(now - savedAt)}.</>
              : <><b>No signal. Saved {agoText(now - savedAt)}.</b> Cards may have sold since.</>}
          </p>
          {signal && <a href={live} data-live="1" className="inline-flex min-h-11 items-center rounded-lg bg-primary px-4 font-bold text-on-primary">Open the live page</a>}
        </div>
      </div>
      <WordLine of={loaded!.slug} first={onlyThose(copy.show.word, (w) => w.until > now)} saved />
      {kind === "map" ? <MapView {...props} />
        : kind === "way" ? <WayView {...props} />
        : kind === "kids" && props.query.get("tables") ? <div className="page max-w-2xl!"><KindPage slug={path![1]} tables={kindInPocket(copy.show)} /></div>
        : kind === "scan" ? <ScanView {...props} />
        : kind === "walk" || kind === "together" ? <WalkView {...props} unsent={ticks.filter((t) => t.unsent).length} last={ticks.findLast((t) => t.say !== "next")} trouble={trouble} now={now} />
        : kind === "told" ? <NotebookView {...props} />
        : kind === "kids" ? <div className="page max-w-2xl!"><KidsHunt slug={path![1]} show={copy.show.show.name} welcome={kindInPocket(copy.show)} /></div>
        : kind === "sell" ? <SellView {...props} />
        : kind === "dig" ? <DigView {...props} id={Number(id)} />
        : kind === "vendors" ? <VendorView {...props} id={Number(id)} />
        : kind === "cards" && part === "copies" ? <CopiesView key={id} {...props} id={Number(id)} now={now} />
        : kind === "cards" ? <CardView {...props} id={Number(id)} />
        : <ShowView {...props} />}
      <Say slug={loaded!.slug} parts={SAY_PARTS} live={showPhase(copy.show.show) === "live"} card={said(copy, mine, kind === "cards" ? Number(id) : 0)} />
      <Across slug={loaded!.slug} parts={PARTS} card={acrossCard(copy, kind === "cards" ? Number(id) : 0)} hold={myHold(mine, kind === "cards" ? Number(id) : 0)} />
    </>
  );
}
