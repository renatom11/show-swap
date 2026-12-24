"use client";
// Where a vendor says which card is where. One hand, people waiting: tap the photo, tap the card, and it is ready for the next one.
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import { shrink } from "@/app/eyes/[id]/shrink";
import { ourAnswer } from "@/components/answer";
import { Crop } from "@/components/casephoto/Crop";
import { Stage, type Mark } from "@/components/casephoto/Stage";
import { dotKey, forget, onSent, putDot, putDots, useDots, type DotTap, type Mark as MarkTap } from "@/components/casephoto/taps";
import { cx } from "@/components/cx";
import Link from "@/components/Link";
import { plural } from "@/components/format";
import { Button, Input, Notice, buttonClass } from "@/components/ui";
import { MAX_CASE_PHOTOS, SAYS, dotAt, pictureOf, sameSpot, withDot, withDots, type Dot, type Say, type Spot } from "@/lib/casephoto/spot";
import type { MyCasePhotos } from "@/lib/data";
import type { Nameable } from "@/lib/glass/photo";
import type { ShowCardStatus } from "@/lib/types";
import { addHereAction, dropPhotoAction, photoFitsAction } from "./actions";
import { answerSpotTap } from "./answer";
import { WholeCase, type Marked } from "./WholeCase";

export interface DeskCard extends Nameable { card_id: number; sub: string; status: ShowCardStatus }
type Photo = MyCasePhotos["photos"][number];
interface Props extends MyCasePhotos { who: number; showId: number; slug: string; /** Likeliest first. */ cards: DeskCard[]; /** The cards of each case as they planned to lay them, row by row (../glass). */ plan: number[][][] | null; /** Where visitors see it. */ caseHref: string }

const FIRST = 5, SIDE = 1600, BYTES = 300 * 1024;
const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const same = (a: Spot, b: Spot) => a.x === b.x && a.y === b.y;

/** The photos as they are once these taps have arrived. The same rule as on the server (setCaseDot). */
function after(photos: readonly Photo[], taps: readonly DotTap[], many: ReadonlyMap<number, number>): Photo[] {
  let now = [...photos];
  for (const t of taps) {
    const is = (d: Dot, s: Spot) => d.show_card_id === t.card && same(d, s), here = now.find((p) => p.id === t.photo);
    if (!here) continue;
    if (t.all) {
      const next = withDots(now, t.photo, t.all.map(([card, x, y]) => ({ show_card_id: card, card_id: 0, x, y })), (id) => many.get(id) ?? 1);
      now = now.map((p) => ({ ...p, dots: next.get(p.id) ?? p.dots }));
    } else if (!t.on) now = now.map((p) => (p === here ? { ...p, dots: p.dots.filter((d) => !is(d, t)) } : p));
    else if (!here.dots.some((d) => is(d, t))) {
      const from = t.from, base = from ? now.map((p) => (p === here ? { ...p, dots: p.dots.filter((d) => !is(d, from)) } : p)) : now;
      const next = withDot(base, t.photo, { show_card_id: t.card, card_id: 0, x: t.x, y: t.y }, many.get(t.card));
      now = base.map((p) => ({ ...p, dots: next.get(p.id) ?? p.dots }));
    }
  }
  return now;
}

