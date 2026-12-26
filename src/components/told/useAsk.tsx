"use client";
// Opening the pad, and what comes of it. The pad is fetched a moment after the page, so that a tap finds it there when the hall has no signal.
import { useEffect, useRef, useState, type ComponentType, type ReactNode } from "react";
import { aloud } from "@/components/aloud";
import { tickBought } from "@/components/walk/ticks";
import { buy, correct, countBought, isFor, lastTold, pocketSays, putBack, remove, tell, type Asked, type Note, type Wanted } from "@/lib/told/told";
import { isTaken } from "./Bought";
import { changeTold, readTold } from "./kept";
import type { PadProps } from "./Pad";

/** Whose notebook, and of which show. */
export interface Whose { /** The account, or 0 while nobody is signed in. */ who: number; slug: string; show: { name: string; timezone: string; ends_on: string }; /** By card: the wants of theirs that it is one of. */ wants?: Wants; /** Cards that the account says are bought, on whatever phone that was. */ had?: readonly number[]; /** What a purchase did to their sets, by its tap: one sentence. */ ticked?: Record<string, string>; /** By card: how many a table keeps for them, where that is more than one. */ held?: Readonly<Record<number, number>>; /** Of the purchases the account knows, by tap: where each is in My cards. */ added?: Readonly<Record<string, number | null>> }
export type Wants = Readonly<Record<number, readonly Wanted[]>>;
export type PadPart = ComponentType<PadProps>;

const SOON_MS = 1500;
let fetched: Promise<PadPart> | null = null;
const fetchPad = () => (fetched ??= import("@/components/told/Pad").then((m) => m.Pad as PadPart, (e) => { fetched = null; throw e; }));
const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8).padEnd(6, "0")}`;

export interface Ask { open: (cards: readonly Asked[], note?: Note, /** They have said that it is another one. */ again?: boolean) => void; /** The pad, and a word on how it went. */ ui: ReactNode }
/** That it is bought stands above, and the page behind the pad may be anywhere: it comes to the middle of the screen, whichever line they tapped. */
const showBought = () => (document.querySelector("[data-bought-top]") ?? document.querySelector("[data-just-bought] > *"))?.scrollIntoView({ block: "center" });
export function useAsk({ who, slug, show, wants, had, held, added }: Whose, brought?: PadPart): Ask {
  const [got, setGot] = useState<PadPart | null>(null);
  const [at, setAt] = useState<{ cards: readonly Asked[]; note?: Note; again?: boolean } | null>(null);
  const [said, setSaid] = useState<{ text: string; back?: Note } | null>(null);
  const from = useRef<HTMLElement | null>(null);
  const Pad = brought ?? got;
  useEffect(() => {
    if (brought) return;
    const t = setTimeout(() => fetchPad().catch(() => {}), SOON_MS);
    return () => clearTimeout(t);
  }, [brought]);

  const open: Ask["open"] = (cards, note, again) => {
    from.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setAt({ cards, note, again });
    setSaid(null);
    if (!Pad) fetchPad().then((p) => setGot(() => p), () => { setAt(null); setSaid({ text: "This needs signal the first time. Try again in a moment." }); });
  };
  const close = (text?: string, back?: Note) => {
    setAt(null);
    if (text) setSaid({ text, back });
    // Once the pad is gone; the line that opened it may have become another one.
    setTimeout(() => { if (from.current?.isConnected) from.current.focus({ preventScroll: true }); });
  };
  const change = (f: Parameters<typeof changeTold>[2]) => changeTold(who, slug, (b) => f({ ...b, show: show.name, tz: show.timezone, ends: show.ends_on }));
  const word = (ok: boolean, text: string) => (ok ? text : "This phone would not keep it, so it goes when you leave this page.");
  const note = at?.note;
  return {
    open,
    ui: (
      <>
        {at && Pad && (
          <Pad
            cards={at.cards} note={note} onClose={() => close()}
            onSave={(asked, answer) => close(word(change((b) => (note ? correct(b, note.n, answer) : tell(b, asked, answer, newId(), Date.now()))), "Saved on this phone."))}
            wantsOf={(card) => wants?.[card] ?? []} heldOf={(card) => held?.[card] ?? 0} toldFor={(asked) => lastTold(readTold(who, slug), asked)}
            hadOf={(asked) => !at.again && (had?.includes(asked.id) || readTold(who, slug).bought.some((x) => isFor(x, asked)))}
            leftFor={(cents) => { const book = readTold(who, slug); return pocketSays(book, cents, countBought(book.bought) + Object.keys(added ?? {}).filter((b) => !isTaken(b) && !book.bought.some((x) => x.b === b)).length); }}
            onSame={(asked) => close(`${asked.name} was bought already, so it counts once.`)}
            onBuy={(asked, cents, want, n) => {
              const b = newId(), ok = change((book) => buy(book, asked, { cents, want, n }, b, Date.now()));
              // To the account goes which card it was and for which want, and nothing else that was written down here.
              tickBought(who, `/shows/${slug}`, asked.id, "bought", b, want?.id, n);
              aloud(`Bought: ${n > 1 ? `${n} ` : ""}${asked.name}.`);
              // What comes of it stands above the walk, and on the card's page (./Bought): this line may go with its table.
              close(ok ? undefined : "This phone would not keep what you paid, so write it down somewhere else.");
              // After the focus is back where it was.
              setTimeout(showBought, 50);
            }}
            onDelete={note && (() => { change((b) => remove(b, note.n)); close("Deleted.", note); })}
          />
        )}
        <p role="status" className="text-sm font-bold empty:hidden" data-told-said>
          {at && !Pad ? "Opening…" : said?.text}
          {said?.back && <> <button type="button" onClick={() => { change((b) => putBack(b, said.back!)); setSaid(null); }} className="min-h-11 underline decoration-2 underline-offset-4">Undo</button></>}
        </p>
      </>
    ),
  };
}
