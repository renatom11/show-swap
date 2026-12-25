import Link from "@/components/Link";
import type { ReactNode } from "react";
import { cx } from "@/components/cx";
import { plural } from "@/components/format";
import { passportLine, SMALL_SHOW, type Passport as PassportData, type PassportPage } from "@/lib/data";
import { Visa } from "./Visa";

function dated(at: string, timezone: string): { day: string; year: string } {
  // A show's page can be a plain date, which is a day and not a moment.
  const timeZone = at.length > 10 && timezone ? timezone : "UTC";
  const d = new Date(at);
  const part = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-US", { ...o, timeZone }).format(d);
  return { day: part({ month: "short", day: "numeric" }), year: part({ year: "numeric" }) };
}

export interface PassportProps {
  passport: PassportData;
  /** How many of the latest pages stay open. The ones before are folded away. */
  recent?: number;
  /** Under the pages: what its owner can do. */
  children?: ReactNode;
  className?: string;
}
/** Where a card has been, as the travel document it is. Paper and cover are the same in both themes. */
export function Passport({ passport: p, recent = 9, children, className }: PassportProps) {
  const older = p.pages.length > recent + 1 ? p.pages.slice(0, -recent) : [];
  const line = passportLine(p);
  return (
    <section aria-labelledby={`passport-${p.card_id}`} className={cx("passport overflow-hidden rounded-xl", className)}>
      <header className="passport-cover flex items-center gap-4 px-4 py-3.5 md:px-5">
        <svg viewBox="-20 -20 40 40" aria-hidden="true" className="size-11 shrink-0" fill="none" stroke="currentColor" strokeWidth={1.3}>
          <circle r={18} /><circle r={14.5} strokeWidth={0.7} />
          <rect x={-5.5} y={-8} width={11} height={16} rx={1.4} />
          {[0, 60, 120].map((a) => <ellipse key={a} rx={18} ry={6.5} strokeWidth={0.6} transform={`rotate(${a})`} />)}
        </svg>
        <div className="min-w-0">
          <h2 id={`passport-${p.card_id}`} className="type-display text-xl leading-none tracking-[0.08em]! uppercase">Passport</h2>
          <p className="mt-1 truncate text-sm font-semibold opacity-90">{p.name}</p>
        </div>
      </header>
      <div className="passport-paper px-4 pt-4 pb-3 md:px-5">
        <p className="type-title text-lg text-balance">{line ?? "No stamps yet. The first one lands when it goes in a case at a show."}</p>
        {p.small > 0 && <p className="mt-1 text-sm">A small show is one where fewer than {SMALL_SHOW} vendors had a case on ShowSwap.</p>}
        {older.length > 0 && (
          <details className="mt-3">
            <summary className="min-h-11 cursor-pointer py-2.5 font-bold">{plural(older.length, "older page")}</summary>
            <Pages pages={older} />
          </details>
        )}
        {p.pages.length > 0 && <Pages pages={p.pages.slice(older.length)} />}
        {children}
        <p aria-hidden="true" className="mt-4 -mb-0.5 overflow-hidden border-t border-current/15 pt-2 font-mono text-[0.6875rem] tracking-[0.12em] whitespace-nowrap opacity-45">
          {`P<SHOWSWAP<<${p.name.toUpperCase().normalize("NFD").replace(/[^A-Z0-9]+/g, "<")}<<${String(p.card_id).padStart(7, "0")}`.padEnd(80, "<")}
        </p>
      </div>
    </section>
  );
}

function Pages({ pages }: { pages: readonly PassportPage[] }) {
  return (
    <ol className="mt-4 grid grid-cols-2 gap-x-4 gap-y-5 min-[30rem]:grid-cols-3">
      {pages.map((x, i) => {
        const { day, year } = dated(x.at, x.timezone);
        if (x.kind === "move") {
          return (
            <li key={i} className="col-span-full flex items-center gap-3 border-y border-dashed border-current/35 py-2 text-sm">
              <svg viewBox="0 0 24 24" aria-hidden="true" className="size-6 shrink-0" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d="M4 8h14l-4-4M20 16H6l4 4" /></svg>
              <p className="min-w-0 wrap-anywhere">
                <b>{x.disputed ? "Disputed" : "Changed hands"}</b> {x.show_name && `at ${x.show_name}, `}{day}, {year}
                <span className="block">From {x.from} to {x.to}{x.disputed && ". Whoever had it before says that this never happened."}</span>
              </p>
            </li>
          );
        }
        return (
          <li key={i} className="min-w-0 text-center text-sm leading-snug">
            <Visa show={x.show_name} day={day} year={year} booth={x.booth} className="mx-auto max-w-36" />
            <p className="mt-2 font-bold wrap-anywhere">
              {x.slug ? <Link href={`/shows/${x.slug}`} className="underline decoration-1 underline-offset-3">{x.show_name}</Link> : x.show_name}
            </p>
            <p className="wrap-anywhere"><span className="sr-only">{day}, {year}. </span>{x.booth && `Booth ${x.booth}, `}{x.vendor}</p>
            {x.small && <p>Small show</p>}
            {x.people !== null && <p className="font-semibold">{x.people.toLocaleString("en-US")} came to see it</p>}
          </li>
        );
      })}
    </ol>
  );
}
