"use client";

import { SameDay } from "@/components/SameDay";
import { together } from "@/lib/same-day";
import { SoldList, SoldToday } from "../../_components/SoldList";
import Link from "@/components/Link";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { CardFace } from "@/components/CardFace";
import { cx } from "@/components/cx";
import { HowMany } from "@/components/HowMany";
import { piecesOf, piecesToo } from "@/lib/several";
import { cardGradeLine, cardSetLine, formatPrice, plural } from "@/components/format";
import { Instead } from "@/components/search/Instead";
import { useLook } from "@/components/search/useLook";
import { Button } from "@/components/ui";
import { ScanButton } from "@/components/scan/ScanLink";
import type { Gone, PackDo } from "@/lib/data";
import { isAsked, isOwn } from "@/lib/pricing/types";
import { unpackRows, type PackedRows } from "@/lib/rows";
import { cardSearchText } from "@/lib/db/text";
import type { ShowPhase } from "@/lib/format";
import { MissingNote } from "@/components/missing/MissingNote";
import type { MissingNotice } from "@/lib/scan/missing";
import { ScanDesk, type ScanDeskProps } from "../scan/ScanDesk";
import { StillOut } from "../scan/StillOut";
import { stillOut } from "../scan/out";
import type { PackedDesk } from "../scan/desk";
import type { BoxDeskData } from "../boxes/desk";
import { useWhere } from "../boxes/useWhere";
import { homeUnsaid } from "../HomeNote";
import { useOutbox } from "./outbox";
import { copiesOf, isHeld, rowsNow, whoTook, whoTookIt, type Held, type PackRow } from "./ticks";

type Way = "show" | "home";
interface Section { key: string; title: string; hint: string; bulk?: string }

const SECTIONS: Record<Way, Section[]> = {
  show: [
    { key: "must", title: "Has to be in the box", hint: "You said yes to these. Leaving one behind breaks a promise." },
    { key: "asked", title: "People want to see these", hint: "Most wanted first." },
    { key: "suggest", title: "Not in your case yet", hint: "In your collection, and people at this show are hunting them. One tap adds the card to your case." },
    { key: "rest", title: "The rest of your case", hint: "Nobody has asked for these yet.", bulk: "in the box" },
    { key: "packed", title: "In the box", hint: "" },
    { key: "stay", title: "Staying home", hint: "" },
  ],
  home: [
    { key: "promised", title: "Still promised to someone", hint: "Did they come by? If the card is gone, say so." },
    { key: "call", title: "On last call today", hint: "Nobody took these. Put them away first.", bulk: "back in the box" },
    { key: "behind", title: "Behind the case", hint: "The ones that get left under a table." },
    { key: "floor", title: "On the floor", hint: "", bulk: "back in the box" },
    { key: "back", title: "Back in the box", hint: "" },
  ],
};
/** Finished rows start folded away. */
const DONE = new Set(["packed", "stay", "back"]);
/** A long tail nobody asked for starts folded too: one button ticks it all. */
const FOLD_OVER = 15;
/** Rows a section starts with, and how many more a tap brings. What was promised is always there in full. */
const FIRST = 8, STEP = 60;
const FULL = new Set(["must", "promised"]);

/** Said of one copy, when there are several. */
const SALE = new Set<PackDo>(["sold", "traded", "unsold"]);
const isGone = (r: PackRow) => r.status === "sold" || r.status === "traded";
const decided = (r: PackRow, way: Way) => (way === "show" ? r.state !== "todo" : r.back || isGone(r));

/** Promised to somebody, on the site or at the table. */
const keptFor = (r: PackRow) => r.promised.length + (r.put ?? 0);

function sectionOf(r: PackRow, way: Way): string {
  if (way === "home") {
    if (isGone(r)) return "gone";
    return r.back ? "back" : keptFor(r) ? "promised" : r.last_call ? "call" : r.location === "behind_case" ? "behind" : "floor";
  }
  if (isGone(r)) return "gone";
  return r.state === "packed" ? "packed" : r.state === "home" ? "stay" : r.group;
}

