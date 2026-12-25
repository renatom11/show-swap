"use client";

import Link from "@/components/Link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { CardFace } from "@/components/CardFace";
import { cx } from "@/components/cx";
import { cardGradeLine, cardSetLine, plural } from "@/components/format";
import { MarketValue } from "@/components/MarketValue";
import { Instead } from "@/components/search/Instead";
import { useLook } from "@/components/search/useLook";
import { Button, Checkbox, Notice } from "@/components/ui";
import { Camera, buzz, type Flash } from "@/components/scan/Camera";
import { TypeIn } from "@/components/scan/TypeIn";
import { MissingNote } from "@/components/missing/MissingNote";
import type { LastKnown, NoCert, PackDo, ScanCard } from "@/lib/data";
import type { ShowPhase } from "@/lib/format";
import { normalizeText } from "@/lib/db/text";
import { Steady, normCert, readCode, type RawCode, type Seen } from "@/lib/scan/cert";
import type { MissingNotice } from "@/lib/scan/missing";
import type { ShowCardStatus } from "@/lib/types";
import { setCardAction } from "../../actions";
import type { BoxDeskData } from "../boxes/desk";
import { useWhere } from "../boxes/useWhere";
import { useOutbox } from "../pack/outbox";
import { copiesOf, isHeld, rowsNow, whoTook, whoTookIt, type Held } from "../pack/ticks";
import { missingByCodeAction, sawMissingAction, setCertAction, whoseSlabAction, type Elsewhere } from "./actions";
import { unpackDesk, type PackedDesk } from "./desk";
import { inCase, isGone, modesFor, onScan, progressOf, undoOf, type Dest, type Mode } from "./moment";
import { StillOut } from "./StillOut";
import { stillOut } from "./out";

const FLASH_MS = 1100;
const HERE: Record<Mode, string> = { pack: "Every slab you point at is ticked into the box.", table: "Point at a slab to sell, hold or move it.", up: "Every slab you point at is ticked back into the box." };

/** What the screen below the camera is about. */
type Subject =
  | { kind: "card"; id: number; /** Done by the scan itself, and what takes it back. */ undo: PackDo | null; text: string }
  | { kind: "maybe"; ids: number[]; code: string }
  | { kind: "unknown"; code: string; cert: string; grader: string }
  | null;

export interface ScanDeskProps {
  desk: PackedDesk;
  slug: string;
  phase: ShowPhase;
  first: Mode;
  /** A card to begin with: the one that was just added. */
  open?: number;
  /** Whether this site keeps things for use without signal. */
  offline: boolean;
  /** What is known last about each card in the case. */
  last: Record<number, LastKnown>;
  /** Cards of theirs with somebody else's notice about the very slab. */
  notices: Record<number, MissingNotice>;
  /** How the vendor's boxes are sorted, if they said so. */
  boxes: BoxDeskData | null;
  /** Opened over the packing list: nothing but packing, and a way back. */
  onClose?: () => void;
}

