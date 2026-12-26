import { Fragment } from "react";
import { ChipRow } from "@/app/shows/_components/Chips";
import { plural } from "@/components/format";
import Link from "@/components/Link";
import { PAPERS, sheetCss, signOptions, type Paper as PaperSize } from "@/components/signs/Sign";
import { PrintButton } from "@/components/signs/PrintButton";
import { Button, EmptyState, Notice, PageHeader } from "@/components/ui";
import { getShowMap, listVendors, type Paper } from "@/lib/data";
import { LANDMARK_LABEL, type FloorMap } from "@/lib/floormap";
import { formatDateRange } from "@/lib/format";
import { NUMBER_PART, byName, doubleWords, doubles, hallRows, planSheets, type HallRow, type PlanSheet } from "@/lib/paper-list/print";
import type { Show } from "@/lib/types";

const WHAT = { plan: "The plan", booth: "By booth", name: "By name" } as const;
type What = keyof typeof WHAT;
const LINK = "inline-flex min-h-11 items-center font-bold underline underline-offset-4";

/** In points: 0.4 inches around, and a line at the top that says what this is. */
const EDGE = 29, HEAD = 30;

/** Whether the address asks for this and not for the slips. */
export const hallPaper = (what: string): boolean => what === "hall" || Object.hasOwn(WHAT, what);

