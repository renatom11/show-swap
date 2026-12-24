"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { askSpotAction } from "@/app/shows/[slug]/photo/actions";
import { cx } from "@/components/cx";
import Link from "@/components/Link";
import { MarketValue, type MarketValueData } from "@/components/MarketValue";
import { Badge, Button, Notice, buttonClass } from "@/components/ui";
import { SAYS, dotAt, pictureOf, sameSpot, type CasePhoto, type Spot } from "@/lib/casephoto/spot";
import type { ShowCardStatus } from "@/lib/types";
import { MarkDot, Stage, type Mark, type MarkKind } from "./Stage";

export interface PhotoCard { name: string; set: string; grade: string; status: ShowCardStatus; value?: MarketValueData | null }
export interface CasePhotosProps {
  photos: CasePhoto[];
  /** By show card. */
  cards: Record<number, PhotoCard>;
  /** What they asked and nobody has answered. */
  asked: (Spot & { photo_id: number })[];
  base: string;
  vendor: string;
  /** Asking takes an account: where to get one. */
  signIn?: string;
  /** It is their own case. */
  mine?: string;
}
const KIND: Record<ShowCardStatus, MarkKind> = { available: "here", reserved: "held", sold: "gone", traded: "gone" };
const WORD: Record<ShowCardStatus, string> = { available: "", reserved: "On hold", sold: "Sold", traded: "Traded" };