export function PhotoDesk({ who, showId, slug, cards, plan, photos: sent, asked, open, caseHref }: Props) {
  const router = useRouter(), base = `/shows/${slug}`, { unsent, trouble, lost } = useDots(who);
  const by = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]), many = useMemo(() => new Map(cards.map((c) => [c.id, c.many])), [cards]);
  /** Everything tapped since the page was opened, on top of what the server knows. Said twice it changes nothing. */
  const [taps, setTaps] = useState<DotTap[]>([]), [undo, setUndo] = useState<{ text: string; taps: DotTap[] } | null>(null);
  const photos = useMemo(() => after(sent, [...unsent.filter((u) => !taps.some((t) => dotKey(t) === dotKey(u))), ...taps.filter((t) => !trouble[dotKey(t)])], many), [sent, unsent, taps, trouble, many]);
  const [chosen, setChosen] = useState(0), photo = photos.find((p) => p.id === chosen) ?? photos[0];
  const [at, setAt] = useState<Spot | null>(null), [dot, setDot] = useState<Dot | null>(null), [moving, setMoving] = useState<Dot | null>(null), [answered, setAnswered] = useState<number[]>([]), [whole, setWhole] = useState(false);
  const [error, setError] = useState(""), [busy, start] = useTransition();
  const before = useRef<Photo[]>([]), panel = useRef<HTMLDivElement>(null), top = useRef<HTMLDivElement>(null), waiting = asked.filter((a) => !answered.includes(a.id));
  useEffect(() => { if (at || dot) panel.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, [at, dot]);
  const left = unsent.length;
  useEffect(() => (left ? onSent(() => router.refresh()) : undefined), [left, router]);

  /** Ready for the next card: the photo is what they need to see. */
  const back = () => { clear(); top.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); };
  const clear = () => { setAt(null); setDot(null); setMoving(null); setError(""); };
  const tap = (said: DotTap) => {
    const p = photos.find((x) => x.id === said.photo), now = new Set(said.all?.map(([card]) => card));
    // What this phone knew: which picture, which card had that number, and which marks are gone on purpose. The rest was done on another phone.
    const t: DotTap = { ...said, ...(p && { v: pictureOf(p) }), ...(said.all ? { off: [...new Set([...(p?.dots.map((d) => d.show_card_id) ?? []), ...[...unsent, ...taps].flatMap((x) => (x.photo === said.photo && x.off) || [])])].filter((id) => !now.has(id)) } : { of: by.get(said.card)?.card_id }) };
    setTaps((all) => [...all.filter((x) => dotKey(x) !== dotKey(t)), t]);
    if (t.all) putDots(who, base, t.photo, t.all, { v: t.v, off: t.off }); else putDot(who, base, t);
  };
  const where = (card: number) => photos.flatMap((p) => p.dots.filter((d) => d.show_card_id === card).map((d) => ({ photo: p.id, x: d.x, y: d.y })));
  const place = (card: DeskCard, spot: Spot, from?: Spot) => {
    const old = from ? [{ photo: photo.id, ...from }] : where(card.id), t: DotTap = { photo: photo.id, card: card.id, x: spot.x, y: spot.y, on: true, ...(from && { from }) };
    tap(t);
    // It was somewhere else and has only one copy: undoing puts it back there.
    const moved = old.length >= Math.max(1, from ? 1 : card.many) ? old[0] : null;
    setUndo({ text: `${card.name} is marked.`, taps: moved ? [{ photo: moved.photo, card: card.id, x: moved.x, y: moved.y, on: true, ...(moved.photo === photo.id && { from: { x: spot.x, y: spot.y } }) }] : [{ ...t, on: false, from: undefined }] });
    back();
  };
  const takeOff = (d: Dot) => {
    const t: DotTap = { photo: photo.id, card: d.show_card_id, x: d.x, y: d.y, on: false };
    tap(t);
    setUndo({ text: `${by.get(d.show_card_id)?.name ?? "The card"} is not marked any more.`, taps: [{ ...t, on: true }] });
    clear();
  };
  const onTap = (spot: Spot, least: number) => {
    const card = moving && by.get(moving.show_card_id);
    if (moving && card) return place(card, spot, { x: moving.x, y: moving.y });
    const hit = dotAt(photo.dots, spot, photo, least);
    clear();
    if (hit) setDot(hit); else setAt(waiting.find((a) => a.photo_id === photo.id && sameSpot(a, spot, photo.dots, photo)) ?? spot);
  };
  /** All marks of this photo. What it was before is put back in one tap too, and so is a card that was marked in another photo. */
  const markAll = (marks: readonly Marked[], from: readonly Photo[]) => {
    const all = (p: Photo): DotTap => ({ photo: p.id, card: 0, x: 0, y: 0, on: true, all: p.dots.map((d): MarkTap => [d.show_card_id, d.x, d.y, by.get(d.show_card_id)?.card_id ?? 0]) }), here = new Set(marks.map((m) => m.card));
    tap({ photo: photo.id, card: 0, x: 0, y: 0, on: true, all: marks.map((m) => [m.card, m.x, m.y, by.get(m.card)?.card_id ?? 0]) });
    setUndo({ text: `${plural(marks.length, "card")} marked. Tap one to move it.`, taps: from.filter((p) => p.id === photo.id || p.dots.some((d) => here.has(d.show_card_id))).sort((a, b) => Number(b.id === photo.id) - Number(a.id === photo.id)).map(all) });
  };
  const act = (work: () => Promise<{ ok: true } | { error: string }>, done?: () => void) => start(async () => {
    setError("");
    try {
      const r = await work();
      if ("error" in r) return setError(r.error);
      done?.();
      router.refresh();
    } catch { setError("No signal, so nothing was changed. Try again in a moment."); }
  });

  const openWhole = () => { before.current = photos; clear(); setUndo(null); setWhole(true); };
  if (!photo) return <Upload slug={slug} first onDone={setChosen} />;
  if (whole && !photo.down) return <WholeCase key={photo.id} photo={photo} cards={cards} plan={plan?.[photos.indexOf(photo)] ?? null} onMark={(marks) => markAll(marks, before.current)} onClose={() => { setWhole(false); clear(); }} />;
  const question = at && waiting.find((a) => a.photo_id === photo.id && sameSpot(a, at, photo.dots, photo));
  const marked = new Set(photos.flatMap((p) => p.dots.map((d) => d.show_card_id))), inCase = cards.filter((c) => c.status === "available" || c.status === "reserved");
  const marks: Mark[] = [
    ...photo.dots.map((d) => { const c = by.get(d.show_card_id); return { key: `${d.show_card_id}:${d.x}:${d.y}`, x: d.x, y: d.y, kind: c?.status === "reserved" ? "held" as const : c && c.status !== "available" ? "gone" as const : "here" as const, label: c ? `${c.name}, ${c.sub}` : "A card" }; }),
    ...waiting.filter((a) => a.photo_id === photo.id).map((a) => ({ key: `ask:${a.id}`, x: a.x, y: a.y, kind: "ask" as const, label: "Somebody asks what this is" })),
  ];
  const onMark = (key: string) => {
    clear();
    const ask = key.startsWith("ask:") && waiting.find((a) => a.id === Number(key.slice(4)));
    if (ask) setAt(ask); else setDot(photo.dots.find((d) => `${d.show_card_id}:${d.x}:${d.y}` === key) ?? null);
  };
  const answer = (say: Say) => question && act(() => answerSpotTap(base, who, question.id, say), () => { setAnswered((a) => [...a, question.id]); clear(); setUndo(null); });
  const wrong = Object.entries(trouble).filter(([k]) => photos.some((p) => k.startsWith(`${p.id}:`)));
  const next = waiting.find((a) => a !== question);
  const picked = dot && by.get(dot.show_card_id);

  return (
    <div className="mt-3">
      {waiting.length > 0 && !question && next && (
        <div className="mb-4 rounded-xl border-2 border-line-strong bg-surface p-3" data-question>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
            <Crop photo={photos.find((p) => p.id === next.photo_id) ?? photo} spots={[next]} ratio={1} alt="The spot in your photo they ask about" className="w-[112px] shrink-0" />
            <div className="min-w-0 flex-1 basis-40">
              <p className="leading-snug font-bold">{next.people > 1 ? `${next.people} people ask` : "Somebody asks"} what this is.{waiting.length > 1 && ` ${waiting.length - 1} more after it.`}</p>
              <Button size="sm" className="mt-2 min-h-11" onClick={() => { clear(); setChosen(next.photo_id); setAt(next); }}>Answer</Button>
            </div>
          </div>
        </div>
      )}
      {(photos.length > 1) && (
        <div className="mb-2 flex flex-wrap gap-2">
          {photos.map((p, i) => <button key={p.id} type="button" aria-pressed={p.id === photo.id} onClick={() => { setChosen(p.id); clear(); }} className={cx("min-h-11 rounded-lg border-2 px-4 font-bold", p.id === photo.id ? "border-ink bg-ink text-bg" : "border-line-strong bg-surface")}>Photo {i + 1}</button>)}
        </div>
      )}
      {photo.down ? <Notice tone="error" className="mb-3">This photo was taken down by the people who run ShowSwap. Nobody else sees it.</Notice> : photo.check && (
        <Notice className="mb-3">
          <p className="font-bold">New photo. Do the marks still fit?</p>
          <p>Tap one to move it or take it off.</p>
          <Button size="sm" variant="secondary" className="mt-2 min-h-11" disabled={busy} onClick={() => act(() => photoFitsAction(photo.id))}>They fit now</Button>
        </Notice>
      )}
      {!photo.down && !at && !dot && !moving && !question && (photo.dots.length < 6 || photo.check) && (
        <p className="mb-3"><Button onClick={openWhole}>Mark the whole case at once</Button></p>
      )}
      <div ref={top} className="scroll-mt-20 scroll-mb-28">
      <p className="mb-2 leading-snug font-bold" aria-live="polite">{moving ? `Tap where ${by.get(moving.show_card_id)?.name ?? "it"} is now.` : at ? "Which card is this?" : photo.dots.length ? "Tap the next card in the photo." : "Or tap one card, then say which one it is."}</p>
      <Stage key={`${photo.id}${photo.src}`} photo={photo} low label={`Your photo, ${photo.dots.length} cards marked`} marks={marks} picked={dot ? `${dot.show_card_id}:${dot.x}:${dot.y}` : undefined} at={at} onTap={onTap} onMark={onMark} />
      </div>
      <div ref={panel} className="scroll-mt-20 scroll-mb-24">
        {error && <Notice tone="error" className="my-2">{error}</Notice>}
        {wrong.map(([k, text]) => <Notice key={k} tone="error" className="my-2"><p>{text}</p><button type="button" className="min-h-11 underline underline-offset-4" onClick={() => { forget(k); setTaps((all) => all.filter((t) => dotKey(t) !== k)); }}>Got it</button></Notice>)}
        {undo && !at && !dot && !moving && <p className="flex flex-wrap items-center gap-x-4" role="status"><span className="wrap-anywhere">{undo.text}</span><button type="button" className="min-h-11 font-bold underline decoration-2 underline-offset-4" onClick={() => { undo.taps.forEach(tap); setUndo(null); }}>Undo</button></p>}
        {picked && dot && !moving && (
          <div className="rounded-xl border border-line bg-surface p-4" data-dot>
            <p className="type-title text-lg wrap-anywhere">{picked.name}</p>
            <p className="text-sm text-muted wrap-anywhere">{picked.sub}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => { setMoving(dot); setDot(null); }}>Move it</Button>
              <Button variant="secondary" onClick={() => takeOff(dot)}>Take the mark off</Button>
              <Button variant="ghost" onClick={() => { const d = dot; clear(); setAt({ x: d.x, y: d.y }); }}>It is another card</Button>
            </div>
          </div>
        )}
        {moving && <Button variant="ghost" onClick={clear}>Leave it where it was</Button>}
        {at && !photo.down && (
          <Picker
            key={`${at.x}:${at.y}`} cards={cards} marked={marked} busy={busy} onCancel={back} look={<Crop photo={photo} spots={[at]} ratio={1} alt="The spot in your photo" className="w-[96px] shrink-0" />}
            onPick={(c) => { const old = photo.dots.find((d) => same(d, at)); if (old && old.show_card_id !== c.id) tap({ photo: photo.id, card: old.show_card_id, x: old.x, y: old.y, on: false }); place(c, at); if (question) setAnswered((a) => [...a, question.id]); }}
            onAdd={(key, text) => act(() => addHereAction(showId, photo.id, at.x, at.y, key, text), () => { if (question) setAnswered((a) => [...a, question.id]); clear(); setUndo(null); })}
            answers={question ? (["nfs", "come"] as const).map((say) => <Button key={say} variant="secondary" disabled={busy} onClick={() => answer(say)}>{SAYS[say].slice(0, -1)}</Button>) : null}
          />
        )}
      </div>
      {!at && !dot && !moving && (
        <div className="mt-2 space-y-3">
          <p className="leading-snug">
            {inCase.length > 0 && <><b>{marked.size} of {plural(inCase.length, "card")} marked.</b> {marked.size < inCase.length && "You don’t need all of them: people can ask about the rest. "}</>}
            {open ? <>Visitors see it now, on <Link href={caseHref} className="font-bold underline underline-offset-4">the page of your case</Link>.</> : "Only you see it now. Visitors see it while the doors are open, so nobody can plan ahead what to take."}
          </p>
          {left > 0 && <p role="status" className="font-bold">{lost ? `No signal. ${plural(left, "mark")} on this phone, sent by itself later.` : "Saving…"}</p>}
          <div className="flex flex-wrap items-start gap-x-3 gap-y-2 border-t border-line pt-3">
            {!photo.down && photo.dots.length >= 6 && !photo.check && <Button variant="secondary" onClick={openWhole}>Mark the whole case again</Button>}
            {!photo.down && <Upload key={photo.src} slug={slug} replace={photo.id} onDone={setChosen} />}
            {photos.length < MAX_CASE_PHOTOS && <Upload key={photos.length} slug={slug} onDone={setChosen} />}
            <Button variant="ghost" className="px-2!" disabled={busy} onClick={() => { if (confirm("Take this photo off, with its marks?")) act(() => dropPhotoAction(photo.id), () => setChosen(0)); }}>Take it off</Button>
          </div>
          <p><Link href={`/my-shows/${slug}/glass`} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">Lay out my case</Link></p>
        </div>
      )}
    </div>
  );
}