/** The plan and the tables on paper. Only the organizer gets here: the page has asked who runs the show, and reads their own list. */
export function HallPaper({ show, p, what: asked, paper, notes }: { show: Show; p: Paper; what: string; paper: string; /** They ticked their own notes. */ notes: boolean }) {
  const base = `/shows/${show.slug}`, here = `${base}/slips`;
  const { paper: of } = signOptions(paper, ""), map = getShowMap(show.id), drawn = map?.booths.length ? map : null;
  const what: What = Object.hasOwn(WHAT, asked) ? (asked as What) : drawn ? "plan" : "booth";
  const href = (o: { what?: What; paper?: PaperSize; notes?: boolean }) => `${here}?${new URLSearchParams({ what: o.what ?? what, ...((o.paper ?? of) !== "letter" && { paper: o.paper ?? of }), ...((o.notes ?? notes) && { notes: "1" }) })}`;
  // Tables that were taken off the show are on no paper either.
  const lines = [...p.missing, ...p.nameless.map((booth) => ({ booth, name: "" })), ...p.bare, ...p.ready], on = new Set([...p.bare, ...p.ready].map((l) => l.on!.id));
  const vendors = listVendors(show.id), rows = hallRows(lines, vendors.filter((v) => !on.has(v.id)), vendors.find((v) => v.user_id === show.organizer_id)?.id);
  const noted = rows.some((r) => r.note || r.extra), twice = what === "plan" ? [] : doubles(rows);
  const title = `${show.name}, ${formatDateRange(show.starts_on, show.ends_on)}`;
  const { width, height, unit } = PAPERS[of], pt = unit === "in" ? 72 : 72 / 25.4;
  const plan = what === "plan" && drawn ? planSheets(drawn, width * pt - EDGE * 2, height * pt - EDGE * 2 - HEAD) : null;
  const empty = what === "plan" ? !drawn : !rows.length;
  return (
    <div className="page">
      <style>{plan ? planCss(of, plan.landscape) : listCss(of)}</style>
      <div className="no-print">
        <p className="mb-3 text-sm"><Link href={`${base}/edit/tables`} className={LINK}>Your tables</Link></p>
        <PageHeader title="The hall on paper" subtitle="The plan with its booth numbers, and who is at which booth." />
        <div className="mb-6 space-y-4">
          <ChipRow label="Print" current={what} chips={(Object.keys(WHAT) as What[]).map((k) => ({ key: k, label: WHAT[k], href: href({ what: k }) }))} />
          <ChipRow label="Paper" current={of} chips={(Object.keys(PAPERS) as PaperSize[]).map((k) => ({ key: k, label: PAPERS[k].label, href: href({ paper: k }) }))} />
          {what !== "plan" && noted && <ChipRow label="On it" current={notes ? "all" : "names"} chips={[{ key: "names", label: "Booth and name only", href: href({ notes: false }) }, { key: "all", label: "My own notes too, like “Paid”", href: href({ notes: true }) }]} />}
          {twice.length > 0 && (
            <Notice>
              <p className="font-bold">{twice.length > 1 ? `${twice.length} booths have` : "One booth has"} more than one name. Put that right before you print.</p>
              <ul className="mt-1 list-disc pl-5">{twice.map((g, i) => <li key={i} className="wrap-anywhere">{doubleWords(g)}</li>)}</ul>
              <Link href={`${base}/edit/tables`} className={LINK}>Go to your tables</Link>
              <p>On the paper they say “more than one name”.{!notes && rows.some((r) => r.extra) && " Who is not on your list stands there only with your own notes, so that a list for the wall does not say it."}</p>
            </Notice>
          )}
          {!empty && <PrintButton>{plan ? `Print the plan${plan.sheets.length > 1 ? `, ${plan.sheets.length} sheets` : ""}` : "Print the list"}</PrintButton>}
          <p className="text-sm text-muted">
            {what === "plan" ? "Keep the scale at 100%." : p.total ? `Your own list and everybody on ShowSwap: ${plural(rows.length, "table")}.${notes ? " Your notes are on it, so keep it to yourself." : ""}` : <>Everybody on ShowSwap: {plural(rows.length, "table")}. For the others, <Link href={`${base}/edit/tables`} className="font-bold underline underline-offset-4">bring your own list</Link>.</>}
          </p>
          <p><Link href={`${base}/slips${p.missing.length ? "?for=list" : ""}`} className={LINK}>Slips for tables{p.missing.length > 0 && ", with booth and name"}</Link></p>
        </div>
      </div>
      {empty ? (
        <EmptyState className="no-print" title={what === "plan" ? "There is no plan yet" : "There is no table yet"} action={<Button href={what === "plan" ? `${base}/edit/map` : `${base}/edit/tables`}>{what === "plan" ? "Lay out the floor map" : "Go to your tables"}</Button>}>{what === "plan" ? "Draw the hall first. The booth numbers come from there." : "Bring your own list, or invite vendors."}</EmptyState>
      ) : plan ? plan.sheets.map((s, i) => (
        <section key={i} className="sheet mx-auto mb-6 flex w-full max-w-3xl flex-col border border-line-strong bg-white p-3 text-black" aria-label={`Sheet ${i + 1}`} style={{ aspectRatio: plan.landscape ? `${height} / ${width}` : `${width} / ${height}` }}>
          <p className="shrink-0 truncate text-sm font-bold" style={{ height: `${HEAD}pt` }}>{title}{plan.sheets.length > 1 && `. Sheet ${i + 1} of ${plan.sheets.length}`}</p>
          <PlanPart map={drawn!} part={s} full={plan.sheets[0]} />
        </section>
      )) : (
        <section className="rounded-xl border border-line-strong bg-white p-4 text-black" data-hall-list>
          <h2 className="mb-3 text-lg font-bold">{title}: {what === "name" ? "tables by name" : "tables by booth"}</h2>
          <ul className="hall-list text-sm">{(what === "name" ? byName(rows) : rows).map((r, i) => <Row key={i} r={r} name={what === "name"} notes={notes} />)}</ul>
        </section>
      )}
    </div>
  );
}

