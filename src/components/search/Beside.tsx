// What stands under the cards of a search, for whoever meant something next to it. Nothing here is counted with the cards above.
import { BoothTag } from "@/components/BoothTag";
import { cx } from "@/components/cx";
import { cardSetLine } from "@/components/format";
import Link from "@/components/Link";
import { bareSay } from "@/lib/dig/boxes";
import { properLabel } from "@/lib/search/label";
import type { SurnameCard } from "@/lib/search/surname";
import { typeWords, type PokemonType } from "@/lib/search/types";
import type { Card } from "@/lib/types";

const LINK = "inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4";

/** "Fire" is a word on a card, and a kind of Pokemon. */
export const TypeLine = ({ type, href }: { type: PokemonType; href: string }) => <p className="mt-6" data-type-line><Link href={href} className={LINK}>Show {typeWords(type)}</Link></p>;

/** "Water" found three cards that say so, and 256 Pokemon are what most people mean: above the first card. */
export const TypeFirst = ({ type, count, href }: { type: PokemonType; count: number; href: string }) => <p className="mb-3" data-type-first><Link href={href} className={LINK}>{count.toLocaleString("en-US")} {typeWords(type)} here</Link></p>;
/** So few cards found that a kind of Pokemon goes above them. */
const FEW_OF_WORD = 6;
/** "Fire" is on nine cards, most of them from a set called FireRed, and 214 Pokemon are of that type. */
export const typeOnTop = (cards: number, ofType: number): boolean => cards <= FEW_OF_WORD || cards * 4 <= ofType;

/** "Vintage Vault gengar" shows that table's cards, or says that it has none and others do. */
export const AtTable = ({ vendor, what, elsewhere, href }: { vendor: string; what: string; elsewhere: boolean; href: string }) => (
  <p className="mb-3 leading-snug wrap-anywhere" data-at-table>{elsewhere ? <><b>{vendor}</b> has not listed {what ? <>“{what}”</> : "that"}. These are at other tables.</> : <>Only what <b>{vendor}</b> has listed. <Link href={href} className={LINK}>{what ? `“${what}”` : "The same"} at every table</Link></>}</p>
);

/** "Pikachu or Charizard" shows the cards of both. */
export const EachAlone = ({ parts, href }: { parts: readonly string[]; href: (one: string) => string }) => (
  <p className="mb-3 flex flex-wrap items-center gap-x-4 leading-snug" data-each-alone>Only one of them:{parts.map((p) => <Link key={p} href={href(p)} className={LINK}><span className="min-w-0 wrap-anywhere">{properLabel(p)}</span></Link>)}</p>
);

const MOST = 4;
/** "Roberto Clemente" was looked for, and these cards say "Clemente". */
export function OnlySurname({ surname, cards, base, more, className }: { surname: string; cards: readonly SurnameCard[]; base: string; /** Where all of them are. */ more: string; className?: string }) {
  const name = surname[0].toUpperCase() + surname.slice(1);
  return (
    <section aria-label={`Listed only as ${name}`} className={cx("max-w-2xl", className)} data-only-surname>
      <h3 className="type-title text-xl wrap-anywhere">Listed only as “{name}”</h3>
      <p className="mb-2 text-sm text-muted">The vendor wrote no first name, so look who it is.</p>
      <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
        {cards.slice(0, MOST).map((c) => (
          <li key={c.show_card_id} className="px-4 py-2">
            <Link href={`${base}/cards/${c.show_card_id}`} className={cx(LINK, "min-w-0")}><span className="min-w-0 wrap-anywhere">{[c.name, cardSetLine(c as Pick<Card, "year" | "set_name" | "card_number" | "variant">), [c.grader, c.grade].filter(Boolean).join(" ")].filter(Boolean).join(" · ")}</span></Link>
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 pb-1"><BoothTag booth={c.booth} /><span className="min-w-0 wrap-anywhere">{c.vendor_name}</span></p>
          </li>
        ))}
      </ul>
      {cards.length > MOST && <Link href={more} className={LINK}>See all {cards.length}</Link>}
    </section>
  );
}

const LINES = 3;
/** The boxes a search is about, a line for each table. */
export function BoxLines({ found, base, className }: { found: readonly { table: { show_vendor_id: number; vendor: string; booth: string }; box: { kind: "box" | "binder" }; says: readonly string[] }[]; base: string; className?: string }) {
  const lines = found.filter((f, i) => found.findIndex((x) => x.table.show_vendor_id === f.table.show_vendor_id) === i)
    .map((f) => <BoxLine key={f.table.show_vendor_id} vendor={f.table.vendor} booth={f.table.booth} say={f.says[0]} kind={f.box.kind} href={`${base}/dig/${f.table.show_vendor_id}?set=${encodeURIComponent(bareSay(f.says[0]))}`} />);
  if (!lines.length) return null;
  return (
    <div className={cx("max-w-2xl", className)} data-boxes>
      {lines.slice(0, LINES)}
      {lines.length > LINES && <details><summary className={cx(LINK, "w-fit cursor-pointer")}>{lines.length - LINES === 1 ? "1 more table with a box" : `${lines.length - LINES} more tables with a box`}</summary>{lines.slice(LINES)}</details>}
    </div>
  );
}

/** One line for one table: "Lucille’s Attic, booth 14, has a box of 1950s Topps to dig through". */
export const BoxLine = ({ vendor, booth, say, kind, href }: { vendor: string; booth: string; say: string; kind: "box" | "binder"; href: string }) => (
  <p className="leading-snug wrap-anywhere" data-box-line><Link href={href} className="inline-block py-2.5 font-bold underline decoration-2 underline-offset-4">{vendor}{booth ? `, booth ${booth},` : ""} has a {kind} of {bareSay(say)} to dig through</Link></p>
);