/** The photo of a vendor's case: tap a card in it, or ask about one that has no mark. */
export function CasePhotos({ photos, cards, asked, base, vendor, signIn, mine }: CasePhotosProps) {
  const [open, setOpen] = useState(photos[0].id), photo = photos.find((p) => p.id === open) ?? photos[0];
  const [card, setCard] = useState<number | null>(null), [at, setAt] = useState<Spot | null>(null), [told, setTold] = useState<{ text: string; bad?: boolean } | null>(null);
  const [more, setMore] = useState<(Spot & { photo_id: number })[]>([]), [busy, start] = useTransition();
  const panel = useRef<HTMLDivElement>(null);
  const waits = [...asked, ...more].filter((s) => s.photo_id === photo.id);
  useEffect(() => { if (card !== null || at) panel.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, [card, at]);
  const pick = (id: number) => { setCard(id); setAt(null); setTold(null); };
  const ask = (spot: Spot) => {
    setCard(null); setAt(spot);
    const near = <T extends Spot>(all: readonly T[]) => all.find((s) => sameSpot(s, spot, photo.dots, photo));
    const said = near(photo.said);
    setTold(said ? { text: `${vendor} says: ${SAYS[said.say]}` } : near(waits) ? { text: `You asked. You get an alert when ${vendor} answers.` } : null);
  };
  const tap = (spot: Spot, least: number) => { const dot = dotAt(photo.dots, spot, photo, least); if (dot) pick(dot.show_card_id); else ask(spot); };
  const send = () => at && start(async () => {
    try {
      const r = await askSpotAction(photo.id, at.x, at.y, pictureOf(photo));
      if ("error" in r) return setTold({ text: r.error, bad: true });
      if (r.status === "open") setMore((m) => [...m, { ...at, photo_id: photo.id }]);
      setTold({ text: r.status === "nfs" || r.status === "come" ? `${vendor} says: ${SAYS[r.status]}` : `Asked. You get an alert when ${vendor} answers.` });
    } catch {
      setTold({ text: "No signal, so it was not asked. Try again in a moment.", bad: true });
    }
  });
  const marks: Mark[] = [
    ...photo.dots.flatMap((d, i) => { const c = cards[d.show_card_id]; return c ? [{ key: `${d.show_card_id}:${i}`, x: d.x, y: d.y, kind: KIND[c.status], label: [c.name, c.grade, WORD[c.status]].filter(Boolean).join(", ") }] : []; }),
    ...photo.said.map((s, i) => ({ key: `s:${i}`, x: s.x, y: s.y, kind: s.say, label: `Not listed. ${SAYS[s.say]}` })),
    ...waits.map((s, i) => ({ key: `w:${i}`, x: s.x, y: s.y, kind: "ask" as const, label: "You asked about this one" })),
  ];
  const onMark = (key: string) => { const [k, i] = key.split(":"); if (k === "s") ask(photo.said[Number(i)]); else if (k === "w") ask(waits[Number(i)]); else pick(Number(k)); };
  const c = card === null ? null : cards[card], has = (k: MarkKind) => marks.some((m) => m.kind === k);
  const listed = [...new Set(photos.flatMap((p) => p.dots.map((d) => d.show_card_id)))].filter((id) => cards[id]);
  return (
    <section aria-labelledby="case-photo" className="mb-6" data-case-photo>
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 id="case-photo" className="type-title text-xl">In the case now</h2>
        {mine && <Link href={mine} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">Change it</Link>}
      </div>
      {photos.length > 1 && (
        <div className="mb-2 flex flex-wrap gap-2">
          {photos.map((p, i) => <button key={p.id} type="button" aria-pressed={p.id === photo.id} onClick={() => { setOpen(p.id); setCard(null); setAt(null); setTold(null); }} className={cx("min-h-11 rounded-lg border-2 px-4 font-bold", p.id === photo.id ? "border-ink bg-ink text-bg" : "border-line-strong bg-surface")}>Photo {i + 1}</button>)}
        </div>
      )}
      <Stage key={`${photo.id}${photo.src}`} photo={photo} label={`Photo of ${vendor}’s case, ${photo.dots.length} cards marked`} marks={marks} picked={card === null ? undefined : marks.find((m) => m.key.startsWith(`${card}:`))?.key} at={at} onTap={tap} onMark={onMark} />
      <div ref={panel} aria-live="polite" className="max-w-3xl scroll-mt-20 scroll-mb-24">
        {c ? (
          <div className="rounded-xl border border-line bg-surface p-4" data-picked>
            <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
              <div className="min-w-0 flex-1 basis-44">
                {WORD[c.status] && <Badge tone={c.status === "reserved" ? "reserved" : "sold"} className="mb-1.5">{WORD[c.status]}</Badge>}
                <p className="type-title text-lg wrap-anywhere">{c.name}</p>
                <p className="text-sm text-muted wrap-anywhere">{c.set}</p>
                {c.grade && <p className="font-bold">{c.grade}</p>}
              </div>
              <MarketValue value={c.value} layout="stack" />
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
              <Button href={`${base}/cards/${card}`}>See this card</Button>
              {!mine && <button type="button" className="min-h-11 text-sm underline underline-offset-4" onClick={() => { const d = photo.dots.find((x) => x.show_card_id === card); if (d) ask(d); }}>Not the card you mean?</button>}
            </div>
          </div>
        ) : at ? (
          <div className="rounded-xl border border-line bg-surface p-4" data-unknown>
            {told ? <p role={told.bad ? "alert" : undefined} className="leading-snug font-bold">{told.text}</p> : mine ? <p className="font-bold">No card is marked here.</p> : (
              <>
                <p className="text-lg leading-snug font-bold">Not listed. Ask what this is?</p>
                <p className="mt-1 text-sm text-muted">{vendor} sees this spot in the photo, not who asks.</p>
                {signIn ? <Link href={signIn} className={cx(buttonClass(), "mt-3")}>Ask {vendor}</Link> : <Button onClick={send} disabled={busy} className="mt-3">{busy ? "Asking…" : `Ask ${vendor}`}</Button>}
              </>
            )}
          </div>
        ) : (
          <p className="leading-snug">Tap a card to see what it is{mine ? "." : ". One without a mark is not listed: tap it and ask."}</p>
        )}
      </div>
      {photo.check && <Notice className="mt-3">This photo is new, so a mark can be a little off.</Notice>}
      {(has("held") || has("gone")) && <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">{has("held") && <span className="inline-flex items-center gap-2"><MarkDot kind="held" /> On hold</span>}{has("gone") && <span className="inline-flex items-center gap-2"><MarkDot kind="gone" /> Sold or traded</span>}</p>}
      {listed.length > 0 && (
        <details className="mt-1">
          <summary className="flex min-h-11 w-fit cursor-pointer items-center font-bold underline decoration-2 underline-offset-4">What is in the photo, as a list</summary>
          <ul className="max-w-3xl divide-y divide-line rounded-xl border border-line bg-surface">
            {listed.map((id) => { const l = cards[id]; return <li key={id} className="px-4 py-1"><Link href={`${base}/cards/${id}`} className="flex min-h-11 flex-wrap items-center gap-x-2 leading-snug wrap-anywhere"><b className="underline underline-offset-4">{l.name}</b><span className="text-sm text-muted">{[l.grade, l.set].filter(Boolean).join(" · ")}</span>{WORD[l.status] && <Badge tone={l.status === "reserved" ? "reserved" : "sold"}>{WORD[l.status]}</Badge>}</Link></li>; })}
          </ul>
        </details>
      )}
    </section>
  );
}
