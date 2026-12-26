"use client";

import { SoldList } from "../_components/SoldList";
import Link from "@/components/Link";
import { unstable_rethrow, useRouter } from "next/navigation";
import { useEffect, useMemo, useOptimistic, useRef, useState, useTransition } from "react";
import { aloud } from "@/components/aloud";
import { LocationDot } from "@/components/badges";
import { CardRow, type CardTileData } from "@/components/CardTile";
import { cx } from "@/components/cx";
import { asideName, type AsideNote } from "@/lib/aside-words";
import { AsideFor } from "../_components/AsideFor";
import { HowMany } from "@/components/HowMany";
import { piecesOf, piecesToo } from "@/lib/several";
import { plural } from "@/components/format";
import type { MarketValueData } from "@/components/MarketValue";
import { ScanLink } from "@/components/scan/ScanLink";
import { Instead, KindUnsaid } from "@/components/search/Instead";
import { useLook } from "@/components/search/useLook";
import { Button, Checkbox, Notice, Select } from "@/components/ui";
import { layOut } from "@/lib/boxes/layout";
import { properLabel } from "@/lib/search/label";
import { askedOf } from "@/lib/search/either";
import { isEnough } from "@/lib/search/meaning";
import { lookIn } from "@/lib/search/look";
import { asPrinted } from "@/lib/search/match";
import { skuFirst } from "@/lib/search/sku";
import { kindAsked } from "@/lib/search/spoken";
import { cardSearchText } from "@/lib/db/text";
import { unpackRows, type PackedRows } from "@/lib/rows";
import type { CardLocation, Intent, ShowCardStatus } from "@/lib/types";
import { RefreshValuesButton } from "../../cards/_components/RefreshValuesButton";
import { bulkIntent, oneFewerAction } from "../../cards/actions";
import { INTENT_OPTIONS, LOCATION_OPTIONS, STATUS_OPTIONS, type ActionResult } from "../../cards/_lib/options";
import { MakeLot } from "../_components/MakeLot";
import { NO_HOLDS, askedToo, holdEffect, holdLabels, keptFor, type CardHolds } from "../_lib/holdWords";
import { at, caseSays, tickSays } from "../_lib/caseSays";
import { bulkCaseAction, removeFromCaseAction, setCardAction, tradeBackAction } from "../actions";
import { coverAction } from "./guess/actions";
import { InBoxes } from "./boxes/InBoxes";
import { useBoxes, type Plan } from "./boxes/outbox";
import { TookIn } from "./TookIn";
import { OfferHere, useOfferSoon } from "@/components/offered/OfferHere";
import { HomeNote, homeUnsaid } from "./HomeNote";
import { JustTaken, setTaken, useTaken } from "./JustTaken";
import { placeWords } from "@/lib/boxes/plan";
import { FIND_ID, askCase, noteAsks, onAskCase, type Asks } from "./who/AskFor";
import { WhoHasIt } from "./who/WhoHasIt";

export type CaseItem = CardTileData & {
  show_card_id: number;
  card_id: number;
  location: CardLocation;
  status: ShowCardStatus;
  /** Open reservations on this entry. */
  holds: CardHolds;
  /** A personal collection card while the show is open: whoever comes to see it gets a stamp for it. */
  stamp: boolean;
  /** Copies of it: they take that much room in a box. */
  quantity: number;
  /** One of several copies, sold: the card it came from (src/lib/data/copies.ts). */
  copy_of?: number;
  /** And how many of that card they still have, when it is not in this case. */
  rest?: number;
  /** The lot it goes together in. It then has no status of its own to change. */
  lot?: { lot_id: number; name: string };
  /** "Guess the grade": its label is covered, or could be. */
  cover?: "on" | "can";
  /** Somebody else's card, shown for them: whose, and the end of its cert number. */
  of?: { owner: string; cert: string };
  /** Traded: the card that came for it (src/lib/data/took-in.ts). */
  came?: { card_id: number; name: string };
  /** Whoever got it says that they gave it back, and is waiting for this vendor's yes: in words, and where to answer. */
  back?: { words: string; href: string };
  /** The same in words, also what came in a trade through the site. */
  got?: string;
  /** Which of the vendor's several tables, "" for not said. Missing for a vendor with one. */
  table?: string;
  /** Their own number for it, from their file. */
  sku?: string;
  /** "Binder 1", from the vendor's file. Only with several tables. */
  place?: string;
  /** Their own words about it, only to search by. */
  note?: string;
  /** Headline market value, loaded once by the page. */
  value: MarketValueData | null;
};

export interface CaseManagerProps {
  /** For whom a card is put aside, by card, and when somebody can be back today (null: the show is not open). */
  asides?: Readonly<Record<number, AsideNote[]>>;
  backs?: readonly string[] | null;
  /** How the vendor's boxes are sorted. Null: the show is over. */
  boxes: Plan | null;
  entries: PackedRows<CaseItem>;
  showId: number;
  showSlug: string;
  /** The lots that stand in this case. Null: too late to make one. */
  lots: { id: number; name: string; size: number }[] | null;
  /** While the show is on: the search also says who else here has it. */
  room: { showVendorId: number; vendorName: string; skip: number[] } | null;
  /** "Want to buy it?": whose phone lines "I bought it" makes, and the card it opens with. Null: nothing can be put in this case now. */
  offer?: { who: number; first: string | null; /** The table and the ones it does not deal with, as in `room`, which is only there while the show is on. */ table: number; skip: readonly number[] } | null;
  /** The vendor's tables, when there are several. */
  tables?: readonly string[];
  /** The evening before: dealers buy from each other already. */
  dealing?: boolean;
}

interface Change {
  ids: number[];
  location?: CardLocation;
  status?: ShowCardStatus;
  /** Several copies: how many are put aside. */
  aside?: number;
  /** Several copies: how many whoever had them on hold took, and whose hold it was. */
  took?: { n: number; hold: number };
  intent?: Intent;
  table?: string;
  remove?: boolean;
  /** Goes with it: the card that came for one whose trade is taken back. */
  out?: number;
}

/** Several copies: a sale is one of them, and the rest stay as they are. */
const several = (i: Pick<CaseItem, "quantity" | "of">) => i.quantity > 1 && !i.of;
const isCopy = (i: Pick<CaseItem, "copy_of">) => i.copy_of !== undefined;

