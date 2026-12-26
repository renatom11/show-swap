"use client";
// Where somebody stands at a table: one quiet line on a card's page and at a stop of the walk. What it writes down is on this phone only.
import { AskIcon } from "@/components/icons";
import { plural } from "@/components/format";
import type { MarketValueData } from "@/components/MarketValue";
import { boughtWords, soldHere, countBought, forCard, heard, isFor, rowsOf, saidWords, termsOf, type Asked, type Copy } from "@/lib/told/told";
import { NO_SHAPE } from "@/lib/told/from";
import { useNow, useTold } from "./kept";
import { MarketLine } from "./MarketLine";
import { SMALL_LINK, ToldRow } from "@/components/told/ToldRow";
import { Bought } from "@/components/told/Bought";
import { useBuy } from "@/components/told/OnCard";
import { useAsk, type PadPart, type Whose } from "@/components/told/useAsk";

/** Before anything is written down about it. */
export const ASK_LINE = "They told me a price, or I bought it";
const LINE = "inline-flex min-h-11 items-center gap-2 text-left leading-snug font-bold underline decoration-2 underline-offset-4";

export interface ToldProps extends Whose {
  card: Asked;
  /** The copies here as they are now. Null: not looked, because the show is not on. */
  copies: readonly Copy[] | null;
  value: MarketValueData | null | undefined;
  /** eBay's page of what was sold. */
  sales?: string;
  /** It can be asked about at a table today. */
  can: boolean;
  pad?: PadPart;
  /** The page says at its top that they bought it (./OnCard.tsx): the taps under which the account has it as bought. */
  taps?: readonly string[];
}
/** On the page of a card. */
export function Told({ card, copies, value, sales, can, pad, taps, ...whose }: ToldProps) {
  const book = useTold(whose.who, whose.slug), now = useNow(), ask = useAsk(whose, pad), bought = useBuy({ ...whose, card, taps: taps ?? [] });
  const { same, other } = forCard(book, card.key);
  const any = same.length + other.length > 0;
  // They have decided: what they were told for it is under "My money and prices" from then on.
  const have = Boolean(bought) || (!taps && whose.had?.includes(card.id) === true);
  if (!can && !any && !have) return null;
  const rows = (notes: typeof same) => (
    <ul className="divide-y divide-line">
      {rowsOf(notes, copies).map((r) => <ToldRow key={r.note.n} row={r} now={now} tz={whose.show.timezone} here={isFor(r.note, card)}><button type="button" onClick={() => ask.open([r.note], r.note)} className={SMALL_LINK}>Change<span className="sr-only"> what {r.note.vendor} said</span></button></ToldRow>)}
    </ul>
  );
  const line = can && <button type="button" onClick={() => ask.open([card], undefined, have)} className={LINE} data-told-ask><AskIcon className="shrink-0 text-muted" />{have ? "I bought another one here" : same.some((n) => isFor(n, card)) ? "Did they say something new, or did you buy it?" : ASK_LINE}</button>;
  return (
    <div data-told-card>
      {any && !have && (
        <section aria-labelledby="told-title" className="rounded-xl border-2 border-line-strong bg-surface px-4 pt-3 pb-1">
          <h2 id="told-title" className="type-title text-xl">What they told you</h2>
          <p className="text-sm text-muted">Only on this phone. The vendor never sees it.</p>
          {same.length > 0 && rows(same)}
          {other.length > 0 && <><h3 className="mt-2 border-t border-line pt-3 font-bold">Not the same thing: {card.key.endsWith("#raw") ? "in a slab" : "without a slab"}</h3>{rows(other)}</>}
          {value && <MarketLine what={` for ${card.label === NO_SHAPE ? "the card" : `the ${card.label}`} on this page`} value={value} sales={sales} className="border-t border-line py-2 leading-snug" />}
          <p className="border-t border-line"><a href={`/shows/${whose.slug}/told`} className={SMALL_LINK}>Before you decide</a></p>
        </section>
      )}
      <JustBought {...whose} card={card.id} top={taps !== undefined} />
      {line}
      {ask.ui}
    </div>
  );
}

