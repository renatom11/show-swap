"use client";
// The copies of one card at a show: where to go next to hold one, and how the ones already held compare. The live page and the copy of the
// show on the phone both draw this, so it is the same with and without signal. What it cannot do without signal it gets no `acts` for.
import { useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import type { FormState } from "@/app/cards/_lib/options";
import { WalkMap } from "@/app/shows/[slug]/walk/WalkMap";
import { AwayTag } from "@/components/away/AwayTag";
import { MarketValue } from "@/components/MarketValue";
import { Badge, Button, Notice, SubmitButton } from "@/components/ui";
import { blank, isLooked, type Look, type Looks } from "@/lib/best/look";
import { FOR_WORDS, copiesFor, countLine, isGone, isHere, names, planStops, standing, wayBack, type BestCopy, type BestRound as Round, type Stop } from "@/lib/best/round";
import { RULE, lookWords, rawVerdict, slabVerdict, type Verdict } from "@/lib/best/words";
import { CheckSheet } from "./CheckSheet";
import { useLooks } from "./useLooks";
import { usePhoto } from "./usePhoto";
import { MiniSide } from "./Zones";

type Act = (prev: FormState, form: FormData) => Promise<FormState>;
export interface BestActs {
  hold: (showCardId: number, prev: FormState, form: FormData) => Promise<FormState>;
  goBack: (showCardId: number, prev: FormState, form: FormData) => Promise<FormState>;
  rest: (showId: number, showCardIds: number[], prev: FormState, form: FormData) => Promise<FormState>;
}
export interface BestRoundProps {
  round: Round;
  /** The account, or 0 while nobody is signed in. */
  who: number;
  /** What the server knows they noted. */
  saved: Looks;
  /** When this was put together, in ms. */
  stamp: number;
  acts: BestActs | null;
  /** Where to sign in, for somebody who is not. */
  signIn?: string;
  /** Before the show opens, or after it. */
  when: "upcoming" | "live" | "past";
}

const LINK = "font-bold underline decoration-2 underline-offset-4";
const LEVELS = ["", "Looks great", "Looks fine", "Not for you"];
const labelOf = (c: BestCopy) => [c.grader, c.grade].filter(Boolean).join(" ") || c.condition;
const spoken = (c: BestCopy) => (isGone(c) ? c.status : c.left ? "no longer in the case" : c.status === "reserved" && c.hold !== "held" ? "held for somebody else" : c.location === "off_site" ? "not at the show any more" : "");
/** Still to be had by this person. */
const free = (c: BestCopy) => spoken(c) === "";

function StatusNow({ c }: { c: BestCopy }) {
  const gone = spoken(c);
  if (gone) return <Badge tone={isGone(c) ? "sold" : "reserved"} className="whitespace-normal!">{gone[0].toUpperCase() + gone.slice(1)}</Badge>;
  return (
    <>
      {c.hold === "held" ? <Badge tone="sale" className="whitespace-normal!">Held for you</Badge> : c.hold === "asked" ? <Badge tone="neutral" className="whitespace-normal!">You asked for a hold</Badge> : null}
      <AwayTag away={c.away} />
    </>
  );
}

/** What it is there for. Whoever comes with cash passes by the ones that are for trade only. */
const For = ({ c }: { c: BestCopy }) => <Badge tone={TONE[c.intent]} className="whitespace-normal!">{FOR_WORDS[c.intent]}</Badge>;
const TONE = { for_sale: "sale", for_trade: "trade", sale_or_trade: "both", pc: "pc" } as const;

const opened = "best:hash";
function onHash(f: () => void) {
  for (const e of ["hashchange", "popstate", opened]) window.addEventListener(e, f);
  return () => { for (const e of ["hashchange", "popstate", opened]) window.removeEventListener(e, f); };
}

export function BestRound({ round, who, saved, stamp, acts, signIn, when }: BestRoundProps) {
  const { looks, put, unsent, unsafe, trouble } = useLooks(who, round.slug, saved);
  const [later, setLater] = useState<number[]>([]);
  const [pinned, setPinned] = useState<number | null>(null);
  // The check is an address, so that the phone's own back button closes it and the walk can link to one.
  const hash = useSyncExternalStore(onHash, () => location.hash, () => "");
  const [ours, setOurs] = useState(false);

  const slab = round.kind === "slab";
  const copies = useMemo(() => copiesFor(round, looks), [round, looks]);
  const called = useMemo(() => names(copies), [copies]);
  const from = useMemo(() => standing(round, looks, stamp), [round, looks, stamp]);
  const plan = useMemo(() => planStops(round, looks, from, later, pinned), [round, looks, from, later, pinned]);
  const stops = when === "live" ? plan.stops : [];
  // Whoever is on the way to a table is not sent to another one by a crowd that moved.
  const next = plan.stops[0]?.vendorId ?? null;
  if (next !== pinned) setPinned(next);

  const at = (c: BestCopy) => called.get(c.id) ?? c.booth;
  const seen = copies.filter((c) => isLooked(looks[c.id]));
  const compare = (some: BestCopy[]) => {
    const of = some.map((c) => ({ id: c.id, at: at(c), look: looks[c.id], grader: c.grader, grade: c.grade }));
    return slab ? slabVerdict(of) : rawVerdict(of);
  };
  const verdict = compare(seen);
  const missing = copies.filter((c) => looks[c.id]?.none && !looks[c.id].off);

  const checking = when === "past" ? undefined : copies.find((c) => hash === `#check-${c.id}`);
  const open = (id: number) => { setOurs(true); location.hash = `check-${id}`; };
  const close = () => {
    if (ours) { setOurs(false); history.back(); return; }
    history.replaceState(history.state, "", location.pathname + location.search);
    window.dispatchEvent(new Event(opened));
  };
  // Never older than what is there already: a phone whose clock was set back would lose its own remark.
  const save = (c: BestCopy, l: Look, half = false) => {
    put?.(c.id, { ...l, at: Math.max(Date.now(), (looks[c.id]?.at ?? 0) + 1), key: round.key, vendor: c.vendor, booth: c.booth }, half);
  };
  const start = (c: BestCopy) => { const l = looks[c.id]; return l && !l.off && !l.none ? l : blank(round.key, c.vendor, c.booth); };
  const missed = (c: BestCopy) => save(c, { ...blank(round.key, c.vendor, c.booth), note: looks[c.id]?.note ?? "", none: 1 });
  const forget = (c: BestCopy) => save(c, { ...blank(round.key, c.vendor, c.booth), off: 1 });

  const here = copies.filter(isHere);
  const ids = stops.flatMap((s) => s.copies.map((c) => c.id));
  const order = verdict ? [...verdict.ids, ...seen.filter((c) => !verdict.ids.includes(c.id)).map((c) => c.id)] : seen.map((c) => c.id);
  const tools: Tools = { round, from, at, acts: when === "live" ? acts : null, looks, open: when === "past" ? null : open };

  const answer = seen.length > 0 && (
    <section aria-labelledby="best-seen" data-answer>
      <h2 id="best-seen" className="type-title text-2xl">{verdict ? (verdict.kind === "equal" ? "These are equal" : slab ? "Your best one" : "The cleanest one") : "What you saw"}</h2>
      {verdict ? <Answer verdict={verdict} seen={seen} compare={compare} t={tools} slab={slab} /> : <p className="mt-1">{here.length > 1 || seen.length > 1 ? `Look at ${seen.length > 1 ? "the front of two copies" : "one more"} and they are compared here.` : "There is no other copy left to compare it with."}</p>}
      <ul className="mt-4 grid grid-cols-[repeat(auto-fill,minmax(min(100%,10rem),1fr))] gap-3">
        {order.map((id) => seen.find((c) => c.id === id)!).map((c) => <SeenCard key={c.id} c={c} t={tools} who={who} slab={slab} best={verdict?.kind === "best" && verdict.ids[0] === c.id} />)}
      </ul>
      <p className="mt-3 text-sm text-muted">{slab ? "" : `${RULE} `}Only you see this. Vendors are never told what you noted, or which copy you liked better.</p>
    </section>
  );

  return (
    <div className="space-y-7" data-best>
      <header>
        <h1 className="type-display text-heading wrap-anywhere md:text-4xl">{slab ? "The best slab" : "The best copy"}</h1>
        <p className="mt-2 text-lg leading-snug font-bold wrap-anywhere">{round.title}</p>
        <p className="text-muted wrap-anywhere">{round.line}</p>
        <p className="mt-2">{here.length ? `${countLine(here)}.` : "None of the copies is here any more."}{seen.length > 0 && ` You have looked at ${seen.length === 1 ? "one" : seen.length}.`}</p>
      </header>

      {unsafe && <Notice tone="error">This phone does not let ShowSwap keep anything, so your remarks go when you leave this page{who ? " without signal" : ""}.</Notice>}
      {trouble && <Notice tone="error">{trouble}</Notice>}
      {who === 0 && signIn && seen.length > 0 && <p className="rounded-lg bg-sunken px-4 py-3">This is only on this phone. <a href={signIn} className={LINK}>Sign in</a> to have it on your other devices and to ask for holds.</p>}

      {when === "upcoming" && <p className="rounded-lg bg-sunken px-4 py-3">You can walk past them all once the show is on.</p>}
      {stops.length === 0 && answer}

      {stops.length > 0 && (
        <section aria-labelledby="best-next" className="space-y-4" data-round>
          <NextStop stop={stops[0]} number={1} at={at} open={open} missed={missed} known={looks} slab={slab}
            onLater={stops.length > 1 ? () => { const id = stops[0].vendorId; setLater((l) => [...l.filter((x) => x !== id), id]); } : undefined} />
          {plan.round && <p className="text-sm">This order goes round an aisle that is full right now.</p>}
          {stops.length > 1 && (
            <ol className="divide-y divide-line rounded-xl border border-line bg-surface" start={2}>
              {stops.slice(1).map((s, i) => (
                <li key={s.vendorId} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3" data-then={s.vendorId}>
                  <span className="type-number w-5 text-muted">{i + 2}</span>
                  <Tag>{s.booth || "TBA"}</Tag>
                  <span className="min-w-0 flex-1 basis-32 leading-tight wrap-anywhere"><b>{s.copies[0].vendor}</b></span>
                  <ul className="w-full space-y-1">
                    {s.copies.map((c) => (
                      <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-1" data-copy={c.id}>
                        <b>{labelOf(c)}</b><span className="flex flex-1 flex-wrap gap-1.5">{!isGone(c) && <For c={c} />}<StatusNow c={c} /></span><MarketValue value={c.value} layout="stack" className="shrink-0" />
                      </li>
                    ))}
                  </ul>
                  {s.copies.map((c) => <Button key={c.id} variant="secondary" size="sm" className="min-h-11!" onClick={() => open(c.id)}>{s.copies.length > 1 ? `Check ${at(c)}` : "I am here"}</Button>)}
                </li>
              ))}
            </ol>
          )}
          {round.map && stops.some((s) => s.onMap) && (
            <WalkMap showId={round.showId} map={round.map} live={false} done={[]} start={plan.start} crowd={round.crowd?.areas}
              stops={stops.flatMap((s, i) => (s.onMap ? [{ number: i + 1, booth: s.booth, path: s.path }] : []))} />
          )}
          {acts && round.walk && (
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              {ids.some((id) => !round.walk!.on.includes(id)) && <ActionForm action={acts.rest.bind(null, round.showId, ids)}><SubmitButton variant="secondary" size="sm" className="min-h-11!" pendingLabel="Adding…">{stops.length > 1 ? "Put these on my walk too" : "Put it on my walk too"}</SubmitButton></ActionForm>}
              {round.walk.booths > 0 && <a href={`/shows/${round.slug}/walk`} className={`inline-flex min-h-11 items-center ${LINK}`}>My walk: {round.walk.booths} {round.walk.booths === 1 ? "booth" : "booths"}</a>}
            </div>
          )}
        </section>
      )}
      {stops.length > 0 && answer}

      {missing.length > 0 && (
        <section aria-label="Not there">
          {missing.map((c) => (
            <p key={c.id} className="flex flex-wrap items-center gap-x-3">You did not find the one at {at(c)}.{isHere(c) && when === "live" && <Button variant="ghost" size="sm" className="min-h-11! px-0!" onClick={() => open(c.id)}>I found it after all</Button>}</p>
          ))}
        </section>
      )}

      {(round.otherKind || round.others.length > 0) && (
        <section aria-labelledby="best-others" data-others>
          <h2 id="best-others" className="type-title text-xl">Not the same card</h2>
          {round.otherKind && <p className="mt-1">{round.otherKind.count === 1 ? `One is ${slab ? "raw" : "in a slab"}.` : `${round.otherKind.count} are ${slab ? "raw" : "in slabs"}.`} <a href={`/shows/${round.slug}/cards/${round.otherKind.id}${round.otherKind.count > 1 ? "/copies" : ""}`} className={LINK}>See {round.otherKind.count === 1 ? "it" : "them"}</a></p>}
          {round.others.length > 0 && (
            <details className="mt-1">
              <summary className="flex min-h-11 cursor-pointer items-center font-bold">Other printings here: {round.others.length}</summary>
              <ul className="divide-y divide-line">
                {round.others.map((o) => <li key={o.id}><a href={`/shows/${round.slug}/cards/${o.id}`} className="flex min-h-11 flex-wrap items-center gap-x-3 py-1.5"><Tag>{o.booth || "TBA"}</Tag><span className={`min-w-0 flex-1 wrap-anywhere ${LINK}`}>{o.what}</span></a></li>)}
              </ul>
            </details>
          )}
        </section>
      )}
      {unsent > 0 && who > 0 && <p className="text-sm text-muted" role="status">{unsent === 1 ? "One remark is" : `${unsent} remarks are`} on this phone and will be saved to your account when there is signal.</p>}

      {checking && (
        <CheckSheet key={checking.id} at={at(checking)} title={round.title} vendor={checking.vendor} label={labelOf(checking)} slab={slab} look={start(checking)} who={who} slug={round.slug} id={checking.id}
          known={isLooked(looks[checking.id])} onSave={(l, half) => save(checking, l, half)} onForget={() => forget(checking)} onClose={close} />
      )}
    </div>
  );
}

function Tag({ children }: { children: ReactNode }) {
  return <span className="type-number shrink-0 rounded bg-ink px-2 py-0.5 text-lg leading-6 wrap-anywhere text-bg">{children}</span>;
}

function NextStop({ stop, at, open, missed, onLater, known, slab }: { stop: Stop; number: number; at: (c: BestCopy) => string; open: (id: number) => void; missed: (c: BestCopy) => void; onLater?: () => void; known: Looks; slab: boolean }) {
  const first = stop.copies[0];
  return (
    <div className="rounded-xl border-2 border-line-strong bg-surface p-4" data-next={stop.vendorId}>
      <h2 id="best-next" className="text-sm font-bold text-muted">Go here next</h2>
      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="type-number rounded-md bg-[#ffe23d] px-2.5 py-1 text-3xl leading-tight wrap-anywhere text-[#171500]">{stop.booth || "TBA"}</span>
        <b className="min-w-0 flex-1 basis-32 text-lg leading-tight wrap-anywhere">{first.vendor}</b>
        <AwayTag away={first.away} />
      </div>
      {stop.steps.length > 0 ? <p className="mt-2 leading-snug">{stop.steps.join(" ")}</p> : !stop.onMap && <p className="mt-2 text-sm text-muted">This booth is not on the map. Ask at the entrance.</p>}
      <ul className="mt-3 space-y-4">
        {stop.copies.map((c) => (
          <li key={c.id} className="space-y-2">
            <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1" data-copy={c.id}>
              <p className="flex min-w-0 flex-1 basis-40 flex-wrap items-center gap-x-2 gap-y-1 leading-snug">
                <b>{[stop.copies.length > 1 && at(c), labelOf(c)].filter(Boolean).join(": ")}</b>
                <For c={c} />
                <StatusNow c={{ ...c, away: null }} />
                {c.location === "behind_case" && <span>Behind the case: ask to see it.</span>}
                {(c.quantity ?? 1) > 1 && <span>They have {c.more ? "more than one" : c.quantity}: ask to go through them and check the best one.</span>}
                {c.lot && <span>Goes with {c.lot.size - 1} other {c.lot.size === 2 ? "card" : "cards"}.</span>}
              </p>
              <MarketValue value={c.value} layout="stack" className="shrink-0" />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="lg" className="flex-1 basis-48" onClick={() => open(c.id)}>{known[c.id]?.off ? "Check it again" : slab ? "Look at this slab" : "I have it in my hand"}</Button>
              <Button variant="secondary" size="lg" className="flex-1 basis-32 px-3! text-base!" onClick={() => missed(c)}>It isn’t there</Button>
            </div>
          </li>
        ))}
      </ul>
      {onLater && <Button variant="ghost" size="sm" className="mt-1 min-h-11! px-0!" onClick={onLater}>Go here later</Button>}
    </div>
  );
}

interface Tools { round: Round; from: string | null; at: (c: BestCopy) => string; acts: BestActs | null; looks: Looks; open: ((id: number) => void) | null }

/** The sentence, and what can be done about it now. */
function Answer({ verdict, seen, compare, t, slab }: { verdict: Verdict; seen: BestCopy[]; compare: (some: BestCopy[]) => Verdict | null; t: Tools; slab: boolean }) {
  const top = verdict.ids.map((id) => seen.find((c) => c.id === id)!);
  const have = top.filter(free), lost = top.filter((c) => !free(c));
  let picks = have, then = "";
  if (!have.length) {
    const left = seen.filter(free), again = compare(left);
    if (again) { picks = again.ids.map((id) => left.find((c) => c.id === id)!); then = `Of those still here: ${again.text[0].toLowerCase()}${again.text.slice(1)}`; }
    else if (left.length) { picks = left.slice(0, 1); then = left.length === 1 ? `The only one you looked at that is still here is at ${t.at(left[0])}.` : ""; }
    else then = "None of those you looked at can be had now.";
  }
  return (
    <div className="mt-2 rounded-xl border-2 border-line-strong bg-surface p-4" data-verdict={verdict.kind}>
      <p className="text-lg leading-snug font-bold">{verdict.text}</p>
      {lost.map((c) => <p key={c.id} className="mt-2 rounded-lg bg-sold-bg px-3 py-2 font-bold text-sold-fg" data-lost>The one at {t.at(c)} is {spoken(c)}{c.status === "reserved" && ", so it may come free again"}.</p>)}
      {then && <p className="mt-2 leading-snug">{then}</p>}
      {picks.map((c) => (
        <div key={c.id} className="mt-3 space-y-2 border-t border-line pt-3" data-pick={c.id}>
          <p className="flex flex-wrap items-center gap-2"><Tag>{t.at(c)}</Tag><span className="font-bold wrap-anywhere">{c.vendor}</span>{!c.hold && !c.lot && <span>{slab ? "Still there" : "Still in the case"}</span>}<StatusNow c={c} /></p>
          <Back c={c} t={t} />
          <Acts c={c} t={t} big />
        </div>
      ))}
    </div>
  );
}

function Back({ c, t }: { c: BestCopy; t: Tools }) {
  const way = useMemo(() => wayBack(t.round.map, t.from, c.booth), [t.round.map, t.from, c.booth]);
  if (!way) return null;
  if (way === "here") return <p>That is the table you were at last.</p>;
  return <p className="leading-snug">{way.paces !== null && <b>About {way.paces} steps from {t.from ? `booth ${t.from}` : "the entrance"}. </b>}{way.say}</p>;
}

/** One tap each. Everything else about a hold is on the page of the card. */
function Acts({ c, t, big }: { c: BestCopy; t: Tools; big?: boolean }) {
  if (!free(c) || !t.round.live) return null;
  const card = `/shows/${t.round.slug}/cards/${c.id}`;
  const size = big ? "lg" as const : "sm" as const, wide = big ? "w-full" : "w-full min-h-11! px-2!";
  const back: Act | null = t.acts && t.acts.goBack.bind(null, c.id);
  return (
    <div className={big ? "grid grid-cols-[repeat(auto-fit,minmax(min(100%,10rem),1fr))] gap-2" : "grid gap-2"}>
      {c.lot ? <Button href={c.lot.href} prefetch={false} variant={big ? "primary" : "secondary"} size={size} className={wide}>See the lot it is in</Button>
        : c.intent === "for_trade" ? <Button href={t.acts ? `/trades/new?card=${c.id}` : card} prefetch={false} variant={big ? "primary" : "secondary"} size={size} className={wide}>Offer a trade</Button>
        : c.hold ? <Button href={`${card}#hold`} prefetch={false} variant="secondary" size={size} className={wide}>{c.hold === "held" ? "See your hold" : "See your request"}</Button>
        : t.acts && <ActionForm action={t.acts.hold.bind(null, c.id)}><SubmitButton variant={big ? "primary" : "secondary"} size={size} className={wide} pendingLabel="Asking…">Ask for a hold</SubmitButton></ActionForm>}
      {back && c.booth.trim() && <ActionForm action={back}><SubmitButton variant="secondary" size={size} className={wide} pendingLabel="Planning…">Go back there</SubmitButton></ActionForm>}
    </div>
  );
}

function SeenCard({ c, t, who, slab, best }: { c: BestCopy; t: Tools; who: number; slab: boolean; best: boolean }) {
  const l = t.looks[c.id];
  const front = usePhoto(who, t.round.slug, c.id, "front"), back = usePhoto(who, t.round.slug, c.id, "back");
  return (
    <li className="flex min-w-0 flex-col gap-2 rounded-xl border border-line bg-surface p-3" data-seen={c.id}>
      <p className="flex flex-wrap items-center gap-1.5"><Tag>{t.at(c)}</Tag>{best && <Badge tone="sale">{slab ? "Best" : "Cleanest"}</Badge>}</p>
      <p className="text-sm leading-tight wrap-anywhere">{c.vendor}{labelOf(c) && <b className="block">{labelOf(c)}</b>}</p>
      <p className="flex flex-wrap gap-1.5 empty:hidden"><StatusNow c={c} /></p>
      {!slab && <div className="grid max-w-36 grid-cols-2 gap-2"><MiniSide side={l.front} label={l.front ? "Front" : "Front not seen"} /><MiniSide side={l.back} label={l.back ? "Back" : "Back not seen"} /></div>}
      <p className="text-sm leading-snug font-bold" data-words>{slab ? LEVELS[l.eye] : cap(lookWords(l))}</p>
      {(front.url || back.url) && (
        <p className="flex gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element -- photos on this phone */}
          {[front, back].map((p, i) => p.url && <a key={i} href={p.url} target="_blank" rel="noreferrer"><img src={p.url} alt={`Your photo of the ${i ? "back" : "front"}`} className="h-20 w-14 rounded object-cover" /></a>)}
        </p>
      )}
      {l.note && <p className="border-l-4 border-line-strong pl-2 text-sm wrap-anywhere whitespace-pre-line" data-note>{l.note}</p>}
      <div className="mt-auto space-y-1">
        <Acts c={c} t={t} />
        {t.open && <Button variant="ghost" size="sm" className="min-h-11! px-0!" onClick={() => t.open!(c.id)}>Change my remarks</Button>}
      </div>
    </li>
  );
}
const cap = (s: string) => s && s[0].toUpperCase() + s.slice(1);