function Picker({ cards, marked, busy, onPick, onAdd, onCancel, look, answers }: { look: ReactNode; cards: DeskCard[]; marked: ReadonlySet<number>; busy: boolean; onPick: (c: DeskCard) => void; onAdd: (key: string, text: string) => void; onCancel: () => void; answers: ReactNode }) {
  const [typed, setTyped] = useState(""), [all, setAll] = useState(false), [key] = useState(() => `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`);
  const words = plain(typed).split(/\s+/).filter(Boolean);
  const rest = (c: DeskCard) => (c.status === "sold" || c.status === "traded" ? 2 : 0) + Number(marked.has(c.id));
  const found = useMemo(() => cards.map((c) => ({ c, text: ` ${plain(`${c.name} ${c.sub}`).replace(/[^a-z0-9.]+/g, " ")}` })), [cards]).filter(({ text }) => words.every((w) => text.includes(` ${w}`))).map(({ c }) => c).sort((a, b) => rest(a) - rest(b));
  const show = all ? found.slice(0, 200) : found.slice(0, FIRST);
  return (
    <div className="mt-2 rounded-xl border border-line bg-surface p-3" data-picker>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        {look}
        <div className="min-w-0 flex-1 basis-36"><p className="font-bold">Which card is this?</p>{answers && <div className="mt-2 flex flex-wrap gap-2">{answers}</div>}</div>
      </div>
      <div className="flex items-end gap-2">
        <Input aria-label="Find a card by its name" placeholder="Name, set or grade" value={typed} onChange={(e) => { setTyped(e.target.value); setAll(false); }} autoComplete="off" autoCapitalize="none" enterKeyHint="search" className="flex-1" />
        <Button variant="ghost" className="px-3!" onClick={onCancel}>Cancel</Button>
      </div>
      <ul className="mt-1 divide-y divide-line">
        {show.map((c) => (
          <li key={c.id}>
            <button type="button" onClick={() => onPick(c)} className="flex min-h-13 w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left leading-tight hover:bg-sunken">
              <span className="min-w-0 flex-1"><b className="block wrap-anywhere">{c.name}</b><span className="block text-sm text-muted wrap-anywhere">{c.sub}</span></span>
              {rest(c) > 0 && <span className="shrink-0 text-sm font-bold">{c.status === "sold" ? "Sold" : c.status === "traded" ? "Traded" : c.many > 1 ? "Marked, more copies" : "Move it here"}</span>}
            </button>
          </li>
        ))}
      </ul>
      {found.length > show.length && !all && <button type="button" onClick={() => setAll(true)} className="min-h-11 px-2 font-bold underline decoration-2 underline-offset-4">{found.length - show.length} more</button>}
      {typed.trim().length > 2 && (
        <div className="mt-2 border-t border-line pt-3">
          {!found.length && <p className="mb-2">No card in your case is called that.</p>}
          <button type="button" disabled={busy} onClick={() => onAdd(key, typed.trim())} className={cx(buttonClass({ variant: found.length ? "secondary" : "primary" }), "py-2 wrap-anywhere")}>{busy ? "Adding…" : `Add “${typed.trim()}” to my case`}</button>
        </div>
      )}
    </div>
  );
}