export interface PackListProps {
  way: Way;
  rows: PackedRows<PackRow>;
  slug: string;
  /** What went today, in words. */
  sold: string;
  showVendorId: number;
  /** When the server read `rows`. Ticks saved later are laid over them. */
  readAt: string;
  /** Cards already sold or traded. */
  gone: readonly Gone[];
  /** For pointing at slabs. It is here, and not on a page of its own, so that it opens without signal once the list is open. */
  desk: PackedDesk;
  phase: ShowPhase;
  offline: boolean;
  last: ScanDeskProps["last"];
  notices: ScanDeskProps["notices"];
  boxes: BoxDeskData | null;
}

export function PackList({ way, rows: packed, slug, showVendorId, readAt, gone, desk, phase, sold, offline, last, notices, boxes }: PackListProps) {
  const { state: box, tick, clearError, answer, retry } = useOutbox(showVendorId, slug);
  const rows = useMemo(() => unpackRows(packed), [packed]);
  // Rows keep the place they had when the page opened. If a ticked row jumped away, the second half of a double tap would
  // land on the next card.
  const [placed, setPlaced] = useState(() => new Map(rows.map((r) => [r.card_id, sectionOf(r, way)])));
  const [folds, setFolds] = useState<Record<string, boolean>>({});
  const [shown, setShown] = useState<Record<string, number>>({});
  const [find, setFind] = useState("");
  const [ask, setAsk] = useState<{ cardId: number; what: PackDo } | null>(null);
  /** The first card left at home, where it says once that visitors still find it. */
  const [homed, setHomed] = useState(0);
  const [scanning, setScanning] = useScanOver();
  const [bulk, setBulk] = useState<{ section: string; ids: number[] } | null>(null);

  const now = useMemo(() => rowsNow(rows, box, readAt), [rows, box, readAt]);
  const unsent = useMemo(() => new Set(box.queue.map((t) => t.cardId)), [box.queue]);
  const where = useWhere(boxes, slug, now);

  const place = (r: PackRow) => placed.get(r.card_id) ?? sectionOf(r, way);
  // The rules of every other search here: "psa 9" is grade 9, not a PSA 10 numbered 9/102.
  const searching = find.trim() !== "";
  const { found, meant, only } = useLook(now, (r) => cardSearchText({ cert_number: "", ...r }), find);

  const send = (r: PackRow, what: PackDo, held: Held = false, took?: number) => {
    if (what === "home" && homeUnsaid(slug)) setHomed(r.card_id);
    tick?.([r.card_id], what, SALE.has(what) ? { n: copiesOf(r), held, ...(took && { took }) } : undefined);
  };
  const act = (r: PackRow, what: PackDo) => {
    if (what === "home" && r.promised.length && r.state !== "home") return setAsk({ cardId: r.card_id, what });
    if ((what === "sold" || what === "traded") && isHeld(r) && !isGone(r)) return setAsk({ cardId: r.card_id, what });
    setAsk(null);
    send(r, what);
  };
  const bulkDo = (r: PackRow): PackDo => (way === "home" ? "back" : r.location === "behind_case" ? "behind" : "floor");

  // Suggestions are an offer, not part of the job, until they are taken.
  const job = now.filter((r) => (way === "show" ? r.state !== "home" && !(r.group === "suggest" && r.state === "todo") : true) && !isGone(r));
  const done = job.filter((r) => decided(r, way)).length;
  const left = job.length - done, leftPieces = piecesToo(left, piecesOf(job.filter((r) => !decided(r, way)).map((r) => ({ quantity: r.copies ?? 1 }))));
  const promises = job.filter((r) => !decided(r, way) && (way === "show" ? r.group === "must" : keptFor(r) > 0)).length;
  const wentNow: readonly Gone[] = [...now.filter(isGone).map((r) => ({ show_card_id: r.show_card_id ?? 0, name: r.name, status: r.status as Gone["status"] })), ...gone], goneNow = wentNow.length;
  const movable = now.filter((r) => sectionOf(r, way) !== place(r) && decided(r, way)).length;
  const certs = new Set(unpackRows(desk.cards).map((c) => c.card_id));
  const few = way === "home" ? stillOut(now.some((r) => r.back), job.filter((r) => r.grader !== "" && !r.back).map((r) => ({ ...r, cert: certs.has(r.card_id) }))) : [];
  const tidy = () => { setPlaced(new Map(now.map((r) => [r.card_id, sectionOf(r, way)]))); setAsk(null); setBulk(null); };

  return (
    <div>
      <label htmlFor="pack-find" className="sr-only">Find the card in your hand</label>
      <div className="relative">
      <input
        id="pack-find" type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find the card in your hand"
        autoComplete="off" enterKeyHint="search"
        className="h-12 w-full rounded-lg border-2 border-line-strong bg-surface pr-24 pl-3 text-base text-ink placeholder:text-muted hover:border-ink"
      />
        <ScanButton onClick={() => setScanning(true)} />
      </div>
      {scanning && (
        <ScanOver onClose={() => setScanning(false)}>
          <ScanDesk desk={desk} slug={slug} phase={phase} first={way === "home" ? "up" : "pack"} offline={offline} last={last} notices={notices} boxes={boxes} onClose={() => setScanning(false)} />
        </ScanOver>
      )}
      {meant && <Instead q={find.trim()} meant={meant} back={only} className="mt-3" />}
      {searching && found.length === 0 && <p className="mt-6 rounded-xl border-2 border-dashed border-line-strong px-4 py-8 text-center text-muted">No card on this list matches.</p>}

      {SECTIONS[way].map((s) => {
        const mine = found.filter((r) => place(r) === s.key);
        if (!mine.length) return null;
        const open = searching || (folds[s.key] ?? !(DONE.has(s.key) || (s.bulk && mine.length > FOLD_OVER)));
        const most = shown[s.key] ?? (FULL.has(s.key) ? mine.length : FIRST);
        const todo = mine.filter((r) => !decided(r, way));
        const undoable = bulk?.section === s.key ? bulk.ids : [];
        return (
          <section key={s.key} aria-labelledby={`pack-${s.key}`} className="mt-7">
            <div className="flex items-end justify-between gap-3 border-b-2 border-ink pb-1.5">
              <div className="min-w-0">
                <h2 id={`pack-${s.key}`} className="type-title text-xl">{s.title} <span className="type-number rounded bg-sunken px-1.5 text-base">{mine.length}</span></h2>
                {s.hint && <p className="text-sm text-muted">{s.hint}</p>}
              </div>
              {(DONE.has(s.key) || (s.bulk && mine.length > FOLD_OVER)) && !searching && (
                <button type="button" aria-expanded={open} onClick={() => setFolds({ ...folds, [s.key]: !open })} className="min-h-11 shrink-0 px-2 font-bold underline decoration-2 underline-offset-4">
                  {open ? "Hide" : "Show"}
                </button>
              )}
            </div>
            {s.bulk && !searching && (todo.length > 1 || undoable.length > 0) && (
              <div className="mt-3">
                {undoable.length > 0 ? (
                  <Button
                    variant="secondary" block className="min-h-14!"
                    onClick={() => { tick?.(undoable, way === "home" ? "unback" : "undo"); setBulk(null); }}
                  >
                    Undo: {plural(undoable.length, "card")} not {s.bulk} after all
                  </Button>
                ) : (
                  <Button
                    variant="secondary" block className="min-h-14!"
                    onClick={() => {
                      const does = new Map(todo.map((r) => [r.card_id, bulkDo(r)]));
                      tick?.([...does.keys()], (id) => does.get(id)!);
                      // A second tap must not land on Undo.
                      setTimeout(() => setBulk({ section: s.key, ids: [...does.keys()] }), 700);
                    }}
                  >
                    All {todo.length} are {s.bulk}
                  </Button>
                )}
              </div>
            )}
            {open && (
              <ul className="mt-3 space-y-3">
                {mine.slice(0, most).map((r) => (
                  <Row
                    key={r.card_id} row={r} goes={(searching || r.promised.length > 0) && !isGone(r) ? where(r.card_id) : ""} notice={r.group === "suggest" ? notices[r.card_id] : undefined} way={way} slug={slug} unsent={unsent.has(r.card_id)} onDo={(what) => act(r, what)}
                    homed={homed === r.card_id && r.state === "home"}
                    ask={ask?.cardId === r.card_id ? ask.what : null}
                    onYes={(what, held, took) => { setAsk(null); send(r, what, held, took); }}
                    onNo={() => setAsk(null)}
                  />
                ))}
              </ul>
            )}
            {open && mine.length > most && (
              <Button variant="secondary" block className="mt-3" onClick={() => setShown({ ...shown, [s.key]: most + STEP })}>Show {mine.length - most > STEP ? `${STEP} more of ` : ""}the other {(mine.length - most).toLocaleString("en-US")}</Button>
            )}
          </section>
        );
      })}

      {way === "home" && !searching && goneNow > 0 && (
        <section aria-labelledby="pack-went" className="mt-7">
          <h2 id="pack-went" className="type-title scroll-mt-[calc(var(--header-h)+0.75rem)] border-b-2 border-ink pb-1.5 text-xl">Sold or traded <span className="type-number rounded bg-sunken px-1.5 text-base">{goneNow}</span></h2>
          <Went list={wentNow.slice(0, FOLD_OVER)} />
          {goneNow > FOLD_OVER && <details><summary className="flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">{goneNow - FOLD_OVER} more</summary><Went list={wentNow.slice(FOLD_OVER)} /></details>}
          {!offline && <p className="flex flex-wrap gap-x-5"><SoldToday slug={slug} n={sold} /><SoldList slug={slug} past={phase === "past"} /></p>}
        </section>
      )}
      {way === "home" && !searching && (
        <StillOut slabs={few} last={last} slug={slug} onLook={() => setScanning(true)} onDo={(id, what) => { const r = now.find((x) => x.card_id === id); if (r) act(r, what); }} />
      )}

      <div className="sticky bottom-[calc(var(--tabs-h)+0.5rem+env(safe-area-inset-bottom))] z-30 mt-8 rounded-xl border-2 border-ink bg-surface p-3 shadow-case md:bottom-4">
        {box.asks.length > 0 && <SameDay ask={together(box.asks.map((a) => a.ask))!} onAnswer={answer} className="mb-2 max-h-[60dvh] overflow-y-auto" />}
        {box.error && (
          <p role="alert" className="mb-2 flex items-center justify-between gap-3 rounded-lg bg-sold-bg px-3 py-1 text-sm font-semibold text-sold-fg">
            <span>{box.error}</span>
            <button type="button" className="min-h-10 shrink-0 underline underline-offset-4" onClick={clearError}>OK</button>
          </p>
        )}
        {box.trouble !== "" && box.queue.length > 0 && (
          <p role="status" className="mb-2 flex items-center justify-between gap-3 rounded-lg bg-reserved-bg px-3 py-1 text-sm font-semibold text-reserved-fg">
            {box.trouble === "offline" ? (
              <>
                <span>No signal. {plural(box.queue.length, "tick")} kept on this phone, sent as soon as it’s back.</span>
                <button type="button" className="min-h-10 shrink-0 underline underline-offset-4" onClick={retry}>Try now</button>
              </>
            ) : (
              <>
                <span>You are signed out. {plural(box.queue.length, "tick")} kept on this phone.</span>
                <Link href={`/signin?next=${encodeURIComponent(`/my-shows/${slug}/pack`)}`} className="flex min-h-10 shrink-0 items-center underline underline-offset-4">Sign in</Link>
              </>
            )}
          </p>
        )}
        <div className="flex items-center justify-between gap-3">
          <p className="min-w-0 leading-tight" aria-live="polite">
            <b className="type-number text-xl">{done} of {job.length}</b> <b>{way === "show" ? "packed" : "back in the box"}</b>
            <span className={cx("block text-sm", promises && way === "show" ? "font-bold text-danger-text" : "text-muted")}>
              {way === "show"
                ? promises ? `${plural(promises, "promise")} still not in the box`
                  : left ? `${plural(left, "card")}${leftPieces} to decide` : job.length ? "Everything is decided. Safe travels." : "Everything is staying home."
                : <>{left ? `${leftPieces ? plural(left, "card") + leftPieces : left} still on the table` : "Nothing left on the table"}{goneNow > 0 && <>{left ? ", " : ". "}{searching ? `${goneNow} sold or traded` : <a href="#pack-went" className="underline decoration-2 underline-offset-4">{goneNow} sold or traded</a>}</>}</>}
            </span>
            {few.length > 0 && <a href="#still-out" className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">{plural(few.length, "slab")} still out</a>}
          </p>
          {movable > 0 && <Button size="sm" variant="secondary" className="min-h-12! shrink-0" onClick={tidy}>Clear {movable} done</Button>}
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-sunken" aria-hidden="true">
          <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${job.length ? (100 * done) / job.length : 100}%` }} />
        </div>
      </div>
    </div>
  );
}

/** "Jordan sold", "Clemente out, Koufax in". */
function Went({ list }: { list: readonly Gone[] }) {
  return (
    <ul className="divide-y divide-line">
      {list.map((g) => (
        <li key={g.show_card_id} className="flex items-baseline justify-between gap-3 py-2">
          <span className="min-w-0 font-bold wrap-anywhere">{g.came ? `${g.name} out, ${g.came} in` : g.name}</span>
          <span className="shrink-0 text-muted">{g.status}</span>
        </li>
      ))}
    </ul>
  );
}

const SCAN_HASH = "#scan";
/** Over the list, with an entry in the browser's history, so that the phone's back button leads to the list and not away from it. */
function useScanOver(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!on) return;
    const back = () => { if (location.hash !== SCAN_HASH) setOn(false); };
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, [on]);
  return [on, (open) => {
    if (!open) return history.back();
    history.pushState(null, "", SCAN_HASH);
    setOn(true);
  }];
}
function ScanOver({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => { box.current?.showModal(); }, []);
  return (
    <dialog ref={box} aria-label="Scan slabs" onCancel={(e) => { e.preventDefault(); onClose(); }} className="m-0 h-dvh max-h-none w-full max-w-none overflow-y-auto overscroll-contain bg-bg text-ink">
      <div className="page max-w-2xl! pt-2!">
        <div className="mb-1 flex items-center justify-between gap-3">
          <h2 className="type-title text-xl">Scan slabs</h2>
          <button type="button" onClick={onClose} className="min-h-12 px-2 font-bold underline decoration-2 underline-offset-4">Back to the list</button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

const PACK: { what: PackDo; label: string; on: (r: PackRow) => boolean; planned: (r: PackRow) => boolean }[] = [
  { what: "floor", label: "Floor", on: (r) => r.state === "packed" && r.location === "on_floor", planned: (r) => r.location === "on_floor" },
  { what: "behind", label: "Behind", on: (r) => r.state === "packed" && r.location === "behind_case", planned: (r) => r.location === "behind_case" },
  { what: "home", label: "Home", on: (r) => r.state === "home", planned: () => false },
];
const UP: typeof PACK = [
  { what: "back", label: "In the box", on: (r) => r.back && !isGone(r), planned: () => false },
  { what: "sold", label: "Sold", on: (r) => r.status === "sold", planned: () => false },
  { what: "traded", label: "Traded", on: (r) => r.status === "traded", planned: () => false },
];

interface RowProps {
  row: PackRow;
  /** Its place in the vendor's boxes, for the card in their hand. */
  goes: string;
  /** Read before the card goes into the case. */
  notice?: MissingNotice;
  slug: string;
  way: Way;
  homed: boolean;
  /** The tick on it has not reached the server. */
  unsent: boolean;
  onDo: (what: PackDo) => void;
  ask: PackDo | null;
  /** `held`: who took it, when somebody has it on hold. */
  onYes: (what: PackDo, held?: Held, took?: number) => void;
  onNo: () => void;
}
function Row({ row: r, homed, goes, notice, way, slug, unsent, onDo, ask, onYes, onNo }: RowProps) {
  const set = decided(r, way);
  const buttons = way === "show" ? PACK : UP;
  const undo: PackDo = way === "show" ? "undo" : isGone(r) ? "unsold" : "unback";
  // Suggested cards belong to nobody's case yet: there is nothing to leave home.
  const shown = r.group === "suggest" && !set ? buttons.filter((b) => b.what !== "home") : buttons;
  const reasons = way === "show" ? r.reasons : keptFor(r) ? [...r.reasons.slice(0, keptFor(r)), ...(r.back ? [] : [r.location === "behind_case" ? "Behind the case" : "On the floor"])] : [];
  const people = r.askers === 1 ? "The person who asked" : `The ${r.askers} people who asked`;
  const told =
    way !== "show" || !r.askers ? ""
      : !set ? (r.waiting ? `${r.waiting === 1 ? "1 person is" : `${r.waiting} people are`} waiting for your answer` : "")
        : `${people} ${unsent ? "will hear" : r.askers === 1 ? "has been told" : "have been told"}: ${r.state === "packed" ? "it’s coming" : "staying home"}`;
  return (
    <li className={cx("overflow-hidden rounded-xl border-2 bg-surface", set ? "border-primary" : r.group === "must" || (way === "home" && keptFor(r)) ? "border-line-strong" : "border-line")}>
      <div className="flex flex-wrap gap-3 p-3">
        <CardFace card={r} compact className="w-12! shrink-0 self-start" />
        <div className="min-w-[min(7rem,100%)] flex-1">
          <p className="leading-tight font-bold wrap-anywhere">{r.name} {cardGradeLine(r) && <span className="type-number text-muted">{cardGradeLine(r)}</span>}</p>
          <p className="text-sm text-muted wrap-anywhere">{cardSetLine(r)}</p>
          {reasons.length > 0 && (
            <ul className="mt-1 text-sm leading-snug">
              {reasons.map((why, i) => <li key={i} className={cx("wrap-anywhere", i === 0 && "font-bold")}>{why}</li>)}
            </ul>
          )}
          {told && <p className="mt-1 text-sm text-muted">{told}</p>}
          {way === "home" && r.open_trade && !set && (
            <Link href="/trades" className="inline-flex min-h-11 items-center text-sm font-bold underline underline-offset-4">Mark the whole trade done</Link>
          )}
          {way === "home" && isGone(r) && !unsent && r.show_card_id !== null && (
            <Link prefetch={false} href={`/my-shows/${slug}/handover/${r.show_card_id}`} className="inline-flex min-h-11 items-center text-sm font-bold underline decoration-2 underline-offset-4">Hand it over to the buyer</Link>
          )}
        </div>
        <div className="flex w-16 shrink-0 flex-col items-end text-right">
          {set ? (
            <button type="button" onClick={() => onDo(undo)} aria-label={`Undo ${r.name}`} className="-mt-2 -mr-1 min-h-11 px-1 text-sm font-bold underline decoration-2 underline-offset-4">Undo</button>
          ) : r.value ? (
            <><span className="type-number text-base leading-6">{formatPrice(r.value.cents)}</span><span className="text-[0.6875rem] leading-4 text-muted">{isOwn(r.value) ? "Own file" : isAsked(r.value) ? "eBay asks" : r.value.source === "alt" ? "Sold, Alt" : "Market"}</span></>
          ) : null}
          {unsent && <span className="text-[0.6875rem] leading-4 font-bold text-reserved-fg">Not sent yet</span>}
        </div>
      </div>
      {((r.copies ?? 1) > 1 || (way === "home" && r.went)) && !isGone(r) && (
        <p className="flex min-h-11 flex-wrap items-center gap-x-4 px-3 pb-1 text-sm font-bold">
          {(r.copies ?? 1) > 1 && <span>{r.copies} copies{r.aside || r.kept ? `, ${(r.aside ?? 0) + (r.kept ?? r.promised.length)} on hold` : ""}</span>}
          {way === "home" && r.went && <>
            <span>{r.went.n} gone</span>
            <button type="button" onClick={() => onDo("unsold")} aria-label={`One ${r.name} is not gone after all`} className="min-h-11 underline decoration-2 underline-offset-4">Undo one</button>
            {!unsent && r.went.last > 0 && <Link prefetch={false} href={`/my-shows/${slug}/handover/${r.went.last}`} aria-label={`Hand over the last ${r.name} that went`} className="inline-flex min-h-11 items-center underline decoration-2 underline-offset-4">Hand it over</Link>}
          </>}
        </p>
      )}
      {homed && <p role="status" className="px-3 pb-2 text-sm leading-snug" data-home-note>Visitors still find it and can ask you to bring it. <Link href={`/my-shows/${slug}#card-${r.card_id}`} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">Hide it instead</Link> with “Take out” there.</p>}
      {goes && <p className="px-3 pb-3 text-sm leading-snug font-semibold wrap-anywhere" data-goes>Goes in {goes}</p>}
      {notice && !set && <MissingNote notice={notice} forCase={slug} className="mx-3 mb-3" />}
      <div role="group" aria-label={way === "show" ? `Where ${r.name} goes` : `What happened to ${r.name}`} className="flex border-t-2 border-line">
        {shown.map((b, i) => {
          const on = b.on(r);
          return (
            <button
              key={b.what} type="button" aria-pressed={on} onClick={() => { if (!on) onDo(b.what); }}
              className={cx(
                "flex min-h-14 min-w-0 touch-manipulation flex-col items-center justify-center px-1 leading-tight font-bold -outline-offset-3 select-none",
                b.what === "back" ? "flex-2" : "flex-1", i > 0 && "border-l-2 border-line",
                on ? (b.what === "home" || b.what === "sold" || b.what === "traded" ? "bg-ink text-bg" : "bg-primary text-on-primary") : set ? "text-muted hover:bg-sunken" : "hover:bg-sunken active:bg-sunken",
              )}
            >
              <span>{on && "✓ "}{r.group === "suggest" && r.state === "todo" ? (b.what === "floor" ? "Add, on the floor" : "Add, behind") : b.label}</span>
              {way === "show" && !set && b.planned(r) && <span className="text-[0.6875rem] font-semibold text-muted">planned</span>}
            </button>
          );
        })}
      </div>
      {ask && (
        <Confirm ask={ask} promised={r.promised} aside={r.aside} several={ask !== "home" && (r.copies ?? 1) > 1} one={r.promised.length === 1 && !r.open_trade} kept={r.kept} onYes={(held, took) => onYes(ask, held, took)} onNo={onNo} />
      )}
    </li>
  );
}

/**
 * Opens under the row that was tapped. It comes into view, and "yes" wakes up, only after a moment: the second half of a
 * double tap must not answer a question nobody has read.
 */
function Confirm({ ask, promised, aside, several, one, kept = 1, onYes, onNo }: { /** How many are kept for them. */ kept?: number; ask: PackDo; promised: string[]; aside?: number; /** One of several copies goes. */ several: boolean; /** `promised` is one person with a hold. */ one: boolean; onYes: (held?: Held, took?: number) => void; onNo: () => void }) {
  const names = promised.join(" and ");
  const box = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false), [many, setMany] = useState(0);
  useEffect(() => {
    const t = setTimeout(() => {
      box.current?.scrollIntoView({ block: "nearest" });
      setReady(true);
    }, 500);
    return () => clearTimeout(t);
  }, []);
  if (many) return (
    <div ref={box} role="group" aria-label="Confirm" className="scroll-mb-56 border-t-2 border-ink bg-sunken p-3">
      <HowMany autoFocus label="How many did they take?" value={String(many)} onChange={(e) => setMany(Number(e.target.value))} className="max-w-56" />
      {many < kept && <p className="mt-1 text-sm">The rest is free again.</p>}
      <div className="mt-2 grid grid-cols-2 gap-2">
        <Button variant="secondary" onClick={() => setMany(0)}>Go back</Button>
        <Button onClick={() => onYes(true, many)}>{many} {ask}</Button>
      </div>
    </div>
  );
  return (
    <div ref={box} role="group" aria-label="Confirm" className="scroll-mb-56 border-t-2 border-ink bg-sunken p-3">
      <p className="text-sm font-bold">
        {ask === "home" ? `You promised this to ${names}. They will be told it stays home.` : several ? whoTook(promised, one, aside, kept) : whoTookIt(names)}
      </p>
      <div className="mt-2 grid grid-cols-2 gap-2">
        {ask !== "home" && (several ? one : names) && <Button className="col-span-2 wrap-anywhere" disabled={!ready} onClick={() => (several && one && kept > 1 ? setMany(kept) : onYes(one || promised.length === 1 || undefined))}>{names}</Button>}
        {several && aside ? <Button className="col-span-2" disabled={!ready} onClick={() => onYes("aside")}>One I put aside</Button> : null}
        <Button variant="secondary" onClick={onNo}>{ask === "home" ? "Don’t leave it" : names ? "Leave it" : "Not yet"}</Button>
        <Button variant={ask === "home" ? "danger" : "primary"} disabled={!ready} onClick={() => onYes(ask !== "home" && names ? "other" : undefined)}>{ask === "home" ? "Leave it home" : names ? "Somebody else" : several ? "Another one" : `Mark ${ask}`}</Button>
      </div>
    </div>
  );
}
