// Where a box is worth digging through: under My sets, and where a search finds no card.
import Link from "@/components/Link";
import { BoothTag } from "@/components/BoothTag";
import { cx } from "@/components/cx";
import { plural } from "@/components/format";
import type { DigFor, DigHere } from "@/lib/data";
import { NOT_KNOWN, missWords, saysWords, sortWords, type DigBox } from "@/lib/dig/boxes";

const LINK = "inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4";
const FIRST = 3;

function Row({ href, booth, vendor, children }: { href: string; booth: string; vendor: string; children: React.ReactNode }) {
  return (
    <li className="px-4 py-3" data-dig>
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1"><BoothTag booth={booth} /><Link href={href} className={cx(LINK, "min-w-0 wrap-anywhere")}>{vendor}</Link></p>
      <div className="leading-snug wrap-anywhere">{children}</div>
    </li>
  );
}

/** "Dig here", for the sets somebody is building. */
export function DigHereList({ digs, base, named = true, className }: { digs: readonly DigFor[]; base: string; named?: boolean; className?: string }) {
  if (!digs.length) return null;
  const rows = digs.map(({ table, boxes }) => (
    <Row key={table.show_vendor_id} href={`${base}/dig/${table.show_vendor_id}`} booth={table.booth} vendor={table.vendor}>
      {boxes.map(({ box, sets }) => {
        const sure = sets.filter((s) => s.sure), of = sure.length ? sure : sets;
        return (
          <p key={box.key}>
            A {box.kind} with {saysWords(sure.length ? of.map((s) => s.set.name) : box.says)}, {sortWords(box)}.{" "}
            {!sure.length ? "Worth asking for your numbers." : named || of.length > 1 ? missWords(of.map((s) => ({ name: s.set.name, missing: s.set.missing.length }))) : ""}
          </p>
        );
      })}
    </Row>
  ));
  return (
    <section aria-labelledby="dig" className={className}>
      <h2 id="dig" className="type-title text-xl md:text-2xl">Dig here</h2>
      <p className="mt-1 mb-3 text-muted">Boxes with your sets on the divider. {NOT_KNOWN.replace("it", "them").replace("you may find all of them or none", "you may find a lot or nothing")}</p>
      <ul className="divide-y divide-line rounded-xl border border-line bg-surface">{rows.slice(0, FIRST)}</ul>
      {rows.length > FIRST && (
        <details className="mt-1">
          <summary className={cx(LINK, "w-fit")}>{plural(rows.length - FIRST, "more table")}</summary>
          <ul className="divide-y divide-line rounded-xl border border-line bg-surface">{rows.slice(FIRST)}</ul>
        </details>
      )}
    </section>
  );
}

/** For a search. `none`: what was looked for, when no card was found and this is the best answer there is. */
export function DigFound({ found, base, none, live, className }: { found: readonly { table: DigHere; box: DigBox; says: string[] }[]; base: string; none?: string; live: boolean; className?: string }) {
  if (!found.length) return null;
  const tables = new Map<number, (typeof found)[number][]>();
  for (const f of found) tables.set(f.table.show_vendor_id, [...(tables.get(f.table.show_vendor_id) ?? []), f]);
  const n = tables.size, say = found[0].says[0] ?? "", all = [...tables];
  const row = ([id, fs]: (typeof all)[number]) => (
    <Row key={id} href={`${base}/dig/${id}${say && `?set=${encodeURIComponent(fs[0].says[0])}`}`} booth={fs[0].table.booth} vendor={fs[0].table.vendor}>
      {fs.map((f) => <p key={f.box.key}>{f.box.name ? `“${f.box.name}”, ` : `A ${f.box.kind}, `}{!say && `with ${saysWords(f.box.says)}, `}{sortWords(f.box)}.</p>)}
    </Row>
  );
  const title = `${n === 1 ? "one table has" : `${n} tables have`} ${say ? `a box with ${say}` : "boxes to dig through"}`;
  return (
    <section aria-label="Boxes to dig through" className={cx("rounded-xl border-2 border-line-strong bg-surface", className)} data-dig-found>
      <div className="px-4 pt-3">
        <p className={none ? "type-title text-xl wrap-anywhere" : "font-bold wrap-anywhere"}>{none && say ? `No table has listed “${none}”, but ${title}` : `${title[0].toUpperCase()}${title.slice(1)}`}</p>
        <p className="mt-1 text-sm text-muted">{!say && "What the cards in them cost, you ask at the table. "}{live ? "Its cards are not listed one by one, so nobody can say if yours is in there. Go and dig." : "Its cards are not listed one by one, so nobody can say if yours is in there."}</p>
      </div>
      <ul className="divide-y divide-line">{all.slice(0, FIRST).map(row)}</ul>
      {n > FIRST && <details className="px-4 pb-1"><summary className={cx(LINK, "w-fit")}>{plural(n - FIRST, "more table")}</summary><ul className="-mx-4 divide-y divide-line">{all.slice(FIRST).map(row)}</ul></details>}
    </section>
  );
}
