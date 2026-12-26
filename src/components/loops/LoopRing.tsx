import type { ReactNode } from "react";
import { BoothTag } from "@/components/BoothTag";
import { CardFace, type CardFaceData } from "@/components/CardFace";
import { cardGradeLine, formatPrice } from "@/components/format";
import { cx } from "@/components/cx";
import { isAsked, isOwn, type PriceSource } from "@/lib/pricing/types";

export interface RingPerson {
  me: boolean;
  name: string;
  /** Null for somebody without a table. */
  booth: string | null;
  gives: CardFaceData & { condition: string; value: { cents: number; source: PriceSource } | null };
}
export interface LoopRingProps {
  /** people[i] gives to people[i + 1], the last one to the first. The first is whoever is looking. Two or three. */
  people: RingPerson[];
  /** In the middle of the ring: a word or two. */
  children?: ReactNode;
}

/**
 * A trade loop as a circuit: you at the bottom, your card going up on the left, the card you get coming down on the right.
 * Decorative: LoopSentence says the same in words.
 */
export function LoopRing({ people, children }: LoopRingProps) {
  const [me, ...others] = people;
  const last = others[others.length - 1];
  const three = others.length === 2;
  return (
    <div aria-hidden="true" className="mx-auto grid w-full max-w-md grid-cols-3 text-center">
      {three ? (
        <>
          <Person person={others[0]} />
          <Hop card={others[0].gives} way="right" />
          <Person person={last} />
        </>
      ) : (
        <Person person={others[0]} wide />
      )}
      <Hop card={me.gives} way="up" label="You give" />
      <div className="flex items-center justify-center px-1 text-sm leading-tight font-bold text-muted">{children}</div>
      <Hop card={last.gives} way="down" label="You get" strong />
      <div className="type-title col-span-3 rounded-lg bg-ink py-2.5 text-lg text-bg">You</div>
    </div>
  );
}

function Person({ person, wide }: { person: RingPerson; wide?: boolean }) {
  return (
    <div className={cx("flex min-w-0 flex-col items-center justify-center gap-1 rounded-lg border-2 border-line-strong bg-surface px-1.5 py-2", wide && "col-span-3")}>
      <span className="line-clamp-3 text-sm leading-tight font-bold wrap-anywhere">{person.name}</span>
      {person.booth !== null && <BoothTag booth={person.booth} />}
    </div>
  );
}

const ARROW = { up: "m-auto mt-0 h-2.5 w-5", down: "m-auto mb-0 h-2.5 w-5", right: "my-auto mr-0 ml-auto h-5 w-2.5" };
const HEAD = { up: "0,10 10,0 20,10", down: "0,0 10,10 20,0", right: "0,0 10,10 0,20" };

/** One card on its way from one person to the next. */
function Hop({ card, way, label, strong }: { card: RingPerson["gives"]; way: "up" | "down" | "right"; label?: string; strong?: boolean }) {
  const sideways = way === "right";
  const grade = cardGradeLine(card);
  return (
    <div className={cx("relative flex min-w-0 flex-col items-center justify-center", sideways ? "px-3 pb-2" : "py-5")}>
      <span className={cx("absolute bg-line-strong", sideways ? "inset-x-0 top-1/2 h-1 -translate-y-1/2" : "inset-y-0 left-1/2 w-1 -translate-x-1/2")} />
      <svg viewBox={sideways ? "0 0 10 20" : "0 0 20 10"} className={cx("absolute inset-0 fill-line-strong", ARROW[way])}><polygon points={HEAD[way]} /></svg>
      <span className={cx("relative flex max-w-full flex-col items-center bg-surface", !sideways && "px-1 py-1")}>
        {label && <span className={cx("mb-1 text-xs leading-4 font-bold", strong ? "rounded bg-sale-bg px-1.5 py-0.5 text-sale-fg" : "py-0.5 text-muted")}>{label}</span>}
        <span className={sideways ? "w-11" : "w-16"}><CardFace card={card} compact /></span>
        <span className="mt-1 line-clamp-2 text-sm leading-tight font-bold wrap-anywhere">{card.name}</span>
        <span className="text-xs leading-4 text-muted">{[grade, card.value ? `${formatPrice(card.value.cents)}${isOwn(card.value) ? " in the owner’s file" : isAsked(card.value) ? " asked on eBay" : ""}` : "no value"].filter(Boolean).join(" · ")}</span>
      </span>
    </div>
  );
}

/** "You give your Typhlosion to Vintage Vault. Vintage Vault gives Gengar to Paldea Pulls. You get Umbreon from Paldea Pulls." */
export function LoopSentence({ people, titles, className }: { people: RingPerson[]; titles: string[]; className?: string }) {
  const last = people.length - 1;
  const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
  const name = (i: number) => (people[i].booth === null ? people[i].name.replace(/^(Another|A third) /, (m) => m.toLowerCase()) : people[i].name);
  return (
    <p className={className}>
      You give your <b>{titles[0]}</b> to {name(1)}.{" "}
      {people.length === 3 && <>{cap(name(1))} gives <b>{titles[1]}</b> to {name(2)}. </>}
      You get <b>{titles[last]}</b> from {name(last)}.
    </p>
  );
}
