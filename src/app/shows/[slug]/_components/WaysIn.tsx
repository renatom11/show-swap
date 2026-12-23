// Every way into a show besides searching and "What now?", behind one control. What has something for this person comes first,
// with what that is; the rest is there too, quietly. ADDING A PAGE TO A SHOW? Give it a line in waysIn(), and nothing on the page itself.
import Link from "next/link";
import type { ReactNode } from "react";
import { cx } from "@/components/cx";
import { plural } from "@/components/format";
import {
  AskIcon, BinderIcon, BoothIcon, BoxIcon, CardsIcon, CartIcon, ClockIcon, LoopIcon, LotIcon, MapIcon, PictureIcon, PostIcon, RouteIcon, SignIcon, StampIcon, TableIcon, WarmUpIcon, type IconProps,
} from "@/components/icons";
import type { WhatNow } from "@/lib/data";
import { spanText } from "@/lib/hours";

export interface Way {
  title: string;
  /** What it holds for them, or what it is. */
  note: string;
  href: string;
  icon: (p: IconProps) => ReactNode;
  /** There is something in it for this person right now. */
  mine: boolean;
}
export interface WaysInput {
  base: string;
  slug: string;
  phase: "live" | "upcoming" | "past";
  has: WhatNow["has"];
  hasTaste: boolean;
  /** Cards on last call, for anybody. */
  called: number;
  /** Minutes until the doors close. */
  left: number | null;
  lots: number;
  /** Their own table at this show. */
  registered: boolean;
  /** A trade night that is on or to come. */
  night: { note: string; mine: boolean } | null;
  /** The copies of a card they have compared, and the one they held last. */
  copies?: { id: number; count: number } | null;
  /** Entries on their own list of cards to sell. */
  selling?: number | null;
}

const answers = (n: number) => `${n} ${n === 1 ? "needs" : "need"} your answer`;

export function waysIn({ base, slug, phase, has, hasTaste, called, left, lots, registered, night, copies, selling }: WaysInput): Way[] {
  const ways: Way[] = [];
  const open = phase !== "past";
  if (registered) ways.push({ title: "Your case", note: open ? "Your cards at this show, and what people ask" : "How it went", href: `/my-shows/${slug}`, icon: BoothIcon, mine: true });
  if (open) ways.push({ title: "Walk my list", note: has.booths ? `${plural(has.booths, "booth")} on your route` : "One route past every booth with a card you want", href: `${base}/walk`, icon: RouteIcon, mine: has.booths > 0 });
  if (night) ways.push({ title: "Trade night", note: night.note, href: `${base}/trade-night`, icon: TableIcon, mine: night.mine });
  if (has.map) ways.push({ title: "Floor map", note: "Find a booth", href: `${base}/map`, icon: MapIcon, mine: false });
  if (called) {
    ways.push({ title: "Last call", note: has.called ? `${plural(has.called, "card")} for you` : `Cards vendors want to talk about before closing${left ? `, ${spanText(left)} left` : ""}`, href: `${base}/last-call`, icon: ClockIcon, mine: has.called > 0 });
  }
  if (open) ways.push({ title: "Three-way trades", note: has.loops ? answers(has.loops) : "Your card goes to one person, and theirs gets you yours", href: `${base}/loops`, icon: LoopIcon, mine: has.loops > 0 });
  if (lots) ways.push({ title: "Share a lot", note: has.splits ? answers(has.splits) : "Want only a few cards of a lot? Buy it with others", href: `${base}/lots`, icon: LotIcon, mine: has.splits > 0 });
  if (has.holes) ways.push({ title: "Finish my sets", note: `${plural(has.holes, "missing card")} ${phase === "live" ? "here" : "coming"}`, href: `/sets?show=${slug}`, icon: BinderIcon, mine: true });
  if (has.exhibits) {
    ways.push({ title: "Cards just to see", note: has.stamps ? `You have seen ${has.stamps} of ${has.exhibits}` : `${has.exhibits} not for sale${phase === "past" ? "" : ", and their owners will show you"}`, href: `${base}/trail`, icon: StampIcon, mine: has.stamps > 0 });
  }
  if (open) ways.push({ title: "Sell your cards", note: selling ? `The tables for the ${plural(selling, "entry", "entries")} on your list` : "Which tables here buy what you brought", href: `${base}/sell`, icon: CartIcon, mine: Boolean(selling) });
  if (copies) ways.push({ title: "The best copy", note: `You have looked at ${plural(copies.count, "copy", "copies")}`, href: `${base}/cards/${copies.id}/copies`, icon: CardsIcon, mine: true });
  if (has.day) ways.push({ title: "Your day, as a picture", note: "Where you went and what came of it, to keep or to share", href: `${base}/day${has.day}`, icon: PictureIcon, mine: true });
  if (hasTaste && open) ways.push({ title: "Cards you may like", note: "The booths that have them", href: `${base}/warm-up`, icon: WarmUpIcon, mine: true });
  else if (has.canWarmUp) ways.push({ title: "Find cards you like", note: "Say yes or no to a few, and get your booths", href: `${base}/warm-up`, icon: WarmUpIcon, mine: false });
  return ways;
}

