"use client";
// Without signal: what somebody asked for and what they look for, at the shows that are on their phone. It is part of the saved walk
// (PocketMine), so it goes with it when they sign out.
import { useEffect, useState, type ReactNode } from "react";
import { BoothTag } from "@/components/BoothTag";
import { Logo } from "@/components/Logo";
import { onSaved, readAllMine } from "@/components/pocket/store";
import { cardGradeLine, cardSetLine } from "@/components/format";
import { Badge, Button, EmptyState } from "@/components/ui";
import { agoText, isGone } from "@/lib/pocket/find";
import { heldTogether, type MineHold, type PocketMine, type PocketShow } from "@/lib/pocket/format";
import { keptOf } from "@/lib/several";
import { SavedShows } from "./SavedShows";

export const OWN_PAGES: ReadonlySet<string> = new Set(["/reservations", "/wants"]);
const LINK = "font-bold underline decoration-2 underline-offset-4";

/** One block for what was asked of one table in one go, in the order of the live page. */
export function SavedHolds({ show, holds }: { show: PocketShow; holds: readonly MineHold[] }) {
  const cardOf = (h: MineHold) => show.cards.find((c) => c.show_card_id === h.show_card_id);
  const where = (card: ReturnType<typeof cardOf>) => card && <span className="mt-2 flex flex-wrap items-center gap-2"><BoothTag booth={card.booth} /><span className="wrap-anywhere">{card.vendor_name}</span></span>;
  const one = (h: MineHold, alone: boolean) => {
    const card = cardOf(h);
    return (
      <li key={h.show_card_id} className={alone ? "rounded-xl border border-line bg-surface p-4" : "py-3"} data-hold>
        {card ? <a href={`/shows/${show.show.slug}/cards/${card.show_card_id}`} className={`wrap-anywhere ${LINK}`}>{card.name}</a> : <b>A card that is not in the saved copy</b>}
        {card && <span className="block text-sm text-muted">{[cardGradeLine(card), cardSetLine(card)].filter(Boolean).join(" · ")}</span>}
        {alone && where(card)}
        <span className="mt-2 block">{card && isGone(card) ? `This card has been ${card.status}.` : h.confirmed ? <><Badge tone="sale">Held for you</Badge>{(h.asks ?? 1) > 1 && ` ${keptOf({ asks: h.asks!, copies: h.copies ?? 1 })}`}</> : (h.asks ?? 1) > 1 ? `You asked for ${h.asks}. No answer yet.` : "Not answered yet."}{h.eta && ` You said “${h.eta}”.`}</span>
      </li>
    );
  };
  return (
    <ul className="space-y-3">{heldTogether(holds).map((asked) => asked.length === 1 ? one(asked[0], true) : (
      <li key={`with-${asked[0].with}`} className="rounded-xl border-2 border-line-strong bg-surface p-4 pb-1" data-asked-together>
        <p className="type-title text-lg">{asked.length} cards, asked for together</p>
        {where(asked.map(cardOf).find(Boolean))}
        <ul className="mt-2 divide-y divide-line border-t border-line">{asked.map((h) => one(h, false))}</ul>
      </li>
    ))}</ul>
  );
}

const wantsAt = (m: PocketMine) => m.at?.wants ?? m.savedAt;
/** `live`: the way to the page itself, once there is signal again. */
export function OwnView({ page, live }: { page: string; live: ReactNode }) {
  const [all, setAll] = useState<{ at: number; own: Awaited<ReturnType<typeof readAllMine>> } | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () => void readAllMine().then((own) => { if (alive) setAll({ at: Date.now(), own }); });
    load();
    const stop = onSaved(load);
    return () => { alive = false; stop(); };
  }, []);
  if (!all) return <div className="page"><Logo className="text-xl" /></div>;
  const holds = page === "/reservations", saved = (at?: number) => (at ? `Saved ${agoText(all.at - at)}` : "Saved earlier");
  // The same list for every show: the newest copy of it.
  const wants = [...all.own].sort((a, b) => (wantsAt(b.mine) ?? 0) - (wantsAt(a.mine) ?? 0)).find(({ mine }) => mine.wants)?.mine;
  return (
    <div className="page max-w-3xl!">
      <Logo className="text-xl" />
      <h1 className="type-display mt-5 mb-2 text-heading md:text-4xl">{holds ? "Holds" : "Want list"}</h1>
      <p className="mb-5 rounded-lg bg-sunken px-4 py-2.5" role="status">{live ? <><b>You have signal again.</b> This is still what your phone kept.</> : <><b>No signal.</b> {!all.own.length ? "Nothing of yours is on this phone." : holds ? "These are the holds you asked for at the shows on this phone. An answer may have come since." : `${saved(wants && wantsAt(wants))}. To change it you need signal.`}</>} {live || <Button variant="ghost" size="sm" onClick={() => location.reload()}>Try again</Button>}</p>
      {holds ? all.own.map(({ copy, mine }) => (
        <section key={copy.show.show.slug} className="mb-6">
          <h2 className="type-title text-xl wrap-anywhere">{copy.show.show.name}</h2>
          <p className="mb-3 text-muted">{saved(mine.at?.holds ?? mine.savedAt)}</p>
          {!mine.holds.length && <p>No holds.</p>}
          <SavedHolds show={copy.show} holds={mine.holds} />
        </section>
      )) : wants?.wants?.length ? (
        <ul className="divide-y divide-line rounded-xl border border-line bg-surface">{wants.wants.map((w, i) => <li key={i} className="px-4 py-3 wrap-anywhere" data-want><b>{w.query}</b>{w.detail && <span className="block text-sm text-muted">{w.detail}</span>}</li>)}</ul>
      ) : all.own.length > 0 && <EmptyState title="Nothing on your list when this copy was saved" />}
      <h2 className="type-title mt-8 mb-3 text-xl">On this phone</h2>
      <SavedShows />
    </div>
  );
}
