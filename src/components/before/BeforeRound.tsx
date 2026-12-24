"use client";
// The round before the doors open. The live page and the copy on the phone both draw this; without signal there is no `send`.
import { useEffect, useMemo, useRef, useState } from "react";
import { WalkMap } from "@/app/shows/[slug]/walk/WalkMap";
import { BoothTag } from "@/components/BoothTag";
import { cx } from "@/components/cx";
import { plural } from "@/components/format";
import { MarketValue } from "@/components/MarketValue";
import { endsAt } from "@/components/table/time";
import { Badge, Button, EmptyState, Notice } from "@/components/ui";
import { BUDGETS, LABEL, USUAL, type BeforeCard, type BeforeTable, type BeforeView } from "@/lib/before/round";
import { readBefore, writeBefore, type KeptBefore } from "./kept";

export type SendTicks = (ticks: { id: number; been: boolean }[]) => Promise<{ been?: number[]; error?: string }>;
const MINUTE = 60_000, RETRY_MS = 20_000;
/** The first table takes about this long to get to and talk at. Somebody who ticks it off set out that much earlier. */
const FIRST = 5 * MINUTE;
const LINK = "font-bold underline decoration-2 underline-offset-4";

/** `view`: made for this page just now. Null: there is no signal, and the one on this phone is used. */
export function BeforeRound({ slug, view: fresh, served, send }: { slug: string; view: BeforeView | null; /** The server's clock when it made the page. */ served?: number; send?: SendTicks }) {
  const [k, setK] = useState<KeptBefore | null>(() => (fresh ? { view: fresh, skew: 0, budget: USUAL, started: null, ticks: [] } : null));
  const [now, setNow] = useState(fresh?.at ?? 0), [loaded, setLoaded] = useState(false), [offline, setOffline] = useState(false), [error, setError] = useState("");
  const busy = useRef(false);

  // What this phone knew already: how long they have, when they set out, and taps that were not sent.
  useEffect(() => {
    const kept = readBefore(slug, fresh?.who ?? null), same = kept && (!fresh || kept.view.until === fresh.until);
    const skew = fresh ? Math.min(Date.now() - (served ?? Date.now()), same ? kept.skew : Infinity) : kept?.skew ?? 0;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the phone's storage is only there after the page is
    if (fresh) setK({ view: fresh, skew, budget: same ? kept.budget : USUAL, started: same ? kept.started : null, ticks: same ? kept.ticks : [] });
    else setK(kept);
    setLoaded(true);
  }, [slug, fresh, served]);
  useEffect(() => { if (loaded && k) writeBefore(k); }, [loaded, k]);

  const example = k?.view.example ?? false, skew = k?.skew ?? 0;
  useEffect(() => {
    if (!loaded || example) return;
    const tick = () => setNow(Date.now() - skew);
    const first = setTimeout(tick, 0), every = setInterval(tick, 10_000);
    return () => { clearTimeout(first); clearInterval(every); };
  }, [loaded, example, skew]);
  const open = Boolean(k && loaded && !example && now >= k.view.until);
  // Closed by itself. Without signal the page says so where it is.
  useEffect(() => { if (open && send && navigator.onLine) location.replace(`/my-shows/${slug}?doors=open`); }, [open, send, slug]);

  const ticks = k?.ticks;
  useEffect(() => {
    if (!send || !loaded || !ticks?.length) return;
    let again: ReturnType<typeof setTimeout> | undefined;
    const go = async () => {
      if (busy.current) return;
      busy.current = true;
      try {
        const r = await send(ticks);
        setOffline(false);
        setError(r.error ?? "");
        setK((was) => was && { ...was, ticks: was.ticks.filter((t) => !ticks.includes(t)), view: r.been ? { ...was.view, been: r.been.flatMap((id) => named(was.view, id)) } : was.view });
      } catch {
        setOffline(true);
        again = setTimeout(() => void go(), RETRY_MS);
      } finally { busy.current = false; }
    };
    void go();
    const online = () => void go();
    window.addEventListener("online", online);
    return () => { clearTimeout(again); window.removeEventListener("online", online); };
  }, [send, loaded, ticks]);

  const been = useMemo(() => {
    const ids = new Map((k?.view.been ?? []).map((t) => [t.id, t]));
    for (const t of k?.ticks ?? []) if (t.been) for (const x of named(k!.view, t.id)) ids.set(t.id, x); else ids.delete(t.id);
    return ids;
  }, [k]);
  if (!k) return loaded ? <EmptyState title="Your round is not on this phone">Open this page once with signal, and it is here without it.</EmptyState> : <p className="text-muted">Opening the round on this phone…</p>;
  const { view, budget } = k;
  if (open) {
    return <EmptyState title="The doors are open" action={<Button href={`/my-shows/${slug}`} prefetch={false}>Go to my case</Button>}>The round before the doors is over. Have a good show.</EmptyState>;
  }
  const clock = (t: number) => endsAt(new Date(t).toISOString(), view.timezone);
  const back = Math.min((k.started ?? now) + budget * MINUTE, view.until), left = Math.floor((view.until - now) / MINUTE);
  const round = view.rounds.find((r) => r.budget === budget) ?? view.rounds[0], tables = new Map(view.tables.map((t) => [t.id, t]));
  const stops = round.stops.filter((s) => !been.has(s.id)), here = stops.flatMap((s) => tables.get(s.id) ?? []);
  const more = view.rounds.some((r) => r.budget > budget && r.stops.some((s) => !been.has(s.id)));
  const take = [...new Map(here.flatMap((t) => t.bring.map((c): [number, BeforeCard] => [c.id, c]))).values()];
  const tap = (id: number, yes: boolean) => setK({ ...k, started: yes ? k.started ?? now - FIRST : been.size > 1 ? k.started : null, ticks: [...k.ticks.filter((t) => t.id !== id), { id, been: yes }] });

  return (
    <div data-before>
      {offline && k.ticks.length > 0 && <Notice className="mb-4">No signal. What you tapped is on this phone and is sent when there is some.</Notice>}
      {error && <Notice tone="error" className="mb-4">{error}</Notice>}
      {view.tables.length === 0 ? (
        <EmptyState title={been.size ? "You have been to every table worth a walk" : "No table stands out for you right now"}>
          {been.size ? "Back to your own. Have a good show." : <>A table comes up here when it looks for a card you have, or has one that you or your customers look for. <a href={`/my-shows/${slug}/buy`} className={`${LINK} text-ink`}>Say what you buy</a>, and it works both ways.</>}
        </EmptyState>
      ) : (
        <>
          <div role="group" aria-label="How long can you leave your table?" className="flex flex-wrap gap-2">
            {BUDGETS.map((b) => (
              <button key={b} type="button" aria-pressed={b === budget} onClick={() => setK({ ...k, budget: b })}
                className={cx("min-h-11 flex-1 rounded-lg border-2 px-2 py-1.5 font-bold", b === budget ? "border-ink bg-ink text-bg" : "border-line-strong bg-surface hover:border-ink")}>{b} minutes</button>
            ))}
          </div>
          {here.length > 0 ? (
            <p className="type-title mt-4 text-2xl" aria-live="polite">{plural(here.length, "table")}{been.size > 0 && " to go"}. Back at yours by {clock(back)}.</p>
          ) : (
            <p className="type-title mt-4 text-2xl" aria-live="polite">That was the round. Back to your table.{more && <span className="mt-1 block text-base font-semibold">With more time there are other tables worth a visit.</span>}</p>
          )}
          {!example && left < budget && here.length > 0 && <p className="mt-1 font-bold">The doors open in {plural(Math.max(1, left), "minute")}. Start at the top.</p>}
          {here.length > 0 && <p className="mt-1 text-muted">{view.map ? "In walking order, with a few minutes at each." : "There is no map of this hall yet, so the walk is a guess."} Two of you? One goes and one stays, then swap: the ticks are shared.</p>}
          {take.length > 0 && (
            <details className="mt-3 rounded-xl border border-line bg-surface px-4">
              <summary className="flex min-h-12 items-center font-bold">Take {take.length === 1 ? "this card" : `these ${take.length} cards`} with you</summary>
              <ul className="divide-y divide-line border-t border-line">{take.map((c) => <Card key={c.id} c={c} why={false} />)}</ul>
            </details>
          )}
          <div className="mt-5 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-start">
            <ol className="space-y-4 empty:hidden">{here.map((t, i) => <li key={t.id}><Table t={t} slug={slug} number={i + 1} onBeen={() => tap(t.id, true)} /></li>)}</ol>
            {view.map && stops.some((s) => s.label) && (
              <div className="min-w-0 lg:sticky lg:top-20">
                <WalkMap showId={0} map={view.map} live={false} done={[]} start={been.size ? null : view.start} stops={stops.flatMap((s, i) => (s.label ? [{ number: i + 1, booth: s.label, path: s.path }] : []))} />
              </div>
            )}
          </div>
        </>
      )}
      {been.size > 0 && (
        <section aria-labelledby="before-been" className="mt-6">
          <h2 id="before-been" className="type-title text-xl">You have been to</h2>
          <ul className="mt-2 divide-y divide-line rounded-xl border border-line bg-surface">
            {[...been.values()].map((t) => (
              <li key={t.id} className="flex flex-wrap items-center gap-x-3 px-4 py-1"><BoothTag booth={t.booth} /><b className="min-w-0 flex-1 wrap-anywhere">{t.name}</b><button type="button" className={`min-h-11 ${LINK}`} onClick={() => tap(t.id, false)}>Put back<span className="sr-only"> {t.name}</span></button></li>
            ))}
          </ul>
        </section>
      )}
      {view.welcoming.length > 0 && (
        <details className="mt-6 rounded-xl border border-line bg-surface px-4">
          <summary className="flex min-h-12 items-center font-bold">{view.welcoming.length === 1 ? "One more table welcomes" : `${view.welcoming.length} more tables welcome`} dealers now</summary>
          <ul className="divide-y divide-line border-t border-line">
            {view.welcoming.map((t) => <li key={t.id} className="py-2.5 leading-snug"><BoothTag booth={t.booth} /> <b className="wrap-anywhere">{t.name}</b>{t.line && <span className="wrap-anywhere">: “{t.line}”</span>}</li>)}
          </ul>
        </details>
      )}
      <details className="mt-6">
        <summary className={`flex min-h-11 w-fit items-center ${LINK}`}>Bought or swapped one?</summary>
        <p className="max-w-2xl leading-relaxed">They tap Sold on the card and show you its code. Scan it with your camera, tap Add it to my cards, then On the floor, under Put it out. The card brings its story along, and people can find it at your table when the doors open.</p>
      </details>
    </div>
  );
}
const named = (v: BeforeView, id: number) => [v.been.find((t) => t.id === id) ?? v.tables.find((t) => t.id === id)].flatMap((t) => (t ? [{ id: t.id, name: t.name, booth: t.booth }] : []));