function applyChange(items: CaseItem[], change: Change): CaseItem[] {
  const ids = new Set(change.ids);
  if (change.out) items = items.filter((i) => i.card_id !== change.out);
  if (change.remove) return items.filter((i) => !ids.has(i.show_card_id));
  const gone = change.status === "sold" || change.status === "traded";
  // A copy that comes back is one more in its line, if that is still there.
  const back = change.status && !gone ? items.filter((i) => ids.has(i.show_card_id) && isCopy(i) && items.some((l) => l.card_id === i.copy_of && !isGone(l))) : [];
  if (back.length) items = items.filter((i) => !back.includes(i)).map((i) => ({ ...i, quantity: i.quantity + back.filter((b) => b.copy_of === i.card_id).length }));
  return items.map((i) =>
    ids.has(i.show_card_id) && change.aside !== undefined ? put(i, i.quantity, change.aside)
      : ids.has(i.show_card_id) && change.status === "reserved" && several(i) && !isGone(i) ? put(i, i.quantity, (i.holds.aside ?? 0) + Number(left(i) > 0))
      : ids.has(i.show_card_id) && gone && several(i) && !isGone(i) ? (change.took ? taken(i, change.took, change.status!) : put(i, i.quantity - 1, i.holds.aside ?? 0)) : ids.has(i.show_card_id)
      ? { ...i, location: change.location ?? i.location, table: change.table ?? i.table, intent: change.intent ?? i.intent, status: change.status ?? i.status, holds: holdsAfter(i.holds, change.status) }
      : i,
  );
}
/** Their hold is over, and as many are gone as they took. */
function taken(i: CaseItem, { n, hold }: NonNullable<Change["took"]>, status: ShowCardStatus): CaseItem {
  if (n >= i.quantity) return { ...i, status, holds: NO_HOLDS };
  const holders = i.holds.holders?.filter((h) => h.id !== hold), theirs = i.holds.holders?.find((h) => h.id === hold);
  return put({ ...i, holds: { ...i.holds, holders, confirmed: Math.max(0, i.holds.confirmed - 1), kept: Math.max(0, keptFor(i.holds) - (theirs?.n ?? 1)), heldFor: holders?.[0]?.name ?? "" } }, i.quantity - n, i.holds.aside ?? 0);
}
/** Copies of a line that nobody has on hold. */
const left = (i: Pick<CaseItem, "quantity" | "holds">) => i.quantity - keptFor(i.holds) - (i.holds.aside ?? 0);
/** How many are aside by hand. */
const byHand = (i: CaseItem) => (several(i) ? i.holds.aside ?? 0 : Number(i.status === "reserved" && !i.holds.confirmed));
/** So many copies, and so many of them put aside (holdsFor and putAside in src/lib/data/copies.ts). */
function put(i: CaseItem, quantity: number, aside: number): CaseItem {
  const n = Math.min(aside, Math.max(0, quantity - keptFor(i.holds)));
  return { ...i, quantity, status: keptFor(i.holds) + n >= quantity ? "reserved" : "available", holds: quantity > 1 ? { ...i.holds, copies: quantity, aside: n } : i.holds };
}
/** Mirrors what the server does to reservations when the status changes. */
function holdsAfter(holds: CardHolds, status?: ShowCardStatus): CardHolds {
  if (status === "sold" || status === "traded") return NO_HOLDS;
  if (status === "available" && (holds.confirmed || holds.aside)) return { ...holds, confirmed: 0, kept: 0, aside: 0, heldFor: "" };
  return holds;
}

/** Whose card went, or whose copy: that of a hold, one put aside by hand, or somebody else took it. */
type Hold = number | "aside" | "other" | `note ${number}`;
/** A tap that is waiting for a yes: it would close someone's reservation or take cards out. */
interface Ask extends Change {
  bulk: boolean;
  question: string;
  /** What happens to people's reservations ("" when nobody is affected). */
  effect: string;
  yes: string;
  no: string;
  danger: boolean;
  /** Somebody has it on hold: who took it. Instead of `yes`, which is then somebody else. */
  who?: { id: Hold; name: string; /** Several are kept for them: then it is asked how many they took. */ n?: number }[];
  /** That question, once somebody has said who took them. */
  many?: { hold: number; n: number };
  /** The trade is taken back, and this came for it: what becomes of it? */
  came?: number;
  /** Every copy is held, so somebody else's purchase ends a hold. */
  tight?: boolean;
}

const STATUS_WORD: Record<ShowCardStatus, string> = { available: "available", reserved: "on hold", sold: "sold", traded: "traded" };

/** The question under a card, one step after the other. */
export function AskPanel({ ask, onYes, onNo, disabled }: { ask: Ask; onYes: (hold?: Hold, took?: number) => void; onNo: () => void; disabled?: boolean }) {
  const [said, setN] = useState(0), n = said || (ask.many?.n ?? 1);
  useEffect(() => aloud(ask.question), [ask.question]);
  if (ask.many) return (
    <div role="group" aria-label="Confirm this change" className="rounded-lg border-2 border-ink bg-sunken p-3">
      <HowMany autoFocus label={ask.question} value={String(n)} onChange={(e) => setN(Number(e.target.value))} className="max-w-56" />
      {ask.effect && n < ask.many.n && <p className="mt-1 text-sm">{ask.effect}</p>}
      <div className="mt-2 flex flex-wrap gap-2">
        <Button size="sm" disabled={disabled} onClick={() => onYes(ask.many!.hold, n)}>{n} {ask.status}</Button>
        <Button size="sm" variant="secondary" onClick={onNo}>{ask.no}</Button>
      </div>
    </div>
  );
  return (
    <div role="group" aria-label="Confirm this change" className="rounded-lg border-2 border-ink bg-sunken p-3">
      <p className="text-sm font-bold">{ask.question}</p>
      {ask.effect && <p className="mt-1 text-sm">{ask.effect}</p>}
      <div className="mt-2 flex flex-wrap gap-2">
        {ask.who?.map((w) => <Button key={w.id} size="sm" className="wrap-anywhere" disabled={disabled} onClick={() => onYes(w.id)}>{w.name}</Button>)}
        <Button size="sm" variant={ask.danger ? "danger" : ask.who ? "secondary" : "primary"} disabled={disabled} onClick={() => onYes()}>{ask.yes}</Button>
        <Button size="sm" variant="secondary" autoFocus onClick={onNo}>{ask.no}</Button>
      </div>
    </div>
  );
}

const STATUS_ON: Record<ShowCardStatus, string> = {
  available: "border-primary bg-primary text-on-primary",
  reserved: "border-reserved-fg bg-reserved-bg text-reserved-fg",
  sold: "border-sold-fg bg-sold-bg text-sold-fg",
  traded: "border-sold-fg bg-sold-bg text-sold-fg",
};

