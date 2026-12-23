"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FormatChoice, Picture, SendOut, usePicture, type PostFormat } from "@/components/post/Picture";
import { Button, Notice } from "@/components/ui";
import type { PostDesk } from "@/lib/data";
import { drawSheet, faceShapeOf, SIZES, type SheetCard, type SheetFacts, type Spot } from "@/lib/post-art/sheet";
import type { Pen } from "@/lib/post-art/pen";
import { MANY, swapFor, whyChosen, type PostCard } from "@/lib/post/choose";
import { caseLine, daysText, postText } from "@/lib/post/words";
import { postLinkAction } from "./actions";

export interface PostShow { id: number; name: string; slug: string; place: string; from: string; to: string; live: boolean }

const onSheet = (c: PostCard): SheetCard => ({ ...c, tag: c.toSee ? "just to see" : c.behind ? "behind the case" : undefined });
const line = (c: PostCard) => [c.set_name, c.variant, [c.grader, c.grade].filter(Boolean).join(" ")].filter(Boolean).join(" · ");

export function PostMaker({ desk, show, origin }: { desk: PostDesk; show: PostShow; origin: string }) {
  const { cards } = desk;
  const [ids, setIds] = useState(desk.picks);
  const [before, setBefore] = useState<number[][]>([]);
  const [format, setFormat] = useState<PostFormat>("post");
  // The vendor's own photos of their cards, on this phone only: they are drawn into the picture and sent nowhere.
  const [photos, setPhotos] = useState<ReadonlyMap<number, ImageBitmap>>(new Map());
  const [spots, setSpots] = useState<{ of: number[]; format: PostFormat; at: Spot[] } | null>(null);
  const [link, setLink] = useState<{ key: string; code?: string; error?: string } | null>(null);
  const [said, setSaid] = useState("");
  const seen = useRef(new Set(desk.picks));

  const picks = useMemo(() => ids.map((id) => cards.find((c) => c.id === id)!), [ids, cards]);
  const facts = useMemo((): SheetFacts => ({
    vendor: desk.vendor, booth: desk.booth, map: desk.map,
    show: { name: show.name, when: daysText(show.from, show.to), place: show.place, key: show.slug },
    cards: picks.map(onSheet),
    field: desk.about.size >= MANY ? cards.filter((c) => !ids.includes(c.id)) : undefined,
  }), [desk, show, picks, cards, ids]);
  const draw = useCallback((pen: Pen, f: PostFormat) => {
    const own = new Map(ids.flatMap((id, i) => (photos.has(id) ? [[i, photos.get(id)!] as const] : [])));
    setSpots({ of: ids, format: f, at: drawSheet(pen, facts, f, own) });
  }, [facts, ids, photos]);
  const { canvas, file, failed } = usePicture(draw, format);

  // The link belongs to these cards. Asked for once the vendor stops swapping, so that it is there before the tap on Share.
  const key = ids.join(".");
  const ask = useCallback(async (shared: boolean) => {
    try {
      const r = await postLinkAction(show.id, key.split(".").map(Number), shared);
      setLink({ key, code: r.code, error: r.ok ? undefined : r.message });
    } catch {
      setLink({ key, error: "No connection, so there is no link yet. You can save the picture already." });
    }
  }, [key, show.id]);
  useEffect(() => {
    const t = setTimeout(() => void ask(false), 500);
    return () => clearTimeout(t);
  }, [ask]);
  const ready = link?.key === key ? link : null;
  const text = ready?.code ? postText({ line: caseLine(desk.about, cards, picks), booth: desk.booth, show: show.name, from: show.from, to: show.to, live: show.live, url: `${origin}/p/${ready.code}` }) : null;

  const swap = (at: number) => {
    const next = swapFor(cards, picks, at, seen.current);
    if (!next) return;
    // Everything was there once: begin again.
    if (seen.current.has(next.id)) seen.current = new Set(ids);
    seen.current.add(next.id);
    setBefore((b) => [...b.slice(-19), ids]);
    setIds(ids.map((id, i) => (i === at ? next.id : id)));
    setSaid(`${picks[at].name} out, ${next.name} in.`);
  };
  const undo = () => {
    setIds(before[before.length - 1]);
    setBefore((b) => b.slice(0, -1));
    setSaid("Back as it was.");
  };
  const addPhoto = async (id: number, f: File | undefined) => {
    if (!f) return;
    try {
      // Smaller first: a phone's camera makes pictures of 50 megapixels.
      const image = await createImageBitmap(f, { resizeWidth: 900, resizeQuality: "high" });
      setPhotos((p) => new Map(p).set(id, image));
      setSaid("Your photo is in. It stays on this phone.");
    } catch {
      setSaid("That file is not a picture this phone can read. Try another one.");
    }
  };
  const spare = cards.length > ids.length;
  const { width, height } = SIZES[format];

  return (
    <div className="grid items-start gap-8 md:grid-cols-2">
      <div className="min-w-0">
        <FormatChoice format={format} onChange={setFormat} />
        {failed && <Notice tone="error" className="mb-4">This browser could not draw the picture. Try another one.</Notice>}
        <Picture canvas={canvas} format={format} label={`${desk.vendor}${desk.booth ? `, booth ${desk.booth}` : ""} at ${show.name}: ${picks.map((c) => c.name).join(", ")}`}>
          {spare && spots?.of === ids && spots.format === format && spots.at.map((s, i) => {
            const w = s.h * faceShapeOf(facts.cards[i], photos.has(ids[i]));
            return (
              <button
                key={i} type="button" tabIndex={-1} aria-hidden="true" onClick={() => swap(i)}
                className="absolute cursor-pointer rounded-md hover:outline-3 hover:outline-white"
                style={{ left: `${((s.x - w / 2) / width) * 100}%`, top: `${((s.y - s.h / 2) / height) * 100}%`, width: `${(w / width) * 100}%`, height: `${(s.h / height) * 100}%`, rotate: `${s.turn}rad` }}
              />
            );
          })}
        </Picture>
        {spare && <p className="mt-3 text-center text-muted">Tap a card to swap it for the next best one.</p>}
        <div className="mt-2 flex min-h-12 flex-wrap items-center justify-center gap-x-4">
          <p role="status" className="font-semibold">{said}</p>
          {before.length > 0 && <Button variant="ghost" onClick={undo}>Undo</Button>}
        </div>
      </div>
      <div className="min-w-0">
        {ready?.error && <Notice tone="error" className="mb-4">{ready.error}</Notice>}
        <SendOut blob={file} name={`${show.slug}-${format}.png`} text={text} sent={() => void ask(true)} />
        <p className="mt-1 text-muted">When a card has gone, the link says so and shows the nearest one you still have.</p>
        <h2 className="type-title mt-8 text-lg">Why these cards</h2>
        <p className="mt-1 text-sm text-muted">Only you see this. Held cards, lots and cards staying home are never picked.</p>
        <ul className="mt-2 divide-y divide-line border-y border-line">
          {picks.map((c, i) => (
            <li key={c.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3">
              <div className="min-w-0 flex-1 basis-48">
                <p className="font-bold wrap-anywhere">{c.name}</p>
                <p className="text-sm text-muted wrap-anywhere">{line(c)}</p>
                <p className="mt-0.5 text-sm wrap-anywhere">{whyChosen(c, cards)}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <label className="inline-flex min-h-11 cursor-pointer items-center rounded-lg px-3 text-sm font-bold underline decoration-line-strong decoration-2 underline-offset-4 has-focus-visible:outline-3 has-focus-visible:outline-focus">
                  {photos.has(c.id) ? "Other photo" : "Use my photo"}<span className="sr-only"> of {c.name}</span>
                  <input type="file" accept="image/*" className="sr-only" onChange={(e) => { void addPhoto(c.id, e.target.files?.[0]); e.target.value = ""; }} />
                </label>
                {spare && <Button size="sm" variant="secondary" className="min-h-11" onClick={() => swap(i)}>Swap<span className="sr-only"> {c.name}</span></Button>}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
