"use client";
// The scene at the top of the home page. The server sends it with a card already found, and every button is a link to the same page
// with another card, so it is whole before the script arrives. After that, looking a card up happens on the phone.
import Link from "@/components/Link";
import { useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { CardFace } from "@/components/CardFace";
import { cx } from "@/components/cx";
import { cardGradeLine, cardSetLine } from "@/components/format";
import { SearchIcon } from "@/components/icons";
import { buttonClass } from "@/components/ui/Button";
import { ask, find, type Asked, type Hit, type Scene } from "@/lib/home/scene";
import { Instead } from "@/components/search/Instead";
import { useWords } from "@/components/search/useWords";
import { Flag, Floor, HallFrame, Lit, Way } from "./Hall";
import { lookedFor } from "./looked";

const MIN_LETTERS = 2;
/** Somebody has stopped typing: that is a card they looked for. */
const SETTLED_MS = 900;
const TABS = 4;
/** A tap with a modifier opens a tab, as links do. */
const plainClick = (e: MouseEvent) => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;

interface Props {
  scene: Scene;
  /** From the address, for a visitor without script. "" shows the first pick. */
  q: string;
  /** The server's answer to that. It knows every name from the start, and the phone does not. */
  first?: Asked;
  booth: string;
  /** A show is on or to come. */
  coming: boolean;
  children: ReactNode;
}

export function AskTheHall({ scene, q: asked, first, booth, coming, children }: Props) {
  const [q, setQ] = useState(asked || scene.picks[0]);
  const [open, setOpen] = useState(booth);
  const box = useRef<HTMLInputElement>(null);
  const [literal, setLiteral] = useState("");
  const [nothing, setNothing] = useState(false);
  const words = useWords(q, nothing);
  // `words` changes when more names have arrived on the phone.
  const { hits, meant } = useMemo(
    () => (q === literal ? { hits: find(scene, q), meant: "" } : first && q === asked && !words ? first : ask(scene, q)),
    [scene, q, words, first, asked, literal],
  );
  const missed = !hits.length || meant !== "";
  if (missed !== nothing) setNothing(missed);
  const hit = hits.find((h) => scene.tables[h.at].label === open) ?? hits[0];
  const table = hit && scene.tables[hit.at];

  const look = (text: string) => { setQ(text); setOpen(""); };
  // Typed before the script was there.
  useEffect(() => {
    const typed = box.current?.value.trim() ?? "";
    if (typed.length >= MIN_LETTERS && typed !== asked) setQ(typed);
  }, [asked]);

  const typed = !scene.picks.includes(q);
  const found = hits[0]?.card.name;
  useEffect(() => {
    if (!typed || !found) return;
    const timer = setTimeout(() => lookedFor(found), SETTLED_MS);
    return () => clearTimeout(timer);
  }, [typed, found]);

  const link = (query: string, label?: string) => `/?${new URLSearchParams({ q: query, ...(label ? { at: label } : {}) })}#hall`;
  const search = scene.show ? `/shows/${scene.show.slug}` : "/search";

  return (
    <div id="hall" className="grid scroll-mt-20 gap-x-10 gap-y-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] lg:grid-cols-[minmax(0,25rem)_minmax(0,1fr)] md:grid-rows-[auto_auto_1fr] lg:gap-x-14">
      <div className="md:col-start-1">{children}</div>

      <figure className="min-w-0 self-center md:col-start-2 md:row-span-3 md:row-start-1">
        <HallFrame hall={scene}>
          <Floor hall={scene} />
          {hits.map((h) => <Lit key={h.at} {...scene.tables[h.at]} />)}
          {table && (
            <g key={`${q}-${table.label}`}>
              <Way path={table.path} booth={table} />
              <Flag hall={scene} at={table} text={table.label} from={table.path[table.path.length - 1]} />
            </g>
          )}
          {/* For a finger or a mouse. By keyboard the same tables are buttons under the hall. */}
          {hits.length > 1 && hits.map((h) => {
            const t = scene.tables[h.at];
            return <rect key={h.at} x={(t.x - 0.75) * 20} y={(t.y - 0.75) * 20} width={50} height={50} fill="transparent" className="cursor-pointer" onClick={() => setOpen(t.label)} />;
          })}
        </HallFrame>
        <figcaption className="mt-1.5 flex flex-wrap items-center justify-between gap-x-4 text-xs sm:text-sm text-on-felt-muted">
          <span>{scene.show ? <><b className="text-on-felt">{scene.show.name}</b> from above</> : <><b className="text-on-felt">An example hall</b> from above</>}</span>
          <span className="flex items-center gap-1.5">
            <svg viewBox="0 0 20 20" className="size-3.5" aria-hidden="true"><rect width="20" height="20" fill="#2f8a68" /><path d="M4 6h3.2v8H4zM8.4 6h3.2v8H8.4zM12.8 6H16v8h-3.2z" fill="#d9efe4" /></svg>
            On ShowSwap
          </span>
        </figcaption>
      </figure>

      <div className="min-w-0 md:col-start-1">
        <form action={search} role="search" className="flex flex-wrap gap-2">
          <label htmlFor="home-card" className="sr-only">Which card are you looking for?</label>
          <div className="relative min-w-0 grow-999 basis-36">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-[min(0.875rem,3.6vw)] size-[min(1.25rem,5.2vw)] -translate-y-1/2 text-muted" />
            <input
              ref={box} id="home-card" type="search" name="q" defaultValue={asked} placeholder="Type a card or a player" enterKeyHint="search" autoComplete="off" autoCorrect="off" spellCheck={false}
              onInput={(e) => { const v = e.currentTarget.value.trim(); look(v.length < MIN_LETTERS ? scene.picks[0] : v); }}
              className="on-surface h-13 w-full rounded-lg border-2 border-line-strong bg-surface pr-3 pl-[min(2.75rem,11.5vw)] text-base placeholder:text-muted hover:border-ink"
            />
          </div>
          <button type="submit" className={cx(buttonClass(), "grow px-4!")}>Search</button>
        </form>
        <ul aria-label="Or try one of these" className="-mx-4 mt-2.5 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0">
          {scene.picks.map((name) => (
            <li key={name} className="shrink-0">
              <a
                href={link(name)} aria-current={q === name ? "true" : undefined}
                onClick={(e) => {
                  if (!plainClick(e)) return;
                  e.preventDefault();
                  if (box.current) box.current.value = "";
                  look(name);
                  lookedFor(name);
                }}
                className={cx("flex min-h-11 items-center rounded-full border-2 px-3.5 text-sm font-bold", q === name ? "border-[#ffe23d] bg-[#ffe23d] text-[#171500]" : "border-white/35 hover:border-white")}
              >
                {name}
              </a>
            </li>
          ))}
        </ul>
      </div>

      <div className="min-w-0 md:col-start-1" aria-live="polite">
        {meant && <Instead q={q} meant={meant} back={() => setLiteral(q)} className="mb-1 text-sm" />}
        {hit && table ? (
          <Found key={`${q}-${table.label}`} hit={hit} scene={scene}>
            {hits.length > 1 ? (
              <ul aria-label="Tables that have it" className="flex flex-wrap gap-1.5">
                {hits.slice(0, TABS).map((h) => {
                  const { label } = scene.tables[h.at];
                  return (
                    <li key={label}>
                      <a
                        href={link(q, label)} aria-current={label === table.label ? "true" : undefined}
                        onClick={(e) => { if (plainClick(e)) { e.preventDefault(); setOpen(label); } }}
                        className={cx("type-number flex min-h-11 min-w-12 items-center justify-center rounded-md px-2 text-lg", label === table.label ? "bg-ink text-bg" : "border-2 border-line-strong hover:border-ink")}
                      >
                        <span className="sr-only">Table </span>{label}
                      </a>
                    </li>
                  );
                })}
                {hits.length > TABS && <li className="self-center text-sm text-muted">+{hits.length - TABS}</li>}
              </ul>
            ) : <p className="flex min-h-11 items-center text-sm text-muted">The only table that lists it.</p>}
          </Found>
        ) : (
          <div className="on-surface flex h-[11.5rem] flex-col justify-center gap-2 rounded-xl bg-surface p-4">
            <p className="type-title text-lg wrap-anywhere line-clamp-2">{scene.complete && scene.show ? `Nobody has put “${q}” up at this show yet.` : `“${q}” is not in this picture.`}</p>
            <p className="text-sm text-muted">
              {scene.show ? "Press Search to look through every case, and to hear about it if one turns up." : coming ? "This is an example. Press Search to look at the shows that are coming." : "This is an example hall. No show is coming up on ShowSwap right now."}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

/** What is waiting at the table: the card comes up from behind the case it was in. Always the same height, so nothing below it moves. */
function Found({ hit, scene, children }: { hit: Hit; scene: Scene; children: ReactNode }) {
  const { card, more } = hit;
  const table = scene.tables[hit.at];
  const name = scene.show && card.id ? <Link href={`/shows/${scene.show.slug}/cards/${card.id}`} prefetch={false} className="underline decoration-line-strong decoration-2 underline-offset-4 hover:decoration-ink">{card.name}</Link> : card.name;
  return (
    <div className="on-surface flex min-h-[11.5rem] overflow-hidden rounded-xl bg-surface">
      <div className="relative w-[min(7.25rem,33vw)] shrink-0 overflow-hidden bg-sunken" aria-hidden="true">
        <div className={cx("absolute inset-x-3 top-2.5", card.hidden ? "card-up" : "card-lit")}>
          <CardFace card={{ ...card, image_url: "" }} />
        </div>
        <div className="felt absolute inset-x-0 bottom-0 flex h-12 items-center justify-center border-t-4 border-[#0b3728]">
          <span className="type-number text-2xl">{table.label}</span>
        </div>
      </div>
      <div className="flex min-w-0 flex-1 flex-col p-3 pl-3.5">
        <p className="type-title truncate text-lg">{name}</p>
        <p className="truncate text-sm text-muted">{[cardGradeLine({ ...card, condition: "" }), cardSetLine(card)].filter(Boolean).join(" · ")}</p>
        <p className="mt-1.5 text-sm leading-snug font-bold">
          <span className="block">{card.hidden ? "Behind the case, out of sight." : "In the case, on the table."}</span>
          <span className="block">{card.pc ? "Not for sale, but ask to see it." : "Go over and ask about it."}</span>
        </p>
        <p className="mt-1 truncate text-sm text-muted">{table.vendor}{more > 0 && `, with ${more} more like it`}</p>
        <div className="mt-auto">{children}</div>
      </div>
    </div>
  );
}