export function organizerWays(base: string): Way[] {
  return [
    { title: "Edit the details", note: "Dates, door times, place", href: `${base}/edit`, icon: BoxIcon, mine: false },
    { title: "Lay out the floor map", note: "Booths, aisles, entrance", href: `${base}/edit/map`, icon: MapIcon, mine: false },
    { title: "See what people ask for", note: "Searches at your show", href: `${base}/edit/asks`, icon: AskIcon, mine: false },
    { title: "Print an entrance sign", note: "With a code to scan", href: `${base}/sign`, icon: SignIcon, mine: false },
    { title: "Post the hall", note: "A picture of it filling up", href: `${base}/post`, icon: PostIcon, mine: false },
  ];
}

function Ways({ title, ways, quiet }: { title?: string; ways: readonly Way[]; quiet?: boolean }) {
  if (!ways.length) return null;
  return (
    <div className="border-t border-line first:border-t-0">
      {title && <h3 className="px-4 pt-3 text-sm font-bold text-muted">{title}</h3>}
      <ul className="py-1 md:grid md:grid-cols-2">
        {ways.map((w) => (
          <li key={w.href}>
            <Link href={w.href} className="flex min-h-14 items-center gap-3 px-4 py-2 -outline-offset-3 hover:bg-sunken">
              <w.icon className="shrink-0 text-muted" />
              <span className="min-w-0 leading-tight">
                <span className={cx("block", !quiet && "font-bold")}>{w.title}</span>
                <span className={cx("block text-sm", quiet ? "text-muted" : "text-ink")}>{w.note}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function WaysIn({ ways, organizer, about }: { ways: readonly Way[]; organizer?: readonly Way[]; /** On a phone only. */ about?: string }) {
  const mine = ways.filter((w) => w.mine), rest = ways.filter((w) => !w.mine);
  if (!ways.length && !organizer) return null;
  return (
    <nav aria-label="Everything else at this show" className="mt-3 max-w-2xl">
      <details className="group">
        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 rounded-lg border border-white/30 bg-black/15 px-4 font-bold group-open:rounded-b-none hover:border-white/70 [&::-webkit-details-marker]:hidden">
          <span>Everything else at this show{mine.length > 0 && <span className="font-normal text-on-felt"> · {mine.length} for you</span>}</span>
          <span aria-hidden="true" className="text-xl leading-none transition-transform group-open:rotate-180">⌄</span>
        </summary>
        <div className="on-surface overflow-hidden rounded-b-lg bg-surface">
          <Ways title={rest.length ? "With something for you" : undefined} ways={mine} />
          <Ways title={mine.length ? "Also here" : undefined} ways={rest} quiet={mine.length > 0} />
          {organizer && <Ways title="You run this show" ways={organizer} quiet />}
          {about && <p className="border-t border-line px-4 py-3 text-muted md:hidden">{about}</p>}
        </div>
      </details>
    </nav>
  );
}