function Card({ c, slug, why = true }: { c: BeforeCard; slug?: string; why?: boolean }) {
  return (
    <li className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 py-2.5">
      <div className="min-w-0 flex-1 basis-44 leading-snug">
        <p className="font-bold wrap-anywhere">{slug ? <a href={`/shows/${slug}/cards/${c.id}`} className="underline-offset-4 hover:underline">{c.name}</a> : c.name}</p>
        <p className="text-sm text-muted wrap-anywhere">{c.line}</p>
        {why && <p className="text-sm wrap-anywhere">{c.why[0].toUpperCase() + c.why.slice(1)}</p>}
      </div>
      <MarketValue value={c.value} layout="stack" />
    </li>
  );
}
const some = (cards: readonly BeforeCard[]) => cards[0].name + (cards.length > 1 ? ` and ${cards.length - 1} more` : "");
/** What says so is said once when it is the same for all of them. */
function Cards({ title, cards, slug }: { title: string; cards: readonly BeforeCard[]; slug?: string }) {
  if (!cards.length) return null;
  const same = cards.length > 1 && cards.every((c) => c.why === cards[0].why) ? cards[0].why : "";
  return (
    <>
      <h3 className="mt-3 font-bold">{title}{same && <span className="font-normal wrap-anywhere">: {same}</span>}</h3>
      <ul className="divide-y divide-line">{cards.map((c) => <Card key={c.id} c={c} slug={slug} why={!same} />)}</ul>
    </>
  );
}
function Table({ t, slug, number, onBeen }: { t: BeforeTable; slug: string; number: number; onBeen: () => void }) {
  const first = number === 1, cards = (
    <>
      <Cards title="Look at" cards={t.get} slug={slug} />
      <Cards title="Bring along" cards={t.bring} />
    </>
  );
  return (
    <section aria-label={`${number}: ${t.name}`} className={cx("rounded-xl bg-surface p-4 md:p-5", first ? "border-2 border-line-strong shadow-case" : "border border-line")}>
      <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
        <span className="type-number grid size-9 shrink-0 place-items-center rounded-full bg-[#171500] text-lg text-[#ffe23d] ring-1 ring-line-strong">{number}</span>
        <div className="min-w-0 flex-1 basis-40">
          <h2 className="type-title text-xl wrap-anywhere"><a href={`/shows/${slug}/vendors/${t.id}`} className="underline-offset-4 hover:underline">{t.name}</a></h2>
          <p className="mt-1 flex flex-wrap items-center gap-2"><BoothTag booth={t.booth} />{t.welcome && <Badge tone="sale" className="whitespace-normal!">Dealers welcome</Badge>}</p>
        </div>
      </div>
      <p className="mt-3 text-lg leading-snug font-bold">{LABEL[t.reason]}</p>
      {t.line && <p className="mt-1 leading-snug wrap-anywhere">They say: “{t.line}”</p>}
      {first ? cards : (
        <details>
          <summary className={`flex min-h-11 w-fit items-center py-1.5 leading-snug wrap-anywhere ${LINK}`}>{[t.get.length && `Look at ${some(t.get)}`, t.bring.length && `${t.get.length ? "bring" : "Bring"} ${some(t.bring)}`].filter(Boolean).join(", ")}<span className="sr-only"> at {t.name}</span></summary>
          {cards}
        </details>
      )}
      <Button variant={first ? "primary" : "secondary"} className="mt-3 w-full" aria-label={`Been there: ${t.name}`} onClick={onBeen}>Been there</Button>
    </section>
  );
}