/** The picture is made small on the phone. When it does not get through it stays here, to be sent again. */
function Upload({ slug, replace, first, onDone }: { slug: string; replace?: number; first?: boolean; onDone: (id: number) => void }) {
  const router = useRouter(), [busy, setBusy] = useState(false), [error, setError] = useState(""), [kept, setKept] = useState<Blob | null>(null);
  const send = async (small: Blob) => {
    setBusy(true);
    setError("");
    try {
      const r = await fetch(`/shows/${slug}/photo/${replace ?? "new"}`, { method: "POST", body: small }), told = await ourAnswer<{ id?: number; error?: string }>(r, "id");
      if (!told) throw new Error("not ours");
      if (!told.id) { setKept(null); setError(told.error ?? "That did not go through. Try again."); return; }
      setKept(null);
      onDone(told.id);
      router.refresh();
    } catch {
      setKept(small);
      setError("No signal, so the photo is only on this phone. Keep this page open and try again.");
    } finally { setBusy(false); }
  };
  const pick = async (input: HTMLInputElement) => {
    const file = input.files?.[0];
    if (!file) return;
    setBusy(true);
    const small = await shrink(file, SIDE, BYTES).catch(() => null);
    input.value = "";
    if (small) return send(small);
    setBusy(false);
    setError("This phone could not read that picture. Try another one.");
  };
  return (
    <div className={first ? "mt-3 space-y-4" : undefined}>
      {first && (
        <>
          <p className="text-lg leading-snug">Take the photo you would post anyway. Then mark the whole case at once, or tap each card and say which one it is. Visitors tap the photo to see what they are looking at, and ask about the rest.</p>
          <p className="leading-snug"><b>Keep faces and price stickers out of it.</b> Visitors see it only while the doors are open.</p>
          <p className="leading-snug">Nothing in the glass yet? <Link href={`/my-shows/${slug}/glass`} className="font-bold underline underline-offset-4">Lay out my case</Link> first.</p>
        </>
      )}
      <label className={cx(buttonClass({ variant: first ? "primary" : "secondary", size: first ? "lg" : "md" }), "cursor-pointer focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-focus", busy && "opacity-55")}>
        {busy ? "Saving the photo…" : first ? "Take or pick a photo" : replace ? "New photo in its place" : "Add a photo"}
        <input type="file" accept="image/*" className="sr-only" disabled={busy} onChange={(e) => void pick(e.target)} />
      </label>
      {error && <Notice tone="error" className="mt-2"><p>{error}</p>{kept && <Button size="sm" variant="secondary" className="mt-2 min-h-11" disabled={busy} onClick={() => void send(kept)}>Send it now</Button>}</Notice>}
    </div>
  );
}