/** At a stop of the walk: one line for all its cards. */
export function ToldAtStop({ cards, pad, ...whose }: Whose & { cards: readonly Asked[]; pad?: PadPart }) {
  const book = useTold(whose.who, whose.slug), now = useNow(), ask = useAsk(whose, pad);
  if (!cards.length) return null;
  const here = book.notes.filter((n) => cards.some((c) => isFor(n, c)) && !book.bought.some((x) => isFor(x, n)));
  // Not the numbers: the person at this table can see the phone.
  const others = new Set(book.notes.filter((n) => n.v !== cards[0].v && cards.some((c) => c.key === n.key)).map((n) => n.v)).size;
  return (
    <div className="mt-4 border-t border-line pt-2" data-told-stop>
      {here.map((n) => (
        <p key={n.n} className="flex flex-wrap items-center gap-x-3 leading-snug wrap-anywhere">
          <span className="min-w-0"><b translate={n.said === "number" ? "no" : undefined}>{saidWords(n)}</b>{termsOf(n) && `, ${termsOf(n)}`}{cards.length > 1 && ` for ${n.name}, ${n.label}`}{now > 0 && <span className="text-muted">, {heard(n.at, now, whose.show.timezone)}</span>}</span>
          <button type="button" onClick={() => ask.open([n], n)} className={SMALL_LINK}>Change<span className="sr-only"> what they said about {n.name}</span></button>
        </p>
      ))}
      <button type="button" onClick={() => ask.open(cards)} className={LINE} data-told-ask><AskIcon className="shrink-0 text-muted" />{here.length ? "Did they say something new, or did you buy it?" : ASK_LINE}</button>
      {others > 0 && <p><a href={`/shows/${whose.slug}/told`} className={SMALL_LINK}>You have numbers from {plural(others, "other table")}</a></p>}
      {ask.ui}
    </div>
  );
}

const JUST_MS = 30 * 60_000;
/** After "Done here": the table is behind them, and nobody looks at the phone any more. Goes once something is written down. */
export function ToldJustLeft({ cards, at, ...whose }: Whose & { cards: readonly Asked[]; at: number }) {
  const book = useTold(whose.who, whose.slug), now = useNow(), ask = useAsk(whose);
  const show = now > 0 && now - at < JUST_MS && cards.length > 0 && ![...book.notes, ...book.bought].some((n) => n.v === cards[0].v && n.at > at - JUST_MS);
  return (
    <div className="empty:hidden" data-told-left>
      {show && <button type="button" onClick={() => ask.open(cards)} className={LINE} data-told-ask><AskIcon className="shrink-0 text-muted" /><span className="min-w-0 wrap-anywhere">You were at booth {cards[0].booth || cards[0].vendor}. Did they tell you a price, or did you buy something?</span></button>}
      {ask.ui}
    </div>
  );
}

/** After "I bought it", above the walk or on the card's page (./Bought). */
export function JustBought(p: Whose & { card?: number; top?: boolean }) { return <Bought {...p} />; }
/** The way to the notebook, for a phone that has something in it. `top`: above the walk, where only purchases are said; then the one at the foot is silent about them. `left`: the wants that are left, and the purchases that are off them already. `taps`: without those, the purchases that the account knows. */
export function ToldLink({ who, slug, left, taps = left?.heard, top, className }: { taps?: readonly string[] | null; who: number; slug: string; top?: boolean; left?: { n: number; /** Null: all of them. */ heard: readonly string[] | null }; className?: string }) {
  const book = useTold(who, slug), n = book.notes.length;
  // Bought with another phone of theirs counts as well; what was paid there is not here.
  const have = countBought(book.bought) + (taps?.filter((b) => !book.bought.some((x) => x.b === b)).length ?? 0);
  // What they brought is said on the show's page alone, until something is bought or sold.
  const moved = have > 0 || soldHere(book).n > 0;
  if (top === undefined ? !n && !moved && !book.brought : top ? !moved : !n || moved) return null;
  const told = `What they told you: ${plural(n, "answer")}`;
  const words = !moved ? [top === undefined && boughtWords(book, null), n > 0 && told].filter(Boolean).join(" · ") : boughtWords(book, left ? Math.max(0, left.n - (left.heard ? book.bought.filter((x) => x.ends && !left.heard!.includes(x.b)).length : 0)) : null, have);
  return <p className={className}><a href={`/shows/${slug}/told`} className={SMALL_LINK} data-told-link>{words}</a></p>;
}