interface SegmentedProps<T extends string> {
  label: string;
  options: { value: T; label: string }[];
  /** Leave out for a row of plain action buttons (bulk bar). */
  value?: T;
  onPick: (value: T) => void;
  onClass?: (value: T) => string;
  /** Of the button that is on. */
  onId?: string;
  disabled?: boolean;
}
/** Big joined buttons: one tap, no menu. Each is at least 48px tall. */
function Segmented<T extends string>({ label, options, value, onPick, onClass, onId, disabled }: SegmentedProps<T>) {
  return (
    <div role="group" aria-label={label} className="flex min-w-0 flex-wrap overflow-hidden rounded-lg border-2 border-line-strong bg-surface">
      {options.map((o) => {
        const on = value === o.value;
        return (
          <button
            key={o.value} type="button" id={on ? onId : undefined} aria-pressed={value === undefined ? undefined : on} disabled={disabled}
            onClick={() => { if (!on) onPick(o.value); }}
            className={cx(
              "-mt-0.5 -ml-0.5 min-h-12.5 min-w-fit flex-1 touch-manipulation border-t-2 border-l-2 border-line-strong px-1 text-sm leading-tight font-bold -outline-offset-3 select-none disabled:opacity-55",
              on ? (onClass?.(o.value) ?? "bg-ink text-bg") : "text-ink hover:bg-sunken active:bg-sunken",
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

const isGone = (i: Pick<CaseItem, "status">) => i.status === "sold" || i.status === "traded";
/** Copies of a line that somebody is coming back for, or that the vendor put aside. */
const heldOf = (i: CaseItem) => (isGone(i) ? 0 : !several(i) ? Number(i.status === "reserved") : i.status === "reserved" ? i.quantity : keptFor(i.holds) + (i.holds.aside ?? 0));
const PLACE: [CardLocation, string][] = [["on_floor", "in the case"], ["behind_case", "behind the case"], ["off_site", "at home"]];
/** The first thing to say to somebody who asks: "You have 3: 2 in the case and 1 at home." */
function ownAnswer(matches: readonly CaseItem[], surname = ""): string {
  // Left the show and came back: the sold copy is listed, and the others are not in the case yet.
  const more = [...new Map(matches.map((i) => [i.copy_of, i.rest ?? 0])).values()].reduce((n, r) => n + r, 0);
  const rest = more ? ` You still have ${more === 1 ? "one" : `${more} of them`}, not in this case.` : "";
  const open = matches.filter((i) => !isGone(i)), copies = (list: readonly CaseItem[]) => list.reduce((n, i) => n + Math.max(1, i.quantity), 0), all = copies(open);
  if (!open.length) return more ? `${rest.trim()} ${matches.length === 1 ? "One is" : `${matches.length} are`} gone.` : `You had ${matches.length === 1 ? "one" : matches.length}, and ${matches.length === 1 ? "it is" : "they are"} gone.`;
  const where = PLACE.map(([at, words]) => [copies(open.filter((i) => i.location === at)), words] as const).filter(([n]) => n).map(([n, words], _, places) => (places.length === 1 && open.length === 1 ? words : `${n} ${words}`));
  const held = open.reduce((n, i) => n + heldOf(i), 0), pc = copies(open.filter((i) => i.intent === "pc"));
  const but = [held && (held === all ? "on hold" : `${held} on hold`), pc && (pc === all ? "not for sale" : `${pc} not for sale`)].filter(Boolean);
  return `You have ${all === 1 ? "one" : all}${surname && ` that ${all === 1 ? "says" : "say"} only “${properLabel(surname)}”`}: ${[where.join(where.length > 2 ? ", " : " and "), ...but].join(", ")}.${rest}`;
}

const NO_BOXES: Plan = { boxes: [], at: "", who: 0 };
const WHERE = LOCATION_OPTIONS.map((o) => ({ value: o.value, label: o.short }));
/** Rows a section starts with. A case of 700 would be a page 200 phone screens long. */
const FIRST = 8, STEP = 60;
const FEW_AWAY = 2;
/** A search that finds this many or fewer shows every button of what it found. */
const FEW = 3;
/** Made once: comparing two names from scratch each time takes longer than everything else on this page. */
const byName = new Intl.Collator("en", { sensitivity: "base" });
const OFFLINE: ActionResult = { ok: false, message: "Could not reach ShowSwap, so that change was not saved. Check your connection and try again." };

const FIELD = "h-12 w-full scroll-mt-[calc(var(--header-h)+0.75rem)] rounded-lg border-2 border-line-strong bg-surface pl-3 text-base text-ink placeholder:text-muted hover:border-ink";

export function CaseManager({ entries: packed, showId, showSlug, boxes: plan, lots, room, offer = null, dealing, tables = [], asides = {}, backs = null }: CaseManagerProps) {
  const entries = useMemo(() => unpackRows(packed), [packed]);
  // Taps show at once; the server's answer (fresh `entries`) replaces them, or they roll back if it fails.
  const [items, applyOptimistic] = useOptimistic(entries, applyChange);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [query, setQuery] = useState(offer?.first ?? "");
  const [asks, setAsks] = useState<Asks>(offer?.first != null ? "buy" : "have"), buying = offer !== null && asks === "buy";
  const router = useRouter(), bought = useRef(false);
  useOfferSoon(offer !== null);
  useEffect(() => onAskCase((to) => {
    setAsks(to);
    noteAsks(to);
    // What was bought is in the case by now.
    if (to === "have" && bought.current) { bought.current = false; router.refresh(); }
  }), [router]);
  const [hideGone, setHideGone] = useState(false);
  /** Tapped above the cards: just those that were traded. Those that were sold have their own page (./sold). */
  const [kind, setKind] = useState<"traded" | null>(null);
  /** The traded card they want to say something about after all, and the one they skipped. */
  const [tell, setTell] = useState<number | null>(null), [skipped, setSkipped] = useState<number | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [lotting, setLotting] = useState(false);
  const [sorting, setSorting] = useState(false);
  /** Everything that can be done with the ticked cards. Until it is asked for they are one low bar, so that the next card to tick is in sight. */
  const [more, setMore] = useState(false), justTaken = useTaken(showId);
  /** The card they were at, to go on from there once a line or the bar has gone. */
  const near = useRef(0), goOn = (text = "") => {
    // Of a long list only the start is on the page: then on from the title of the list the card is in now.
    const id = at.tick(near.current), place = items.find((i) => i.card_id === near.current)?.location;
    aloud(text, document.getElementById(id) || !place ? id : `loc-${place}`);
  }, leave = () => { setAsk(null); aloud("Nothing was changed.", ask?.bulk ? at.ticked : undefined); };
  const unpick = () => { goOn(tickSays(0, 0)); setPicked(new Set()); setAsk(null); setLotting(false); setSorting(false); setMore(false); };
  const [shown, setShown] = useState(FIRST);
  /** The card just sold here. `from`: what it was, when that can be taken back with nobody the worse for it. */
  const [last, setLast] = useState<{ id: number; name: string; word: string; from: ShowCardStatus | null; /** One of several, or some: how many are left. */ left?: number; /** Undo brings all of them back. */ whole?: boolean; n?: number } | null>(null);
  /** Put aside here a moment ago: the line that asks for whom is open. */
  const [fresh, setFresh] = useState<number | null>(null);
  /** The one row whose buttons are out. */
  const [open, setOpen] = useState<number | null>(null);
  // Back from editing a card further down than that: bring it onto the page before going to it.
  useEffect(() => {
    const id = location.hash.startsWith("#card-") && location.hash.slice(1);
    if (!id || document.getElementById(id)) return;
    const frame = requestAnimationFrame(() => {
      setShown(Infinity);
      requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView());
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  /** The card whose table is being picked. */
  const [placing, setPlacing] = useState<number | null>(null);
  const act = (change: Change, call: () => Promise<ActionResult & { went?: number }>, bulk = false, sold?: NonNullable<typeof last>) =>
    startTransition(async () => {
      applyOptimistic(change);
      setTaken(null);
      let r: ActionResult & { went?: number };
      try {
        r = await call();
      } catch {
        r = OFFLINE;
      }
      setError(r.ok ? "" : r.message);
      if (!r.ok) setLast(null);
      else if (sold && r.went) setLast({ ...sold, id: r.went });
      setDone(r.ok && bulk && !change.remove ? r.message : "");
      if (r.ok && change.remove) sayTaken(change.ids, r.message);
      else {
        // Of a row that is open "Undo" is only out in a search: there the other buttons are beside it.
        const was = items.find((i) => i.show_card_id === change.ids[0]), heard = caseSays(items, change, { ...r, bulk, undo: !bulk && was !== undefined && !isGone(was) && (open !== was.show_card_id || Boolean(query.trim()) || hideGone) });
        aloud(heard.text, heard.at);
      }
      if (change.ids.length) near.current = items.find((i) => i.show_card_id === change.ids[0])?.card_id ?? 0;
      if (r.ok && bulk) { setPicked(new Set()); setSorting(false); setMore(false); }
    });

  /** It went in the shop, or it was a slip: in no list of sales. */
  const [fewer, setFewer] = useState<CaseItem | null>(null);
  const oneLess = (card: CaseItem, undo = false) => startTransition(async () => {
    const r = await oneFewerAction(card.card_id, card.quantity, undo).catch(() => OFFLINE);
    setError(r.ok ? "" : r.message);
    setFewer(r.ok && !undo ? card : null);
    if (r.ok) aloud(undo ? `${card.quantity} ${card.name} again.` : `One ${card.name} fewer. ${card.quantity - 1} now. You can undo that.`, undo ? at.tick(card.card_id) : at.undoFewer);
    else aloud(r.message);
  });

  /** What was sold is in the show's list, and is put back from there. */
  const sayTaken = (ids: number[], message: string) => {
    const out = items.filter((i) => ids.includes(i.show_card_id));
    const cards = out.filter((i) => !isGone(i) && !i.of).map((i) => i.card_id), text = out.length === 1 ? `${out[0].name} is out of the case. It is still in your collection.` : message;
    aloud(`${text}${cards.length ? " You can undo that." : ""}`, cards.length ? at.undoTaken : undefined);
    setTaken({
      showId, cards, text,
    });
  };
  /** Leads to the page with the code for visitors. */
  const cover = (id: number) => startTransition(async () => {
    try { const { error = "" } = await coverAction(id); setError(error); aloud(error); } catch (e) { unstable_rethrow(e); setError(OFFLINE.message); aloud(OFFLINE.message); }
  });
  /** At home is not hidden. Of a single card that is said once for this show, of several sent home together each time. A card of somebody else's cannot be taken out, only given back. */
  const [homed, setHomed] = useState<number[]>([]), atHome = items.filter((i) => homed.includes(i.show_card_id) && i.location === "off_site");
  const sentHome = (ids: number[]) => {
    const theirs = items.filter((i) => ids.includes(i.show_card_id) && !i.of && !isGone(i) && (ids.length > 1 || i.location !== "off_site")).map((i) => i.show_card_id);
    if (theirs.length && (homeUnsaid(showSlug) || theirs.length > 1)) setHomed(theirs);
  };
  const holdsOf = (ids: number[]) => items.filter((i) => ids.includes(i.show_card_id)).map((i) => i.holds);
  /** Sends a status change. `sure` tells the server the vendor has seen what happens to the reservations. */
  const sendStatus = (ids: number[], status: ShowCardStatus, bulk: boolean, sure: boolean, hold?: Hold, took = 1) => {
    const card = bulk ? undefined : items.find((i) => i.show_card_id === ids[0]);
    setTell(null);
    if (card && several(card) && !isGone(card) && (status === "sold" || status === "traded")) {
      setLast(null);
      const saw = card.quantity;
      return act({ ids, status, ...(typeof hold === "number" && { took: { n: took, hold } }) }, () => setCardAction(ids[0], { status }, sure, { saw, hold, ...(typeof hold === "number" && { took }) }), false, { id: 0, name: card.name, ...(took > 1 && { n: took }), word: STATUS_WORD[status], from: "available", left: Math.max(0, saw - took), whole: true });
    }
    setLast(card && (status === "sold" || status === "traded") ? { id: card.show_card_id, name: card.name, word: STATUS_WORD[status], from: isGone(card) ? null : card.holds.confirmed ? "available" : card.status } : null);
    act({ ids, status }, () => (bulk ? bulkCaseAction(ids, { status, ...(hold !== undefined && { to: hold === "other" ? "other" : "holder" }) }, sure) : setCardAction(ids[0], { status }, sure, hold === undefined ? undefined : { saw: 1, hold })), bulk);
  };
  /** "On hold" of several copies is one more of them, or one fewer. */
  const sendAside = (card: CaseItem, aside: number) => { setFresh(aside > (card.holds.aside ?? 0) ? card.show_card_id : null); setAsk(null); setLast(null); act({ ids: [card.show_card_id], aside }, () => setCardAction(card.show_card_id, { aside })); };
  const sendBack = (id: number, status: ShowCardStatus, out?: number) => { setLast(null); act({ ids: [id], status, out }, () => tradeBackAction(id, status, out !== undefined)); };
  const sendRemove = (ids: number[], bulk: boolean) => act({ ids, remove: true }, () => removeFromCaseAction(ids), bulk);

  /** For whom it is aside, as answers to "Who took it?". */
  const saidFor = (i: CaseItem): { id: Hold; name: string }[] => (asides[i.show_card_id] ?? []).map((n) => ({ id: `note ${n.id}` as const, name: asideName(n) }));
  /** One tap when nobody's reservation is touched; otherwise say what will happen and wait for a yes. */
  const pickStatus = (ids: number[], status: ShowCardStatus, bulk: boolean, name?: string, whole = false) => {
    const one = bulk || status !== "reserved" ? undefined : items.find((i) => i.show_card_id === ids[0]);
    if (one && several(one) && !isGone(one)) return sendAside(one, (one.holds.aside ?? 0) + 1);
    setFresh(one && !isGone(one) ? one.show_card_id : null);
    const effect = holdEffect(holdsOf(ids), status);
    const line = bulk ? undefined : items.find((i) => i.show_card_id === ids[0]);
    // Taken back, and a card came for it that is still here.
    const came = line?.came && line.status === "traded" && (status === "available" || status === "reserved") ? items.find((i) => i.card_id === line.came!.card_id && i.status === "available") : undefined;
    if (came) {
      return setAsk({
        ids, status, bulk, danger: false, came: came.card_id, who: [{ id: came.card_id, name: "Take it out too" }], question: `${came.name} came for it. What about that one?`, yes: "Keep it", no: "Leave as is",
        effect: [`Taken out, it is not in My cards any more either.`, holdEffect([came.holds], "remove")].filter(Boolean).join(" "),
      });
    }
    const sale = line && several(line) && !isGone(line) && (status === "sold" || status === "traded") ? line : undefined;
    if (sale && (sale.holds.confirmed || sale.holds.aside)) {
      const { confirmed, aside = 0 } = sale.holds, holders = (sale.holds.holders ?? []).slice(0, 4), tight = left(sale) <= 0 || Boolean(sale.holds.away), said = saidFor(sale), put = `You put ${aside === 1 ? "one" : aside} aside.`;
      return setAsk({
        ids, status, bulk, danger: false, tight: Boolean(effect), no: "Leave as is",
        who: [...holders, ...said, ...(aside > said.length ? [{ id: "aside" as const, name: holders.length || said.length ? "One I put aside" : aside === 1 ? "The one on hold" : "One on hold" }] : [])],
        question: holders.length || said.length ? `Who took ${keptFor(sale.holds) > confirmed ? name : `this ${name}`}?` : aside === 1 ? `The ${name} on hold, or another one?` : `A ${name} on hold, or another one?`, yes: holders.length || said.length ? "Somebody else" : "Another one",
        effect: [holders.length > 0 && (confirmed === 1 ? `${holders[0].name} has ${holders[0].n ?? "one"} on hold.` : `${keptFor(sale.holds)} are on hold.`), holders.length > 0 && aside > 0 && put,
          tight && (aside ? "Every copy is on hold, so if it was another one, there is one fewer on hold." : "If it was somebody else, there is one too few, and the newest hold ends.")].filter(Boolean).join(" "),
      });
    }
    const held = status === "sold" || status === "traded" ? items.filter((i) => ids.includes(i.show_card_id) && !isGone(i) && !several(i)).flatMap((i) => i.holds.holders ?? []) : [];
    const said = !bulk && line && (status === "sold" || status === "traded") && !isGone(line) && !several(line) ? saidFor(line) : [];
    if (said.length && !held.length) return setAsk({ ids, status, bulk, danger: false, tight: true, who: said, question: "Who took it?", yes: "Somebody else", no: "Leave it", effect: askedToo(holdsOf(ids)) });
    if (held.length) {
      const names = [...new Set(held.map((h) => h.name))], who = names.length === 1 ? names[0] : "whoever had it on hold";
      return setAsk({
        ids, status, bulk, danger: false, tight: true, yes: "Somebody else", no: "Leave it", question: bulk ? "Who took them?" : "Who took it?",
        who: bulk ? [{ id: held[0].id, name: names.length === 1 ? names[0] : "Whoever had each on hold" }] : held.slice(0, 4),
        effect: [`If it was somebody else, ${who} hears that it is gone, not who has it.`, askedToo(holdsOf(ids))].filter(Boolean).join(" "),
      });
    }
    if (!effect && whole) { setAsk(null); setLast(null); return act({ ids, status }, () => setCardAction(ids[0], { status }, false, undefined, true)); }
    if (!effect) { setAsk(null); return sendStatus(ids, status, bulk, false); }
    setAsk({
      ids, status, bulk, effect, danger: false,
      question: bulk ? `Mark ${plural(ids.length, "card")} as ${STATUS_WORD[status]}?` : `Mark ${name} as ${STATUS_WORD[status]}?`,
      yes: `Yes, mark ${STATUS_WORD[status]}`, no: "Leave as is",
    });
  };
  const pickRemove = (ids: number[], bulk: boolean, name?: string) => {
    const went = goneOf(bulk ? ownIds : ids);
    setAsk({
      ids, remove: true, bulk, danger: true,
      effect: [holdEffect(holdsOf(ids), "remove"), items.some((i) => i.lot && ids.includes(i.show_card_id)) && "The lot goes on without it, and a group that agreed on it ends.",
        went.length > 0 && (bulk ? `${went.length} of the ${ownIds.length} ${went.length === 1 ? "is" : "are"} ${soldWord(went)} and ${went.length === 1 ? "stays" : "stay"} in the list.` : `It is marked ${soldWord(went)}, and is then not among the ${soldWord(went)} cards here any more.`), bulk ? "The cards stay in your collection." : "The card stays in your collection."].filter(Boolean).join(" "),
      question: bulk ? `Take ${plural(ids.length, "card")} out of this show’s case?` : `Take ${name} out of this show’s case?`,
      yes: bulk ? "Take them out" : "Take it out", no: bulk ? "Keep them" : "Keep it",
    });
  };
  const answerYes = (hold?: Hold, took?: number) => {
    if (!ask) return;
    const kept = ask.who?.find((w) => w.id === hold)?.n;
    if (kept && typeof hold === "number" && !ask.bulk) return setAsk({ ...ask, who: undefined, many: { hold, n: kept }, question: "How many did they take?", effect: "The rest is free again." });
    setAsk(null);
    if (ask.came && ask.status) return sendBack(ask.ids[0], ask.status, typeof hold === "number" ? hold : undefined);
    if (ask.remove) sendRemove(ask.ids, ask.bulk);
    else if (ask.status) sendStatus(ask.ids, ask.status, ask.bulk, !ask.who || Boolean(hold || ask.tight), hold ?? (ask.who ? "other" : undefined), took);
  };

  // In a search, or with the sold ones hidden, the row itself does not tell.
  const just = last && !kind && (query.trim() || hideGone) && items.some((i) => i.show_card_id === last.id && isGone(i)) ? last : null;
  const undo = (l: NonNullable<typeof last>) => l.from && !pending && <Button size="sm" variant="secondary" id={at.undo} className="min-h-11!" aria-label={`Undo: ${l.name}`} onClick={() => pickStatus([l.id], l.from!, false, l.name, l.whole)}>Undo</Button>;

  /** One line for what came in: under the card that was marked traded a moment ago. */
  const inFor = items.find((i) => i.show_card_id === (tell ?? (last?.word === "traded" ? last.id : 0)) && i.show_card_id !== skipped && i.status === "traded" && !i.got && !i.of)?.show_card_id;

  const cameOf = (id: number) => items.find((i) => i.show_card_id === id)?.got;

  const count = (test: (i: CaseItem) => boolean) => items.filter(test).length;
  // The rules of every other search here: "psa 9" is grade 9, not a PSA 10 numbered 9/102.
  const asked = askedOf(query);
  const look = useLook(items, (i) => cardSearchText({ cert_number: "", ...i }), asked, (i) => i.note), { only, exactly, noted } = look;
  const { hits, found: matches } = skuFirst(items, query, look.found, (these, words) => lookIn(these, (i) => cardSearchText({ cert_number: "", ...i }), words, false, (i) => i.note).found), meant = hits ? "" : look.meant;
  // "Griffey 89": number 89, and then those of 1989.
  const number = asPrinted(asked), numbered = new Set(number ? lookIn(matches, (i) => cardSearchText({ cert_number: "", ...i }), number, false).found : []);
  // The last one was put back: this is the whole case again.
  if (kind && !pending && !items.some((i) => i.status === kind)) setKind(null);
  const visible = kind ? items.filter((i) => i.status === kind) : hideGone ? matches.filter((i) => !isGone(i)) : matches;
  const asking = isEnough(asked);
  // Asked for by name at the table: those rows are ready to change.
  const few = asking && matches.filter((i) => !isCopy(i)).length <= FEW;
  const { boxes, say } = useBoxes(plan ?? NO_BOXES, showSlug);
  // Only once somebody asks: most visits to this page are not about a box.
  const layout = useMemo(() => (asking && boxes.length ? layOut(boxes, items.filter((i) => !i.of).map((i) => ({ ...i, cents: i.value?.cents ?? null, lot: i.lot !== undefined }))) : null), [asking, boxes, items]);
  const selected = items.filter((i) => picked.has(i.show_card_id)).map((i) => i.show_card_id);
  const hidden = selected.filter((id) => !visible.some((i) => i.show_card_id === id)).length;
  // Only cards that are loose and still there can go in a lot.
  const loose = items.filter((i) => picked.has(i.show_card_id) && !i.lot && !i.of && i.status === "available").map((i) => i.show_card_id);
  /** What only an owner does, taking out and for sale or not, leaves out the cards that are somebody else's. */
  const own = items.filter((i) => picked.has(i.show_card_id) && !i.of), ownIds = own.map((i) => i.show_card_id);
  /** Taking out a group leaves these: what went stays in the list of this show. */
  const goneOf = (ids: number[]) => items.filter((i) => ids.includes(i.show_card_id) && isGone(i)), soldWord = (of: CaseItem[]) => [...new Set(of.map((i) => i.status))].sort().join(" or ");
  const looseIds = own.filter((i) => !isGone(i)).map((i) => i.show_card_id);
  const toggle = (ids: number[], on: boolean) => {
    const next = new Set(picked);
    for (const id of ids) if (on) next.add(id); else next.delete(id);
    setPicked(next);
    near.current = items.find((i) => i.show_card_id === ids[0])?.card_id ?? 0;
    aloud(tickSays(items.filter((i) => next.has(i.show_card_id)).length, selected.length));
  };
  /** Right after a box that is ticked, for whoever moves by keys: the bar comes after all the lists. Out of sight until the focus is on it. */
  const toTicked = <button type="button" className="sr-only focus:not-sr-only focus:absolute focus:top-0 focus:left-9 focus:z-20 focus:rounded-lg focus:bg-ink focus:px-3 focus:py-2 focus:text-sm focus:w-max focus:max-w-[55vw] focus:text-left focus:font-bold focus:text-bg" onClick={() => aloud("", at.ticked)}>Change the {selected.length.toLocaleString("en-US")} ticked</button>;
  // A question about the selection goes stale when the selection changes.
  const bulkAsk = ask?.bulk && ask.ids.length === (ask.remove ? looseIds : selected).length && ask.ids.every((id) => picked.has(id)) ? ask : null;

  // Two questions, one field: what is typed stays when they change their mind.
  const questions = offer && (
    <div role="group" aria-label="What they ask" className="mt-3 flex overflow-hidden rounded-lg border-2 border-line-strong bg-surface font-bold">
      {([["have", room ? "Do you have it?" : "In my case"], ["buy", "Want to buy it?"]] as const).map(([value, label]) => (
        <button key={value} type="button" aria-pressed={asks === value} onClick={() => askCase(value)} className={cx("min-h-11 min-w-0 flex-1 px-2 py-1 leading-tight", asks === value && "bg-ink text-bg")}>{label}</button>
      ))}
    </div>
  );
  if (buying) {
    return (
      <div>
        {questions}
        <label htmlFor={FIND_ID} className="sr-only">The card they want to sell</label>
        <input
          id={FIND_ID} type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Which card is it?" autoComplete="off" autoCapitalize="none" autoCorrect="off" enterKeyHint="search"
          className={cx(FIELD, "mt-3 pr-3")}
        />
        <OfferHere
          slug={showSlug} who={offer.who} table={offer.table} skip={offer.skip} query={query} setQuery={setQuery} field={FIND_ID} onBought={() => { bought.current = true; }}
          box={(id) => { const place = layout?.where(id); return place ? placeWords(place) : ""; }}
        />
      </div>
    );
  }

  return (
    <div>
      <div className="text-sm">
        <ul aria-label="How your cards are doing" className="flex flex-wrap items-center gap-x-4">
          {STATUS_OPTIONS.map((o) => {
            const n = o.value === "reserved" ? items.reduce((sum, i) => sum + heldOf(i), 0) : count((i) => i.status === o.value), says = <><span className={kind === o.value ? undefined : "text-muted"}>{o.label}</span><span className="type-number text-base">{n}</span></>, look = "flex min-h-11 items-center gap-1.5";
            return (
              <li key={o.value}>
                {n > 0 && o.value === "sold" ? <Link href={`/my-shows/${showSlug}/sold`} className={cx(look, "-mx-1.5 rounded px-1.5 underline decoration-2 underline-offset-4")}>{says}</Link> : n > 0 && o.value === "traded" ? (
                  <button type="button" aria-pressed={kind === o.value} className={cx(look, "-mx-1.5 rounded px-1.5 underline decoration-2 underline-offset-4", kind === o.value && "bg-ink text-bg")} onClick={() => { setKind(kind ? null : "traded"); setQuery(""); setAsk(null); }}>{says}</button>
                ) : <span className={look}>{says}</span>}
              </li>
            );
          })}
        </ul>
      </div>

      {questions}
      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1">
        <div className="relative min-w-0 flex-1 basis-56">
          <label htmlFor={FIND_ID} className="sr-only">{room ? "Find a card in your case, or who else here has it" : "Find a card in your case"}</label>
          <input
            id={FIND_ID} type="search" value={query} onChange={(e) => { setQuery(e.target.value); setLast(null); setKind(null); }} placeholder={room ? "Do you have…?" : "Find a card in your case"}
            autoComplete="off" enterKeyHint="search"
            className={cx(FIELD, "pr-24")}
          />
          <ScanLink href={`/my-shows/${showSlug}/scan`} />
        </div>
        <Checkbox label="Hide sold and traded" checked={hideGone} onChange={(e) => { setHideGone(e.target.checked); setKind(null); }} />
      </div>
      <p className="sr-only" aria-live="polite">{pending ? "Saving" : query.trim() ? `${plural(visible.length, "card")} found` : ""}</p>
      {meant && <Instead q={asked} meant={meant} back={only} where="in this case" className="mt-3" />}
      {asking && <KindUnsaid q={asked} cards={items} className="mt-3" />}
      {just ? (
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2" data-just>
          <p className="min-w-0 text-lg leading-snug font-bold wrap-anywhere">{cameOf(just.id) ? `${just.name} out, ${cameOf(just.id)} in.` : just.left === undefined ? `${just.name} is marked ${just.word}.` : `${just.n ?? "One"} ${just.name} ${just.n ? "are" : "is"} marked ${just.word}. ${just.left} left.`}</p>
          {undo(just)}
          {ask && !ask.bulk && ask.ids[0] === just.id ? <AskPanel ask={ask} onYes={answerYes} onNo={leave} /> : inFor === just.id && <TookIn key={just.id} id={just.id} name={just.name} onSkip={() => { setSkipped(just.id); goOn(); }} />}
        </div>
      ) : asking && matches.length > 0 && <p className="mt-3 text-lg leading-snug font-bold" data-own>{ownAnswer(matches, hits ? "" : look.surname)}{matches.some((i) => i.rest) && <> <Link href={`/my-shows/${showSlug}/add?q=${encodeURIComponent(asked)}`} className="inline-flex min-h-11 items-center text-base underline decoration-2 underline-offset-4">Add to the case</Link></>}</p>}
      {asking && !just && layout && matches.length > 0 && <InBoxes key={asked} cards={matches.filter((i) => !i.of)} layout={layout} boxes={boxes} say={say} />}
      {/* Sold it themselves a moment ago: nobody asks who else has one. */}
      {room && !just && !hits && (
        <WhoHasIt
          slug={showSlug} showVendorId={room.showVendorId} vendorName={room.vendorName} skip={room.skip} q={asked} exactly={exactly}
          inCase={matches.length > 0} mine={matches.some((i) => i.status === "available" && i.location !== "off_site" && i.intent !== "pc")} onSent={() => setQuery("")} onAsk={setQuery} shown={meant}
          unsaid={kindAsked(asked) !== "" && !matches.length && items.some((i) => !i.category.trim())}
        />
      )}
      {visible.length === 0 && !(room && asking) && (
        <p className="mt-6 rounded-xl border-2 border-dashed border-line-strong px-4 py-8 text-center text-muted">No card in your case matches.</p>
      )}

      {kind && <div className="mt-3"><SoldList slug={showSlug} past={!boxes} /></div>}
      {(kind ? [{ value: kind, label: "Traded", hint: "" }] : LOCATION_OPTIONS).map((group) => {
        const cards = visible
          .filter((i) => kind || i.location === group.value)
          .sort((a, b) => Number(numbered.has(b)) - Number(numbered.has(a)) || byName.compare(a.name, b.name) || a.show_card_id - b.show_card_id);
        if (cards.length === 0) return null;
        const ids = cards.map((c) => c.show_card_id), here = kind ? cards.length : cards.filter((c) => !isGone(c)).length;
        const pieces = kind ? "" : piecesToo(here, piecesOf(cards.filter((c) => !isGone(c)).map((c) => ({ quantity: c.quantity, lent: c.of })))).slice(2);
        // On a busy day it is the search that finds a card. Of what does not lie in front of them, a few say what kind of cards those are.
        const most = kind ? Math.max(shown, STEP) : room && group.value !== "on_floor" && shown === FIRST && !query.trim() ? FEW_AWAY : shown;
        const allOn = ids.length > 0 && ids.every((id) => picked.has(id));
        return (
          <section key={group.value} aria-labelledby={`loc-${group.value}`} className="mt-6">
            <div className="flex items-end justify-between gap-3 border-b-2 border-ink pb-1.5">
              <div className="min-w-0">
                <h2 id={`loc-${group.value}`} className="type-title flex flex-wrap items-center gap-x-2 text-xl">
                  {group.value !== "traded" && <LocationDot location={group.value} className="size-4" />}
                  {group.label}
                  <span className="type-number rounded bg-sunken px-1.5 text-base">{here}</span>
                  {pieces && <span className="text-sm font-normal text-muted">{pieces}</span>}
                  {cards.length > here && <span className="text-sm font-normal text-muted">{(cards.length - here).toLocaleString("en-US")} sold or traded</span>}
                </h2>
                {kind ? <button type="button" className="min-h-11 text-sm font-bold underline decoration-2 underline-offset-4" onClick={() => setKind(null)}>Back to all my cards</button> : <p className="text-sm text-muted">{group.value === "off_site" && plan ? "Visitors find these and can ask you to bring them. To hide a card, take it out." : group.hint}</p>}
              </div>
              {cards.length > 1 && (
                <div className="relative shrink-0">
                  <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-bold">
                    <input type="checkbox" className="size-5 accent-primary" checked={allOn} onChange={() => toggle(ids, !allOn)} />
                    All
                  </label>
                  {allOn && toTicked}
                </div>
              )}
            </div>
            <ul className="mt-3 space-y-3">
              {cards.slice(0, most).map((card) => {
                const labels = holdLabels(card.holds);
                const wide = few || open === card.show_card_id;
                const cardAsk = ask && !ask.bulk && ask.ids[0] === card.show_card_id && just?.id !== card.show_card_id ? ask : null;
                return (
                <li
                  key={card.show_card_id} id={`card-${card.card_id}`}
                  className={cx("overflow-hidden rounded-xl border bg-surface", picked.has(card.show_card_id) ? "border-ink ring-2 ring-ink" : "border-line")}
                >
                  <CardRow
                    card={card}
                    value={card.value}
                    status={card.status}
                    leading={
                      <><label className="-m-2 flex size-11 cursor-pointer items-center justify-center">
                        <input
                          id={at.tick(card.card_id)} type="checkbox" className="size-5 accent-primary" aria-label={`Select ${card.name}`}
                          checked={picked.has(card.show_card_id)} onChange={(e) => toggle([card.show_card_id], e.target.checked)}
                        />
                      </label>{picked.has(card.show_card_id) && toTicked}</>
                    }
                  />
                  {(labels.held || labels.waiting || several(card)) && (
                    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 pb-2 text-sm font-bold md:px-4">
                      {several(card) && <span data-copies>{card.quantity} copies</span>}
                      {labels.held && <span className="rounded bg-reserved-bg px-2 py-0.5 text-reserved-fg">{labels.held}</span>}
                      {several(card) && Boolean(card.holds.aside) && !isGone(card) && !card.lot && (
                        <>
                          {left(card) > 0 && <button type="button" className="min-h-11 underline decoration-2 underline-offset-4" aria-label={`Hold another ${card.name}`} onClick={() => sendAside(card, card.holds.aside! + 1)}>Hold another</button>}
                          <button type="button" className="min-h-11 underline decoration-2 underline-offset-4" aria-label={`Let one ${card.name} go`} onClick={() => sendAside(card, card.holds.aside! - 1)}>Let one go</button>
                        </>
                      )}
                      {labels.waiting && (
                        <Link href="/reservations?tab=requests" className="underline decoration-2 underline-offset-4">{labels.waiting}</Link>
                      )}
                    </p>
                  )}
                  {!isGone(card) && !card.lot && (backs || asides[card.show_card_id]) && byHand(card) > 0 && (
                    <div className="px-3 pb-2 md:px-4">
                      <AsideFor card={card.show_card_id} name={card.name} notes={asides[card.show_card_id] ?? []} rest={byHand(card) - (asides[card.show_card_id]?.length ?? 0)} backs={backs} fresh={fresh === card.show_card_id} />
                    </div>
                  )}
                  {(card.sku || noted?.has(card) || ((card.table !== undefined || card.place) && !isGone(card))) && (
                    <p className="flex flex-wrap gap-x-3 px-3 pb-2 text-sm wrap-anywhere md:px-4">
                      {card.table !== undefined && !isGone(card) && (
                        <button type="button" className="min-h-11 text-left" data-table aria-expanded={placing === card.show_card_id} onClick={() => setPlacing(placing === card.show_card_id ? null : card.show_card_id)}>
                          Table: <b className="underline decoration-2 underline-offset-4">{card.table || "not said"}</b><span className="sr-only">, change it for {card.name}</span>
                        </button>
                      )}
                      {card.place && !isGone(card) && <span className="self-center font-bold">{card.place}</span>}
                      {card.sku && <span className="self-center text-muted" data-sku>{card.sku}</span>}
                      {/* Not what it says: somebody may be looking on. */}
                      {noted?.has(card) && <span className="self-center text-muted" data-noted>in your note</span>}
                      {placing === card.show_card_id && !isGone(card) && (
                        <span role="group" aria-label={`Which table is ${card.name} on?`} className="flex basis-full flex-wrap gap-2 pb-1">
                          {[...tables, ""].filter((t) => t !== card.table).map((t) => (
                            <button key={t} type="button" className="min-h-11 min-w-11 rounded-lg border-2 border-line-strong bg-surface px-3 font-bold hover:border-ink" onClick={() => { setPlacing(null); act({ ids: [card.show_card_id], table: t }, () => bulkCaseAction([card.show_card_id], { table: t })); }}>{t || "Not said"}</button>
                          ))}
                        </span>
                      )}
                    </p>
                  )}
                  {card.got && card.status === "traded" && <p className="px-3 pb-2 text-sm font-bold wrap-anywhere md:px-4" data-came>{card.name} out, {card.got} in</p>}
                  {card.back && card.status === "traded" && <p className="px-3 text-sm font-bold md:px-4" data-back><Link href={card.back.href} className="inline-flex min-h-11 items-center underline decoration-2 underline-offset-4 wrap-anywhere">{card.back.words}</Link></p>}
                  {card.of && (
                    <p className="px-3 pb-2 text-sm font-bold wrap-anywhere md:px-4" data-not-yours>
                      Not yours: <Link href={`/shows/${showSlug}/lent`} className="underline decoration-2 underline-offset-4">{card.of.owner}</Link>{card.of.cert && <span className="font-normal">, cert ends {card.of.cert}</span>}
                    </p>
                  )}
                  {card.lot && (
                    <p className="px-3 pb-2 text-sm font-bold wrap-anywhere md:px-4">
                      In the lot <Link href={`/shows/${showSlug}/lots/${card.lot.lot_id}`} className="underline decoration-2 underline-offset-4">{card.lot.name}</Link>. <span className="font-normal text-muted">It is held and sold as a whole.</span>
                    </p>
                  )}
                  {card.cover === "on" && (
                    <p className="px-3 pb-2 text-sm font-bold wrap-anywhere md:px-4">
                      {card.status === "available" && card.location === "on_floor" ? "Its label is covered. " : "Take the note off its label. "}<Link href={`/my-shows/${showSlug}/guess`} aria-label={`The code for visitors: ${card.name}`} className="underline decoration-2 underline-offset-4">Guess the grade</Link>
                    </p>
                  )}
                  {wide ? (
                  <div className="grid gap-2 px-3 pb-3 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] md:gap-3 md:px-4">
                    <Segmented
                      label={`Where ${card.name} is`} options={WHERE} value={card.location} onId={at.where(card.card_id)}
                      onPick={(location) => { if (location === "off_site") sentHome([card.show_card_id]); act({ ids: [card.show_card_id], location }, () => setCardAction(card.show_card_id, { location })); }}
                    />
                    <Segmented
                      label={`Status of ${card.name}`} options={STATUS_OPTIONS} value={card.status} onClass={(s) => STATUS_ON[s]} disabled={Boolean(card.lot)}
                      onPick={(status) => pickStatus([card.show_card_id], status, false, card.name)}
                    />
                  </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2 px-3 pb-3 md:justify-end md:px-4">
                      <Button size="sm" variant="secondary" className="min-h-11! flex-1 md:flex-none" aria-expanded={false} aria-label={`Change ${card.name}`} onClick={() => { setOpen(card.show_card_id); aloud(`${card.name}: where it is, and how it is doing.`, at.where(card.card_id)); }}>Change</Button>
                      {/* Before the show nothing sells yet: that stays under Change. Until dealers walk round while everybody sets up. */}
                      {(room || dealing || !plan) && !isGone(card) && !card.lot && <Button id={at.sold(card.card_id)} size="sm" variant="secondary" className="min-h-11! flex-1 md:flex-none" aria-label={`Sold: ${card.name}`} onClick={() => pickStatus([card.show_card_id], "sold", false, card.name)}>Sold</Button>}
                      {!just && last?.id === card.show_card_id && isGone(card) && undo(last)}
                      {kind === "traded" && !card.got && !card.of && inFor !== card.show_card_id && <Button size="sm" variant="secondary" className="min-h-11! flex-1 md:flex-none" aria-label={`What did you get for ${card.name}?`} onClick={() => { setSkipped(null); setTell(card.show_card_id); }}>What did you get?</Button>}
                      {isGone(card) && !pending && !card.back && <Button size="sm" variant="secondary" className="min-h-11! flex-1 md:flex-none" aria-label={`Hand it over: ${card.name}`} href={`/my-shows/${showSlug}/handover/${card.show_card_id}`}>Hand it over</Button>}
                    </div>
                  )}
                  {inFor === card.show_card_id && !just && !cardAsk && <div className="px-3 pb-3 md:px-4"><TookIn id={card.show_card_id} name={card.name} onSkip={() => { setTell(null); setSkipped(card.show_card_id); aloud("", at.tick(card.card_id)); }} /></div>}
                  {wide && plan && card.location === "off_site" && !isGone(card) && !card.of && !cardAsk && !atHome.includes(card) && <p className="px-3 pb-2 text-sm md:px-4">Visitors still find it and can ask you to bring it.</p>}
                  {cardAsk && (
                    <div className="px-3 pb-3 md:px-4"><AskPanel ask={cardAsk} onYes={answerYes} onNo={leave} /></div>
                  )}
                  {wide && <div className="flex flex-wrap items-center gap-x-5 border-t border-line px-3 text-sm md:px-4">
                    {(card.status === "sold" || card.status === "traded") && !pending && !card.back && (
                      // Not fetched ahead: opening it starts a code.
                      <Link prefetch={false} href={`/my-shows/${showSlug}/handover/${card.show_card_id}`} aria-label={`Hand it over: ${card.name}`} className="flex min-h-11 items-center font-bold text-primary underline decoration-2 underline-offset-4">
                        Hand it over
                      </Link>
                    )}
                    {card.stamp && (card.status === "available" || card.status === "reserved") && card.location !== "off_site" && (
                      <Link prefetch={false} href={`/my-shows/${showSlug}/stamp/${card.show_card_id}`} aria-label={`Show the stamp code for ${card.name}`} className="flex min-h-11 items-center font-bold text-primary underline decoration-2 underline-offset-4">
                        Stamp code
                      </Link>
                    )}
                    {card.cover === "can" && card.status === "available" && card.location === "on_floor" && (
                      <button type="button" aria-label={`Cover the label of ${card.name}, for visitors to guess the grade`} className="flex min-h-11 items-center font-bold underline decoration-line-strong decoration-2 underline-offset-4 hover:decoration-ink" onClick={() => cover(card.show_card_id)}>
                        Cover the label
                      </button>
                    )}
                    <Link href={`/shows/${showSlug}/cards/${card.show_card_id}`} className="flex min-h-11 items-center font-bold underline decoration-line-strong decoration-2 underline-offset-4 hover:decoration-ink">
                      What visitors see
                    </Link>
                    {/* A row that is gone needs the space for handing it over. */}
                    {card.status !== "sold" && card.status !== "traded" && !card.of && (
                      <Link href={`/cards/${card.card_id}?case=${showSlug}`} className="flex min-h-11 items-center font-bold underline decoration-line-strong decoration-2 underline-offset-4 hover:decoration-ink">
                        Edit card
                      </Link>
                    )}
                    {several(card) && !card.of && !card.lot && !isGone(card) && <button type="button" disabled={pending} className="flex min-h-11 items-center text-left font-bold underline decoration-line-strong decoration-2 underline-offset-4 hover:decoration-ink" onClick={() => oneLess(card)}>One fewer, not sold here</button>}
                    {fewer?.show_card_id === card.show_card_id && fewer.quantity === card.quantity + 1 && !pending && <span className="flex min-h-11 items-center gap-2 font-bold">{card.quantity} now. <button id={at.undoFewer} type="button" className="min-h-11 underline decoration-2 underline-offset-4" onClick={() => oneLess(card, true)}>Undo</button></span>}
                    {card.of ? <Link href={`/shows/${showSlug}/lent`} aria-label={`Give it back: ${card.name}`} className="ml-auto flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">Give it back</Link> : <button
                      type="button" className="ml-auto flex min-h-11 items-center font-bold text-danger-text underline decoration-2 underline-offset-4"
                      aria-label={`Take out ${card.name}`}
                      onClick={() => pickRemove([card.show_card_id], false, card.name)}
                    >
                      Take out
                    </button>}
                  </div>}
                </li>
                );
              })}
            </ul>
            {cards.length > most && (
              <Button variant="secondary" block className="mt-3" onClick={() => setShown(shown + STEP)}>Show more ({(cards.length - most).toLocaleString("en-US")} left)</Button>
            )}
          </section>
        );
      })}

      <div className="mt-6 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p className="min-w-0 flex-1 basis-64 text-sm text-muted">
          The dollar figure by each card is a market value or the number from your own file, and says which. There is no price to set: you name yours at the booth.
        </p>
        <RefreshValuesButton showId={showId} />
      </div>

      {(selected.length > 0 || error || done || justTaken || atHome.length > 0) && (
        <div className="sticky bottom-[calc(var(--tabs-h)+0.5rem+env(safe-area-inset-bottom))] z-30 mt-4 space-y-2 md:bottom-4">
          {(error || done) && (
            <Notice quiet tone={error ? "error" : "success"} className="flex items-center justify-between gap-3 shadow-case">
              <span>{error || done}</span>
              <button type="button" className="shrink-0 underline underline-offset-4" onClick={() => { setError(""); setDone(""); goOn(); }}>Dismiss</button>
            </Notice>
          )}
          {!error && <JustTaken showId={showId} />}
          {atHome.length > 0 && !error && (
            <HomeNote
              name={atHome[0].name} many={atHome.length > 1} disabled={pending} onOk={() => { setHomed([]); goOn(); }}
              effect={[holdEffect(atHome.map((i) => i.holds), "remove"), atHome.some((i) => i.lot) && "The lot goes on without it, and a group that agreed on it ends."].filter(Boolean).join(" ")}
              onHide={() => { setHomed([]); sendRemove(atHome.map((i) => i.show_card_id), true); }}
            />
          )}
          {selected.length > 0 && (
            <section aria-label="Actions for selected cards" className="max-h-[calc(100dvh-var(--header-h)-var(--tabs-h)-1rem)] space-y-2 overflow-y-auto rounded-xl border-2 border-ink bg-surface px-3 py-1.5 shadow-case" data-picked>
              <div className="flex flex-wrap items-center gap-x-3">
                <p className="min-w-0 flex-1 basis-20 text-sm leading-tight font-bold">{selected.length.toLocaleString("en-US")} ticked{hidden > 0 && <span className="font-normal">, {hidden} not in this search</span>}</p>
                <button type="button" className="min-h-11 text-sm underline underline-offset-4" onClick={unpick}>Clear</button>
                {!bulkAsk && <Button id={at.ticked} size="sm" variant="secondary" className="min-h-11!" aria-label={more ? "Fewer things to do with the ticked cards" : "Change the ticked cards"} aria-expanded={more} onClick={() => { setMore(!more); setLotting(false); setSorting(false); }}>{more ? "Less" : "Change"}</Button>}
              </div>
              {bulkAsk ? (
                <AskPanel ask={bulkAsk} onYes={answerYes} onNo={leave} />
              ) : lotting && lots ? (
                <MakeLot
                  showId={showId} ids={loose} left={selected.length - loose.length} lots={lots} onBack={() => setLotting(false)}
                  onMade={(message) => { setLotting(false); setPicked(new Set()); setError(""); setDone(message); goOn(message); }}
                />
              ) : more && (
                <>
                <div className="grid gap-2 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
                  <Segmented label="Move selected cards to" options={WHERE} onPick={(location) => { if (location === "off_site") sentHome(selected); act({ ids: selected, location }, () => bulkCaseAction(selected, { location }), true); }} />
                  {!sorting && <Segmented label="Mark selected cards as" options={STATUS_OPTIONS} onPick={(status) => pickStatus(selected, status, true)} />}
                </div>
                {tables.length > 0 && !sorting && (
                  <Select
                    aria-label="Move the selected cards to a table" value="-" options={[{ value: "-", label: "Move to table…" }, ...tables.map((t) => ({ value: t, label: t })), { value: "", label: "Not said" }]}
                    onChange={(e) => { const table = e.target.value; act({ ids: selected, table }, () => bulkCaseAction(selected, { table }), true); }}
                  />
                )}
                {sorting && (
                  <div role="group" aria-label="The selected cards are" className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] gap-2">
                    {INTENT_OPTIONS.map((o) => (
                      <Button key={o.value} size="sm" variant="secondary" className="min-h-11!" onClick={() => act({ ids: ownIds, intent: o.value }, () => bulkIntent(own.map((i) => i.card_id), o.value), true)}>{o.value === "pc" ? "Personal collection, not for sale" : o.label}</Button>
                    ))}
                  </div>
                )}
                {own.length > 0 && <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] gap-2">
                  <Button size="sm" variant="secondary" className="min-h-11!" aria-expanded={sorting} onClick={() => setSorting(!sorting)}>{sorting ? "Back" : "For sale or not"}</Button>
                  <Button size="sm" variant="secondary" className="min-h-11!" disabled={!looseIds.length} onClick={() => pickRemove(looseIds, true)}>Take out</Button>
                </div>}
                {own.length > 0 && !looseIds.length && <p className="text-sm">{own.length === 1 ? "It is" : "They are"} {soldWord(own)}, and {own.length === 1 ? "stays" : "stay"} in the list of this show.</p>}
                {own.length > 0 && own.length < selected.length && <p className="text-sm">Taking out, and for sale or not, are for your own cards. {plural(selected.length - own.length, "card")} here {selected.length - own.length === 1 ? "is" : "are"} not yours.</p>}
                {lots && loose.length > 0 && (loose.length > 1 || lots.length > 0) && <Button size="sm" variant="ghost" block onClick={() => setLotting(true)}>They go together: make a lot</Button>}
                </>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
