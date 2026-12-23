import { CrowdShape } from "@/components/floormap/CrowdShape";
import { HallShape, UNIT } from "@/components/floormap/shapes";
import { Panel } from "@/components/ui";
import { rowOf } from "@/lib/floormap";
import { MIN_ROUTES, type CrowdReport } from "@/lib/data";

/** "Where the crowd goes": which rows routes pass by and which aisles jam, for the next layout. Rows, never vendors. */
export function CrowdGoes({ report }: { report: CrowdReport }) {
  const { routes, enough, over, quiet, jams, thin, idea } = report;
  if (!enough) {
    return (
      <Panel title="Where the crowd goes" className="mt-6">
        <p className="text-muted">
          {over
            ? `Fewer than ${MIN_ROUTES} people walked a route here, too few to say anything about the hall.`
            : `Once ${MIN_ROUTES} people are walking a route, this says which rows they pass by and which aisles jam.`}
        </p>
      </Panel>
    );
  }
  return (
    <Panel title="Where the crowd goes" className="mt-6">
      <div className="grid gap-5 md:grid-cols-2 md:items-start">
        <div className="min-w-0 space-y-3">
          {!quiet.length && !jams.length && <p>Nothing stands out: routes reach every row they can, and no aisle {over ? "was" : "is"} much fuller than the rest.</p>}
          {quiet.map((l) => <p key={l} className="font-bold">{l}</p>)}
          {jams.map((l) => <p key={l} className="font-bold">{l}</p>)}
          {idea && <p>{idea}</p>}
          {thin && <p className="text-muted">{thin}</p>}
        </div>
        <Picture report={report} />
      </div>
      <p className="mt-4 text-sm text-muted">
        From {routes.toLocaleString("en-US")} people who walked their list with ShowSwap, not from everybody in the hall. {over ? "" : "The hour that is running is not in it yet. "}It counts rows and aisles, never vendors, and vendors do not see it.
      </p>
    </Panel>
  );
}

function Picture({ report }: { report: CrowdReport }) {
  const { map, jamCells, jams } = report;
  const quiet = new Set(report.quietBooths);
  const thin = new Set(report.thinBooths);
  return (
    <figure className="min-w-0">
      <svg viewBox={`0 0 ${map.cols * UNIT} ${map.rows * UNIT}`} className="block h-auto w-full" role="img" aria-label="The hall, with the rows and aisles named here marked">
        <HallShape map={map} big />
        {jamCells.length > 0 && <CrowdShape areas={[{ level: 3, cells: jamCells }]} cols={map.cols} words={false} />}
        {map.booths.map((b) => (
          <rect
            key={b.label} x={b.x * UNIT + 2} y={b.y * UNIT + 2} width={UNIT - 4} height={UNIT - 4} rx={2}
            className={quiet.has(b.label) ? "fill-surface stroke-ink" : thin.has(b.label) ? "fill-none stroke-line-strong" : "fill-line-strong"}
            strokeWidth={quiet.has(b.label) ? 2.5 : 1} strokeDasharray={quiet.has(b.label) ? "5 3" : undefined}
          />
        ))}
        <RowLetters report={report} />
      </svg>
      <figcaption>
        <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {quiet.size > 0 && <li className="flex items-center gap-1.5"><span aria-hidden="true" className="size-4 rounded-sm border-2 border-dashed border-ink bg-surface" />Hardly any route</li>}
          {jams.length > 0 && (
            <li className="flex items-center gap-1.5">
              <svg aria-hidden="true" viewBox={`0 0 ${UNIT} ${UNIT}`} className="size-4 rounded-sm"><CrowdShape areas={[{ level: 3, cells: [[0, 0]] }]} cols={1} words={false} /></svg>Jams
            </li>
          )}
          {thin.size > 0 && <li className="flex items-center gap-1.5"><span aria-hidden="true" className="size-4 rounded-sm border border-line-strong" />Too few cases to say</li>}
        </ul>
      </figcaption>
    </figure>
  );
}

/** Each row's letter at its first booth, over the squares, so the picture and the sentences can be matched. */
function RowLetters({ report: { map } }: { report: CrowdReport }) {
  const first = new Map<string, { x: number; y: number }>();
  for (const b of map.booths) {
    const row = rowOf(b.label);
    const have = first.get(row);
    if (row && (!have || b.x + b.y < have.x + have.y)) first.set(row, b);
  }
  return [...first].map(([row, b]) => (
    <g key={row} transform={`translate(${b.x * UNIT} ${b.y * UNIT})`}>
      <rect width={UNIT} height={UNIT} rx={3} className="fill-ink" />
      <text x={UNIT / 2} y={UNIT * 0.78} textAnchor="middle" fontSize={row.length > 1 ? 12 : 16} className="type-number fill-surface">{row}</text>
    </g>
  ));
}