function Row({ r, name, notes }: { r: HallRow; name: boolean; notes: boolean }) {
  const booth = <b className="type-number">{r.booth || "No booth"}</b>, who = r.name || <span role="img" aria-label="No name yet" className="inline-block w-[9em] max-w-full border-b border-black" data-no-name />;
  return (
    <li className="break-inside-avoid border-b border-[#bbb] py-[0.2em] leading-snug wrap-anywhere">
      {name ? <><span className="font-semibold">{who}</span>, {booth}</> : <>{booth} {who}</>}
      {r.twice && <>{" "}<b className="border border-black px-1 text-[0.85em]">more than one name</b></>}
      {notes && r.extra && <span className="block text-[0.85em] font-bold">Not on your list</span>}
      {notes && r.note && <span className="block text-[0.85em]">{r.note}</span>}
    </li>
  );
}

/** One sheet of it, black on white. Every sheet has the scale of the first, so they can be taped together. */
function PlanPart({ map, part: s, full }: { map: FloorMap; part: PlanSheet; full: PlanSheet }) {
  const inside = (o: { x: number; y: number; w?: number; h?: number }) => o.x < s.x + s.cols && o.y < s.y + s.rows && o.x + (o.w ?? 1) > s.x && o.y + (o.h ?? 1) > s.y;
  return (
    <svg viewBox={`${s.x} ${s.y} ${full.cols} ${full.rows}`} preserveAspectRatio="xMidYMin meet" className="min-h-0 w-full flex-1" role="img" aria-label="Plan of the hall with the booth numbers" data-plan>
      <rect x={s.x} y={s.y} width={s.cols} height={s.rows} fill="#fff" stroke="#000" strokeWidth={0.06} />
      {map.landmarks.filter(inside).map((m, i) => {
        const word = LANDMARK_LABEL[m.kind], size = Math.min(0.8, Math.min(m.w, m.h) * 0.6, Math.max(m.w, m.h) / (word.length * 0.6)), x = m.x + m.w / 2, y = m.y + m.h / 2;
        return (
          <Fragment key={i}>
            <rect x={m.x + 0.05} y={m.y + 0.05} width={m.w - 0.1} height={m.h - 0.1} fill="#e4e4e4" stroke="#777" strokeWidth={0.04} />
            <text x={x} y={y} dy={size * 0.35} textAnchor="middle" fontSize={size} fontWeight={700} transform={m.h > m.w ? `rotate(-90 ${x} ${y})` : undefined}>{word}</text>
          </Fragment>
        );
      })}
      {map.booths.filter(inside).map((b) => {
        const size = Math.min(NUMBER_PART, 0.9 / (0.6 * b.label.length));
        return (
          <g key={b.label}>
            <rect x={b.x + 0.03} y={b.y + 0.03} width={0.94} height={0.94} fill="#fff" stroke="#000" strokeWidth={0.04} />
            <text x={b.x + 0.5} y={b.y + 0.5} dy={size * 0.36} textAnchor="middle" fontSize={size} className="type-number">{b.label}</text>
          </g>
        );
      })}
    </svg>
  );
}

const planCss = (of: PaperSize, landscape: boolean): string => {
  const { width, height, unit } = PAPERS[of], [w, h] = landscape ? [height, width] : [width, height];
  return `${sheetCss(of)}
    @page { size: ${w}${unit} ${h}${unit}; margin: 0; }
    @media print {
      main .sheet { width: ${w}${unit} !important; height: calc(${h}${unit} - 1px) !important; padding: ${EDGE}pt !important; }
      main .sheet + .sheet { break-before: page; }
    }`;
};
/** As many sheets as it takes, ten points, in three columns. */
const listCss = (of: PaperSize): string => `
  @media screen and (min-width: 48rem) { .hall-list { columns: 3; column-gap: 1.5rem; } }
  @page { size: ${of === "a4" ? "A4" : "letter"}; margin: 0.5in; }
  @media print {
    :root { color-scheme: light; }
    body { display: block !important; min-height: 0 !important; padding: 0 !important; background: #fff !important; }
    body > :not(main), main .no-print { display: none !important; }
    main .page { padding: 0 !important; max-width: none !important; }
    main [data-hall-list] { border: 0 !important; padding: 0 !important; }
    main .hall-list { columns: 3; column-gap: 0.25in; font-size: 10pt !important; }
  }`;
