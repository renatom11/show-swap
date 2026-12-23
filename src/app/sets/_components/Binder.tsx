import { CardFace } from "@/components/CardFace";
import { cx } from "@/components/cx";
import type { BuiltSet, HoleOffer } from "@/lib/data";
import { slotLabel } from "@/lib/sets/checklist";
import css from "./binder.module.css";

/** Every pocket of a set as one small picture: filled, empty, or empty and in the room. */
export function SetStrip({ set, here, className }: { set: BuiltSet; here: ReadonlySet<string>; className?: string }) {
  const holes = set.missing.filter((s) => here.has(s)).length;
  return (
    <div
      role="img"
      aria-label={`${set.have.size} of ${set.slots?.length ?? 0} pockets filled${holes ? `, ${holes} of the empty ones can be filled at the show` : ""}`}
      className={cx(css.sheet, css.strip, className)}
    >
      {set.slots?.map((s) => <i key={s} className={set.have.has(s) ? css.on : here.has(s) ? css.here : undefined} />)}
    </div>
  );
}

const PER_PAGE = 9;
export interface BinderPagesProps {
  set: BuiltSet;
  names: Record<string, string>;
  /** Slot -> the best copy at the chosen show. */
  here: ReadonlyMap<string, HoleOffer>;
}
/** The set in 3x3 pocket pages. A pocket is a button that PocketSheet around it listens to. */
export function BinderPages({ set, names, here }: BinderPagesProps) {
  const slots = set.slots ?? [];
  const pages = Array.from({ length: Math.ceil(slots.length / PER_PAGE) }, (_, i) => slots.slice(i * PER_PAGE, (i + 1) * PER_PAGE));
  return (
    <ol className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
      {pages.map((page, i) => (
        <li key={page[0]} id={`page-${i + 1}`} className={cx(css.sheet, css.page)}>
          <span className={css.rings} aria-hidden="true"><i /><i /><i /></span>
          <h3 className="mb-1.5 flex justify-between text-sm font-bold">
            <span className="type-number">{slotLabel(page[0])}{page.length > 1 && ` to ${slotLabel(page[page.length - 1])}`}</span>
            <span className="font-normal opacity-75">Page {i + 1}</span>
          </h3>
          <ul className={css.pockets}>
            {page.map((slot) => <li key={slot} className="min-w-0"><Pocket set={set} slot={slot} name={names[slot] ?? ""} offer={here.get(slot)} /></li>)}
          </ul>
        </li>
      ))}
    </ol>
  );
}

function Pocket({ set, slot, name, offer }: { set: BuiltSet; slot: string; name: string; offer?: HoleOffer }) {
  const label = slotLabel(slot);
  if (set.have.has(slot)) {
    const card = set.have.get(slot);
    return (
      <button type="button" data-slot={slot} aria-label={`${label} ${card?.name ?? name}: in your binder`} className={cx(css.pocket, "overflow-hidden")}>
        <CardFace
          card={{
            category: set.category, set_name: set.name, year: null, variant: "", image_url: "", ...card,
            name: card?.name ?? (name || set.name), card_number: label,
            // A binder holds cards, not slabs: the grade is one tap away.
            grader: "", grade: "",
          }}
        />
      </button>
    );
  }
  return (
    <button
      type="button" data-slot={slot} className={cx(css.pocket, css.hole, offer && css.glow)}
      aria-label={`${label} ${name}: missing${offer ? `, at ${offer.entry.booth ? `booth ${offer.entry.booth}` : offer.entry.vendor_name}` : ""}`}
    >
      <span className="type-number text-2xl leading-none">{label}</span>
      {name && <span className="line-clamp-2 max-w-full text-[0.6875rem] leading-tight wrap-anywhere">{name}</span>}
      {offer && (
        <span className="type-number mt-0.5 max-w-full truncate rounded bg-[#ffe23d] px-1.5 text-sm leading-5 text-[#171500]">{offer.entry.booth || "Here"}</span>
      )}
    </button>
  );
}