export function ScanDesk({ desk: packed, slug, phase, first, open, offline, last, notices, boxes, onClose }: ScanDeskProps) {
  const router = useRouter();
  const desk = useMemo(() => unpackDesk(packed), [packed]);
  const { state: box, tick, clearError, retry } = useOutbox(desk.show_vendor_id, slug);
  const [mode, setMode] = useState<Mode>(first);
  const [dest, setDest] = useState<Dest>("plan");
  const [addNew, setAddNew] = useState(false);
  const [subject, setSubject] = useState<Subject>(() => (open && desk.cards.some((c) => c.card_id === open) ? { kind: "card", id: open, undo: null, text: "" } : null));
  const [count, setCount] = useState(0);
  const [flash, setFlash] = useState<Flash | null>(null);
  const [error, setError] = useState("");
  const [ask, setAsk] = useState<PackDo | null>(null);
  const [saving, startSaving] = useTransition();
  /** A hold that is on its way, until the page has been read again. */
  const [held, setHeld] = useState<{ readAt: string; id: number; status: ShowCardStatus } | null>(null);
  const steady = useRef(new Steady<ScanCard>());
  const flashes = useRef(0);

  const cards = useMemo(() => {
    const now = rowsNow(desk.cards, box, desk.read_at);
    return held?.readAt === desk.read_at ? now.map((c) => (c.card_id === held.id ? { ...c, status: held.status } : c)) : now;
  }, [desk, box, held]);
  const unsent = useMemo(() => new Set(box.queue.map((t) => t.cardId)), [box.queue]);
  const where = useWhere(boxes, slug, cards);

  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(null), FLASH_MS);
    return () => clearTimeout(t);
  }, [flash]);
  useEffect(() => {
    // The QR reader is kept for scanning without signal, and the service worker is what hands it out then.
    if (offline) navigator.serviceWorker?.register("/sw.js", { updateViaCache: "none" }).catch(() => {});
  }, [offline]);

  // At the table the next tap may need what the server made of the last one, such as the page to hand the card over.
  const answered = mode === "table" && !box.queue.length ? box.saved.at(-1)?.clock : undefined;
  useEffect(() => { if (answered !== undefined) router.refresh(); }, [answered, router]);

  const show = (tone: Flash["tone"], title: string, text = "") => { flashes.current++; setFlash({ id: flashes.current, tone, title, text }); buzz(tone); };

  /** A slab was recognised, by camera or by number. */
  const recognise = (c: ScanCard) => {
    const n = notices[c.card_id];
    // It waits for a yes, so that the notice is read before the slab is in a case.
    const r = onScan(c, mode, { dest, addNew: addNew && !n });
    show(n && r.tone === "good" ? "again" : r.tone, c.name, r.text);
    if (n) void sawMissingAction([n.id]).catch(() => {});
    // The same card, put down and picked up again: what was being asked about it, and the undo, stay.
    if (!r.do && subject?.kind === "card" && subject.id === c.card_id) return;
    setAsk(null);
    setError("");
    if (r.do) {
      tick?.([c.card_id], r.do);
      setCount((n) => n + 1);
    }
    setSubject({ kind: "card", id: c.card_id, undo: r.do && undoOf(r.do, c), text: r.text });
  };
  const act = (s: Seen<ScanCard>) => {
    if (s.match.sure) return recognise(s.match.cards[0]);
    setAsk(null);
    setError("");
    if (s.match.cards.length) {
      show("again", "Is it this one?");
      return setSubject({ kind: "maybe", ids: s.match.cards.map((c) => c.card_id), code: s.code.text });
    }
    // An address of some other site with a number in it is not a slab.
    if (!s.reading.plain || !s.reading.certs.length) return;
    show("stop", "Not in your collection");
    setSubject({ kind: "unknown", code: s.code.text, cert: s.reading.certs[0], grader: s.reading.grader });
  };
  const onCodes = (codes: RawCode[], now: number) => {
    const s = steady.current.next(codes, cards, now);
    if (s) act(s);
  };

  const does = (c: ScanCard, what: PackDo, sure = false, held: Held = false) => {
    if ((what === "sold" || what === "traded") && isHeld(c) && !sure) return setAsk(what);
    setAsk(null);
    const sale = what === "sold" || what === "traded" || what === "unsold", n = sale ? copiesOf(c) : undefined;
    tick?.([c.card_id], what, { n, held });
    const undo = undoOf(what, c);
    setSubject({ kind: "card", id: c.card_id, undo, text: n && n > 1 && what !== "unsold" ? `One marked ${what}. ${n - 1} left` : "" });
    if (mode !== "table" && (what === "floor" || what === "behind") && c.state !== "packed") setCount((n) => n + 1);
  };
  /** Of several copies `aside` are put aside, and the page read again says how it is. */
  const setHold = (c: ScanCard, status: "reserved" | "available", aside?: number) => startSaving(async () => {
    if (aside === undefined) setHeld({ readAt: desk.read_at, id: c.card_id, status });
    const r = await setCardAction(c.show_card_id!, aside === undefined ? { status } : { aside }).catch(() => ({ ok: false, message: "No signal, so the hold was not saved. Try again in a moment." }));
    if (!r.ok) { setHeld(null); setError(r.message); }
    router.refresh();
  });

  const modes = onClose ? modesFor(phase).filter((m) => m.mode !== "table") : modesFor(phase);
  const progress = mode === "table" ? null : progressOf(cards, mode);
  const few = mode === "up" && progress ? stillOut(cards.some((c) => c.back), progress.left.map((c) => ({ ...c, cert: true }))) : [];
  const card = subject?.kind === "card" ? cards.find((c) => c.card_id === subject.id) : undefined;

  return (
    <div>
      {modes.length > 1 && (
        <div role="group" aria-label="What you are doing" className="mb-3 flex overflow-hidden rounded-lg border-2 border-line-strong bg-surface">
          {modes.map((m, i) => (
            <button
              key={m.mode} type="button" aria-pressed={mode === m.mode} onClick={() => { setMode(m.mode); setSubject(null); setCount(0); steady.current.reset(); }}
              className={cx("min-h-12 min-w-0 flex-1 touch-manipulation px-1 text-[min(0.875rem,5vw)] leading-tight font-bold -outline-offset-3 md:text-base", i > 0 && "border-l-2 border-line-strong", mode === m.mode ? "bg-ink text-bg" : "hover:bg-sunken")}
            >
              {m.label}
            </button>
          ))}
        </div>
      )}
      <Camera onCodes={onCodes} flash={flash} why={`${HERE[mode]} Your browser will ask to use the camera. Nothing is recorded or sent.`} />

      {box.trouble === "offline" && box.queue.length > 0 && (
        <p role="status" className="mt-3 flex items-center justify-between gap-3 rounded-lg bg-reserved-bg px-3 py-1 text-sm font-semibold text-reserved-fg">
          <span>No signal. {plural(box.queue.length, "tick")} kept on this phone. Go on scanning.</span>
          <button type="button" className="min-h-10 shrink-0 underline underline-offset-4" onClick={retry}>Try now</button>
        </p>
      )}
      {box.trouble === "signed_out" && box.queue.length > 0 && (
        <p role="status" className="mt-3 rounded-lg bg-reserved-bg px-3 py-2 text-sm font-semibold text-reserved-fg">
          You are signed out. {plural(box.queue.length, "tick")} kept on this phone. <Link href={`/signin?next=${encodeURIComponent(`/my-shows/${slug}/scan`)}`} className="underline underline-offset-4">Sign in</Link>
        </p>
      )}
      {(error || box.error) && (
        <Notice tone="error" className="mt-3">{error || box.error} <button type="button" className="font-bold underline underline-offset-4" onClick={() => { setError(""); clearError?.(); }}>OK</button></Notice>
      )}

      <div className="mt-3 empty:hidden" data-subject={subject?.kind}>
        {subject?.kind === "card" && card && (
          <Result
            key={card.card_id} card={card} goes={where(card.card_id)} notice={notices[card.card_id]} mode={mode} live={phase === "live"} slug={slug} unsent={unsent.has(card.card_id)} saving={saving} text={subject.text} ask={ask} addNew={addNew} onAddNew={setAddNew}
            onDo={(what, sure, held) => does(card, what, sure, held)} onHold={(s, n) => setHold(card, s, n)} onNo={() => setAsk(null)}
            onUndo={subject.undo ? () => { tick?.([card.card_id], subject.undo!, subject.undo === "unsold" ? { n: copiesOf(card) } : undefined); if (mode !== "table") setCount((n) => Math.max(0, n - 1)); setSubject({ ...subject, undo: null, text: "Taken back" }); } : undefined}
          />
        )}
        {subject?.kind === "maybe" && (
          <section className="rounded-xl border-2 border-ink bg-surface p-3">
            <h2 className="type-title text-lg">Is it {subject.ids.length === 1 ? "this one" : "one of these"}?</h2>
            <p className="text-sm text-muted wrap-anywhere">The code reads “{subject.code.slice(0, 80)}”, which is not quite the cert number you have. Compare it with the label.</p>
            <ul className="mt-2 space-y-2">
              {subject.ids.flatMap((id) => cards.find((c) => c.card_id === id) ?? []).slice(0, 5).map((c) => (
                <li key={c.card_id}>
                  <Button variant="secondary" block className="justify-between! text-left" onClick={() => recognise(c)}>
                    <span className="min-w-0 wrap-anywhere">{c.name} {cardGradeLine(c)}</span><span className="type-number shrink-0">{c.cert}</span>
                  </Button>
                </li>
              ))}
            </ul>
            <Button variant="ghost" size="sm" onClick={() => setSubject(null)} className="mt-1 px-0!">No, neither</Button>
          </section>
        )}
        {subject?.kind === "unknown" && <Unknown key={subject.cert} code={subject.code} cert={subject.cert} grader={subject.grader} slug={slug} noCert={desk.noCert} onSaved={() => { steady.current.reset(); setSubject(null); }} />}
      </div>

      {progress && (
        <div className="mt-3 flex items-baseline justify-between gap-3" aria-live="polite">
          <p><b className="type-number text-2xl">{progress.done} of {progress.total}</b> <b>slabs {mode === "pack" ? "in the box" : "back in the box"}</b></p>
          {count > 0 && <p className="shrink-0 text-sm text-muted">{count} just now</p>}
        </div>
      )}
      {mode === "pack" && (
        <div role="group" aria-label="Where packed cards go" className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-1.5 text-sm">
          <span className="mr-1 font-bold">They go</span>
          {([["plan", "Where planned"], ["floor", "Floor"], ["behind", "Behind"]] as const).map(([d, label]) => (
            <button key={d} type="button" aria-pressed={dest === d} onClick={() => setDest(d)} className={cx("min-h-11 rounded-full border-2 px-3.5 font-bold", dest === d ? "border-ink bg-ink text-bg" : "border-line-strong bg-surface hover:border-ink")}>{label}</button>
          ))}
        </div>
      )}

      <TypeIn
        cards={cards} keyOf={(c) => c.card_id} onPick={recognise} whose="your cards" note={(c) => (isGone(c) ? c.status : inCase(c) ? "" : "not in this case")}
        none={(typed) => <Button variant="secondary" size="sm" className="mt-2" onClick={() => { const r = readCode(typed); setSubject({ kind: "unknown", code: typed, cert: r.certs[0] ?? typed.trim(), grader: "" }); }}>Use it as a new cert number</Button>}
      />

      {mode === "up" && progress && (
        <StillOut slabs={few} last={last} slug={slug} onDo={(id, what) => { const c = cards.find((x) => x.card_id === id); if (c) does(c, what); }} />
      )}
      {progress && progress.left.length > 0 && !few.length && (
        <details className="mt-4 rounded-xl border border-line bg-surface">
          <summary className="flex min-h-12 items-center px-3 font-bold">{plural(progress.left.length, "slab")} {mode === "pack" ? "not in the box yet" : "still out"}</summary>
          <ul className="divide-y divide-line border-t border-line">
            {progress.left.map((c) => (
              <li key={c.card_id} className="px-3 py-2 leading-tight">
                <b className="wrap-anywhere">{c.name}</b> <span className="type-number text-muted">{cardGradeLine(c)}</span>
                <span className={cx("block text-sm", c.promised.length ? "font-bold text-danger-text" : "text-muted")}>
                  {c.promised.length ? `Promised to ${c.promised.join(" and ")}` : mode === "up" ? (c.location === "behind_case" ? "Behind the case" : "On the floor") : (c.reasons[0] ?? cardSetLine(c))}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {progress && (
        <p className="mt-3 text-sm text-muted">
          Raw cards have no code. {onClose
            ? <button type="button" onClick={onClose} className="font-bold text-ink underline underline-offset-4">Tick them on the list</button>
            : <Link href={`/my-shows/${slug}/pack${mode === "up" ? "?way=home" : ""}`} className="font-bold text-ink underline underline-offset-4">Tick them on the list</Link>}.
        </p>
      )}
    </div>
  );
}

interface ResultProps {
  card: ScanCard;
  /** Its place in the vendor's boxes, "" if there is none. */
  goes: string;
  notice?: MissingNotice;
  mode: Mode;
  live: boolean;
  slug: string;
  unsent: boolean;
  saving: boolean;
  text: string;
  ask: PackDo | null;
  addNew: boolean;
  onAddNew: (on: boolean) => void;
  /** `held`: who took it, when somebody has it on hold. */
  onDo: (what: PackDo, sure?: boolean, held?: Held) => void;
  onHold: (status: "reserved" | "available", /** Several copies: how many are to be put aside. */ aside?: number) => void;
  onNo: () => void;
  onUndo?: () => void;
}

/** One card and the few things that make sense with it at this moment. */
function Result({ card: c, goes, notice, mode, live, slug, unsent, saving, text, ask, addNew, onAddNew, onDo, onHold, onNo, onUndo }: ResultProps) {
  const gone = isGone(c), several = (c.copies ?? 1) > 1, one = c.promised.length === 1 && !c.open_trade;
  const inside = inCase(c);
  const lost = c.elsewhere && !inside;
  const here = inside && c.location !== "off_site";
  const base = `/my-shows/${slug}`;
  const why = c.here ? [`${c.here} is at your table and asks for it`, ...c.reasons] : c.reasons;
  const place = (what: "floor" | "behind", label: string, strong = false) => <Button key={what} variant={strong ? "primary" : "secondary"} onClick={() => onDo(what)}>{label}</Button>;

  const buttons = (() => {
    if (lost) return null;
    if (gone) {
      return (
        <>
          {c.show_card_id !== null && (unsent
            ? <Button disabled>Saving, then you can hand it over…</Button>
            : <Button href={`${base}/handover/${c.show_card_id}`} prefetch={false}>Hand it over</Button>)}
          <Button variant="secondary" onClick={() => onDo("unsold")}>Not {c.status} after all</Button>
        </>
      );
    }
    if (!inside) return mode === "up" ? null : <>{place("floor", mode === "pack" ? "Add it: floor" : "Put it on the floor", true)}{place("behind", mode === "pack" ? "Add it: behind" : "Behind the case")}</>;
    if (mode === "up") return c.back ? null : <Button onClick={() => onDo("back")}>Back in the box</Button>;
    if (mode === "pack" || !live) {
      const packed = c.state === "packed";
      return (
        <>
          {(["floor", "behind"] as const).map((w) => {
            const on = packed && c.location === (w === "floor" ? "on_floor" : "behind_case");
            return <Button key={w} variant={on ? "primary" : "secondary"} aria-pressed={on} onClick={() => { if (!on) onDo(w); }}>{on && "✓ "}{w === "floor" ? "Floor" : "Behind"}</Button>;
          })}
          {mode === "table" && !c.promised.length && c.state !== "home" && <Button variant="secondary" onClick={() => onDo("home")}>Leave it home</Button>}
        </>
      );
    }
    if (!here) return <>{place("floor", "Put it on the floor", true)}{place("behind", "Behind the case")}</>;
    const move = c.location === "behind_case" ? place("floor", "Move to the floor") : place("behind", "Move behind");
    if (c.lot) return <><Button href={`/shows/${slug}/lots/${c.lot.lot_id}`}>See the lot</Button>{move}</>;
    if (c.intent === "pc") return <>{c.show_card_id !== null && <Button href={`${base}/stamp/${c.show_card_id}`} prefetch={false}>Show the stamp code</Button>}{move}</>;
    return (
      <>
        {onUndo && !unsent && c.went && c.went.last > 0 && <Button href={`${base}/handover/${c.went.last}`} prefetch={false} className="col-span-2">Hand over the one that went</Button>}
        <Button onClick={() => onDo("sold")}>Sold</Button>
        <Button onClick={() => onDo("traded")}>Traded</Button>
        {c.status === "available" && c.show_card_id !== null && <Button variant="secondary" disabled={saving} onClick={() => onHold("reserved", several ? (c.aside ?? 0) + 1 : undefined)}>{several ? (c.aside ? "Hold another" : "Hold one") : "Hold it"}</Button>}
        {several && c.aside ? <Button variant="secondary" disabled={saving} onClick={() => onHold("available", c.aside! - 1)}>Let one go</Button> : null}
        {!several && c.status === "reserved" && !c.promised.length && <Button variant="secondary" disabled={saving} onClick={() => onHold("available")}>Let the hold go</Button>}
        {move}
      </>
    );
  })();

  const state = lost ? "Sold or traded at another show"
    : gone ? (mode === "table" ? `Marked ${c.status}` : `Marked ${c.status}, but it is in your hand`)
    : !inside ? (mode === "up" ? "Not in this show’s case, so there is nothing to tick" : "Not in your case for this show yet")
    : ((mode !== "table" || text.startsWith("One marked")) && text) || (c.lot ? `In the lot “${c.lot.name}”: sold as a whole` : c.status === "reserved" && !c.promised.length ? "On hold" : here ? (c.location === "behind_case" ? "Behind the case" : "On the floor") : "Not at the show");
  return (
    <section aria-label={c.name} className={cx("overflow-hidden rounded-xl border-2 bg-surface", onUndo ? "border-primary" : "border-ink")}>
      <div className="flex flex-wrap gap-3 p-3">
        <CardFace card={c} compact className="w-14! shrink-0 self-start" />
        <div className="min-w-0 flex-1 basis-32" aria-live="polite">
          <h2 className="leading-tight font-bold wrap-anywhere">{c.name} <span className="type-number text-muted">{cardGradeLine(c)}</span></h2>
          <p className="text-sm text-muted wrap-anywhere">{cardSetLine(c)}</p>
          {several && <p className="text-sm font-bold">{c.copies} copies{c.aside ? `, ${c.aside + c.promised.length} on hold` : ""}</p>}
          <p className="mt-1 font-bold">{state}{unsent && <span className="font-normal text-muted"> · not sent yet</span>}</p>
        </div>
        <div className="flex shrink-0 flex-col items-end">
          <MarketValue value={c.value} layout="stack" />
          {onUndo && !gone && <button type="button" onClick={onUndo} className="mt-1 min-h-11 px-1 font-bold underline decoration-2 underline-offset-4">Undo</button>}
        </div>
      </div>
      {/* Below, over the whole width: with large text there is no room beside the picture. */}
      {goes && !gone && <p className="px-3 pb-3 leading-snug wrap-anywhere" data-goes>Goes in {goes}</p>}
      {!gone && why.length > 0 && <ul className="px-3 pb-3 leading-snug">{why.slice(0, 3).map((w, i) => <li key={w} className={cx("wrap-anywhere", i === 0 ? "font-bold" : "text-sm")}>{w}</li>)}</ul>}
      {notice && <MissingNote notice={notice} forCase={inside ? undefined : slug} className="mx-3 mb-3" />}
      {ask ? (
        <div role="group" aria-label="Confirm" className="border-t-2 border-ink bg-sunken p-3">
          <p className="text-sm font-bold">{!several ? whoTookIt(c.promised.join(" and ")) : whoTook(c.promised, one, c.aside)}</p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {(several ? one : c.promised.length > 0) && <Button className="col-span-2 wrap-anywhere" onClick={() => onDo(ask, true, one || c.promised.length === 1 || undefined)}>{c.promised.join(" and ")}</Button>}
            {several && c.aside ? <Button className="col-span-2" onClick={() => onDo(ask, true, "aside")}>One I put aside</Button> : null}
            <Button variant="secondary" onClick={onNo}>{c.promised.length ? "Leave it" : "Not yet"}</Button>
            <Button onClick={() => onDo(ask, true, c.promised.length ? "other" : undefined)}>{c.promised.length ? "Somebody else" : several ? "Another one" : `Mark ${ask}`}</Button>
          </div>
        </div>
      ) : buttons && <div className="grid grid-cols-2 gap-2 border-t-2 border-line p-2.5">{buttons}</div>}
      {mode === "pack" && !inside && !lost && !gone && c.intent !== "pc" && (
        <div className="px-3 pb-2"><Checkbox label="Add the next new ones without asking" checked={addNew} onChange={(e) => onAddNew(e.target.checked)} /></div>
      )}
    </section>
  );
}

const PICKS = 8;
/** A number that is on none of their cards. */
function Unknown({ code, cert, grader, slug, noCert, onSaved }: { code: string; cert: string; grader: string; slug: string; noCert: NoCert[]; onSaved: () => void }) {
  const router = useRouter();
  const [theirs, setTheirs] = useState<Elsewhere[]>([]);
  const [missing, setMissing] = useState<MissingNotice[]>([]);
  const [find, setFind] = useState("");
  const [message, setMessage] = useState("");
  const [saving, start] = useTransition();
  useEffect(() => {
    let alive = true;
    whoseSlabAction(slug, code).then((t) => { if (alive) setTheirs(t); }, () => {});
    missingByCodeAction(cert, grader).then((n) => { if (alive) setMissing(n); }, () => {});
    return () => { alive = false; };
  }, [slug, code, cert, grader]);
  const right = useMemo(() => noCert.filter((c) => !grader || !c.grader || c.grader.toUpperCase() === grader).map((c) => ({ ...c, name: c.title, set_name: "", variant: "", category: "" })), [noCert, grader]);
  const { found: mine, meant, only } = useLook(right, (c) => ` ${normalizeText(c.title)} `, find);
  const add = new URLSearchParams({ cert, ...(grader && { grader }), scan: slug });
  const pick = (id: number) => start(async () => {
    const r = await setCertAction(id, cert).catch(() => ({ ok: false, message: "No signal, so it was not saved. Try again in a moment." }));
    if (r.ok) { router.refresh(); onSaved(); } else setMessage(r.message);
  });
  return (
    <section className="rounded-xl border-2 border-ink bg-surface p-3">
      <h2 className="type-title text-lg">{theirs.length ? "Not one of yours" : "You have no card with this number"}</h2>
      <p className="mt-0.5">{grader || "Cert"} <b className="type-number text-lg">{cert}</b>. Is that what the label says?</p>
      {missing.map((n) => <MissingNote key={n.id} notice={n} checkLabel={!grader} className="mt-2" />)}
      {theirs.map((t) => (
        <Button key={t.href} href={t.href} block className="mt-2">{t.name}: {t.vendor}{t.booth && `, booth ${t.booth}`}</Button>
      ))}
      <Button href={`/cards/new?${add}`} variant={theirs.length ? "secondary" : "primary"} block className="mt-2">Add it to my cards</Button>
      {noCert.length > 0 && normCert(cert) !== "" && (
        <details className="mt-2">
          <summary className="flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">I have it already, without its number</summary>
          {noCert.length > PICKS && (
            <input type="search" aria-label="Find the card" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find the card" autoComplete="off" className="mb-2 h-12 w-full rounded-lg border-2 border-line-strong bg-surface px-3 text-base text-ink placeholder:text-muted" />
          )}
          {meant && <Instead q={find.trim()} meant={meant} back={only} />}
          <ul className="divide-y divide-line rounded-lg border border-line">
            {mine.slice(0, PICKS).map((c) => (
              <li key={c.card_id}><button type="button" disabled={saving} onClick={() => pick(c.card_id)} className="min-h-12 w-full px-3 py-2 text-left font-bold wrap-anywhere -outline-offset-3 hover:bg-sunken disabled:opacity-55">{c.title}</button></li>
            ))}
            {!mine.length && <li className="px-3 py-2 text-muted">No graded card without a number matches.</li>}
          </ul>
        </details>
      )}
      {message && <Notice tone="error" className="mt-2">{message}</Notice>}
      <p className="mt-2 text-sm text-muted">ShowSwap only reads the number. It does not check whether a slab is genuine.</p>
    </section>
  );
}
