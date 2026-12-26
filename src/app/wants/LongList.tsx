// The want list of somebody with twelve wants and more: one line for each, and the panel of one of them after a tap.
import Link from "@/components/Link";
import { BoothTag } from "@/components/BoothTag";
import { cx } from "@/components/cx";
import type { WantLine, WantLines } from "@/lib/data";
import type { Want } from "@/lib/types";
import { properLabel } from "@/lib/search/label";
import { hallLine, isPartial } from "@/lib/tables/hall";
import { isWhom } from "@/lib/wants/words";

const LINK = "font-bold underline decoration-2 underline-offset-4";
const url = (o: Record<string, string | number | undefined>, hash = "") => {
  const q = new URLSearchParams(Object.entries(o).flatMap(([k, v]) => (v ? [[k, String(v)]] : []))).toString();
  return `/wants${q ? `?${q}` : ""}${hash}`;
};

/** "Dana 14", "Shop 15": the notes that are names. Nothing where nobody wrote one. */
export function WhomChips({ wants, whom }: { wants: readonly Want[]; whom: string }) {
  const by = Map.groupBy(wants.filter((w) => isWhom(w.note)), (w) => w.note);
  if (!by.size) return null;
  const chip = (label: string, name: string, n: number) => (
    <Link key={name} href={url({ for: name }, "#list")} aria-current={whom === name ? "true" : undefined} className={cx("inline-flex min-h-11 max-w-full items-center rounded-lg border-2 px-3 text-sm font-bold wrap-anywhere", whom === name ? "border-ink bg-ink text-bg" : "border-line-strong bg-surface hover:border-ink")}>{label} {n}</Link>
  );
  return (
    <nav aria-label="For whom" className="flex flex-wrap gap-2" data-whom>
      {chip("Everybody", "", wants.length)}
      {[...by].sort(([a], [b]) => a.localeCompare(b)).map(([name, l]) => chip(name, name, l.length))}
    </nav>
  );
}

/** A card that is on the list twice counts once. */
const once = (list: readonly WantLine[]) => list.filter((l) => l.twin === undefined).length;

/** The number that stands by "At Great Lakes". */
export const linesAt = (lines: WantLines, showId: number) => (lines.show?.id === showId ? once(lines.here) : 0);

export function LongList({ lines: { show, live, hall, here, look, home, other, none }, open, whom }: { lines: WantLines; open?: number; whom: string }) {
  const part = hall !== null && isPartial(hall);
  const parts: [string, string, readonly WantLine[]][] = [
    [live ? "Here" : show ? `At ${show.name}` : "", "here", here], ["Here, but not for sale", "look", look], ["Listed, but not brought", "home", home], ["Here, but in another condition", "other", other], [show ? (part ? "Not listed so far" : "Not here") : "Not listed at any show right now", "none", none],
  ];
  const elsewhere = new Map([...here, ...look, ...home, ...other, ...none].flatMap((l) => (l.elsewhere ? [[l.elsewhere.id, l.elsewhere] as const] : [])));
  return (
    <div id="list" className="scroll-mt-20 space-y-6">
      {show && (
        <p className="wrap-anywhere">
          {live ? <>What is listed at <Link href={`/shows/${show.slug}`} className={LINK}>{show.name}</Link> right now.</> : <>What is listed so far for <Link href={`/shows/${show.slug}`} className={LINK}>{show.name}</Link>.</>}
          {[...elsewhere.values()].slice(0, 3).map((s) => <span key={s.id}> <Link href={url({ at: s.slug, for: whom }, "#list")} className={cx(LINK, "inline-flex min-h-11 items-center")}>See {s.name}</Link></span>)}
        </p>
      )}
      {parts.map(([title, kind, list]) => list.length > 0 && (
        <section key={kind} aria-label={`${title}: ${once(list)}`} data-want-part={kind}>
          <h2 className="type-title mb-2 text-xl wrap-anywhere">{title}: {once(list)}</h2>
          {kind === "none" && show && hall && part && <p className="mb-2 leading-snug" data-hall>{hallLine(hall, live ? "live" : "upcoming")}</p>}
          <ul className="divide-y divide-line rounded-xl border border-line bg-surface">{list.map((l) => <Line key={l.want.id} line={l} kind={kind} open={open} whom={whom} at={show?.slug} />)}</ul>
        </section>
      ))}
    </div>
  );
}

function Line({ line: { want: w, count, places, answer, elsewhere, unsaid, twin }, kind, open, whom, at }: { line: WantLine; kind: string; open?: number; whom: string; at?: string }) {
  const about = [w.copies > 1 && `you need ${w.copies}`, w.min_grade ? `graded ${w.min_grade}${w.min_grade < 10 ? " or better" : ""}` : w.form !== "any" && w.form, !whom && w.note, w.paused === 1 && "paused, no alerts"].filter(Boolean).join(" · ");
  return (
    <li className="flex flex-wrap items-center gap-x-4 px-4 py-1.5" data-want-line>
      <Link href={open === w.id ? url({ for: whom }, "#list") : url({ open: w.id, for: whom, at }, `#want-${w.id}`)} aria-expanded={open === w.id} className="flex min-h-11 min-w-0 flex-1 basis-40 items-center leading-snug">
        <span className="min-w-0 wrap-anywhere"><b className="underline decoration-2 underline-offset-4">{w.query}</b>{about && <span className="block text-sm text-muted">{about}</span>}</span>
      </Link>
      {places.length > 0 && (
        <p className="flex flex-wrap items-center gap-x-2">
          {places.map((p) => <Link key={p.href} href={p.href} className="inline-flex min-h-11 min-w-0 items-center gap-2 text-sm"><BoothTag booth={p.booth} /><span className="sr-only">{p.vendor} </span>{(answer || !p.booth) && <span className="min-w-0 underline underline-offset-4 wrap-anywhere">{answer ? p.label || "Condition not said" : p.vendor}</span>}</Link>)}
          {count > places.length && <span className="text-sm text-muted">{count - places.length} more</span>}
        </p>
      )}
      {twin !== undefined && <p className="w-full pb-2 text-sm text-muted wrap-anywhere" data-twin>The same card as “{twin}”, so it counts once.</p>}
      {unsaid && <p className="w-full pb-2 text-sm wrap-anywhere" data-set-unsaid>{unsaid}</p>}
      {answer?.slip && <p className="w-full text-sm">Did you mean <Link href={`/wants?edit=${w.id}&q=${encodeURIComponent(answer.slip)}#want-${w.id}`} className={cx(LINK, "inline-flex min-h-11 items-center")}>{properLabel(answer.slip)}</Link>?</p>}
      {kind === "none" && elsewhere && <p className="text-sm text-muted wrap-anywhere">Listed for {elsewhere.name}</p>}
    </li>
  );
}
