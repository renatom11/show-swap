"use client";
// A pasted list of their own, before it is saved: what a line can mean twice, and every line where a wrong one is put right. One finger, large text.
import { useState, type ReactNode } from "react";
import { cx } from "@/components/cx";
import { cardGradeLine, cardSetLine, plural } from "@/components/format";
import { Badge, Button, Checkbox, Input, Select } from "@/components/ui";
import type { FixedLine, Fixes, LineEdit, OwnLine, SaidBox } from "@/lib/importers/own-list";
import type { PreviewRow } from "./types";

type Fix = (next: Partial<Fixes>) => void;
const Ask = ({ title, children, busy }: { title: string; children: ReactNode; busy: boolean }) => (
  <fieldset className="rounded-xl border-2 border-ink bg-surface p-4" aria-busy={busy}>
    <legend className="type-title float-left mb-1 w-full text-lg wrap-break-word">{title}</legend>
    <div className="clear-both">{children}</div>
  </fieldset>
);
const Tap = ({ on, busy, onTap, children }: { on?: boolean; busy: boolean; onTap: () => void; children: ReactNode }) => (
  <button type="button" aria-pressed={on} onClick={() => { if (!busy && !on) onTap(); }} className={cx("min-h-12 max-w-full rounded-lg border-2 px-4 py-2 text-left font-bold wrap-anywhere", busy && "opacity-60", on ? "border-primary ring-2 ring-primary" : "border-line-strong hover:border-ink")}>{children}</button>
);

export function ListAsks({ lines, fixes, boxes, bare, maker, busy, onFix, onSays }: {
  lines: readonly OwnLine[]; fixes: Fixes; boxes: readonly SaidBox[]; /** A year, and nobody who made it. */ bare: readonly FixedLine[]; maker: string; busy: boolean; onFix: Fix; onSays: (said: string, says: string) => void;
}) {
  const [picks, setPicks] = useState<ReadonlySet<string> | null>(null);
  const numbers = lines.filter((l) => l.ask), years = (yes: boolean, of: readonly OwnLine[]) => onFix({ years: { ...fixes.years, ...Object.fromEntries(of.map((l) => [l.said, yes])) } });
  const brand = fixes.brand, called = (l: FixedLine) => `${l.name}${l.year && ` ${l.year}`}`, one = bare.length === 1;
  const choose = (of: Iterable<string>) => { setPicks(null); onFix({ brand: { name: maker, lines: [...of] } }); };
  return (
    <>
      {lines.filter((l) => l.kind === "box").map((l) => {
        const box = boxes.find((b) => b.said === l.said);
        return (
          <Ask key={l.at} title="Is this a box people dig through?" busy={busy}>
            <p className="wrap-anywhere">You wrote: <b>{l.said}</b></p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Tap on={Boolean(box)} busy={busy} onTap={() => onFix({ boxes: { ...fixes.boxes, [l.said]: true } })}>Yes, a box</Tap>
              <Tap on={!box} busy={busy} onTap={() => onFix({ boxes: { ...fixes.boxes, [l.said]: false } })}>No, a card</Tap>
            </div>
            {box && (
              <div className="mt-3 space-y-2">
                <Input label="What is in it?" value={fixes.says[l.said] ?? box.says} onChange={(e) => onSays(l.said, e.target.value)} maxLength={300} autoComplete="off" placeholder="1970s baseball, Tigers, commons" hint="People search for this. Empty means “Mixed cards”." />
                <p className="text-sm text-muted wrap-anywhere">It goes with the boxes on your table{box.name && <> as <b>{box.name}</b></>}, not with your cards.{l.priced || box.name !== l.bare ? " A price is left out." : ""}</p>
              </div>
            )}
          </Ask>
        );
      })}
      {numbers.length > 0 && (
        <Ask title={numbers.length === 1 ? "Is this number the year?" : "Are these numbers the year?"} busy={busy}>
          {numbers.length > 1 && <Tap busy={busy} on={numbers.every((l) => fixes.years[l.said])} onTap={() => years(true, numbers)}>Yes, all {numbers.length}</Tap>}
          <ul className="mt-2 max-h-[28rem] divide-y divide-line overflow-y-auto">
            {numbers.map((l) => (
              <li key={l.at} className="flex flex-wrap items-center gap-2 py-2">
                <b className="min-w-[min(9rem,100%)] flex-1 wrap-anywhere">{l.said}</b>
                <Tap on={fixes.years[l.said] === true} busy={busy} onTap={() => years(true, [l])}>Yes, {l.ask!.year}</Tap>
                <Tap on={fixes.years[l.said] === false} busy={busy} onTap={() => years(false, [l])}>No</Tap>
              </li>
            ))}
          </ul>
        </Ask>
      )}
      {brand ? (
        <p className="flex flex-wrap items-center gap-x-3 rounded-xl border border-line-strong bg-surface px-4 py-2" role="status">
          <b>{brand.lines.length ? `${plural(brand.lines.length, "card")} ${brand.lines.length === 1 ? "is" : "are"} ${brand.name} now.` : "No brand is added."}</b>
          <button type="button" disabled={busy} onClick={() => onFix({ brand: null })} className="min-h-11 font-bold underline underline-offset-4">Undo</button>
        </p>
      ) : bare.length > 0 && (
        <Ask title={`No brand given on ${plural(bare.length, "line")}. ${one ? "Is this" : "Are these"} ${maker}?`} busy={busy}>
          {picks ? (
            <>
              <p className="text-sm text-muted">Take the tick off where it is not {maker}.</p>
              <ul className="mt-1 divide-y divide-line">
                {bare.map((l) => <li key={l.at} className="wrap-anywhere"><Checkbox label={called(l)} checked={picks.has(l.said)} onChange={(e) => { const next = new Set(picks); if (e.target.checked) next.add(l.said); else next.delete(l.said); setPicks(next); }} /></li>)}
              </ul>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button size="lg" disabled={busy} className="h-auto! min-h-12 py-2 whitespace-normal" onClick={() => choose(picks)}>{picks.size ? `${picks.size === 1 ? "1 is" : `${picks.size} are`} ${maker}` : "None of them"}</Button>
              </div>
            </>
          ) : (
            <>
              <p className="text-sm text-muted wrap-anywhere">{bare.slice(0, 6).map(called).join(", ")}{bare.length > 6 && ` and ${bare.length - 6} more`}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Tap busy={busy} onTap={() => choose(bare.map((l) => l.said))}>{one ? "Yes" : "Yes, all"}</Tap>
                {!one && <Tap busy={busy} onTap={() => setPicks(new Set(bare.map((l) => l.said)))}>Choose</Tap>}
                <Tap busy={busy} onTap={() => choose([])}>Leave it</Tap>
              </div>
            </>
          )}
        </Ask>
      )}
    </>
  );
}

const OLD = [["NM", "near mint"], ["EX-MT", ""], ["EX", "excellent"], ["VG-EX", ""], ["VG", "very good"], ["GD", "good"], ["FR", "fair"], ["PR", "poor"]], GAME = [["NM", "near mint"], ["LP", "light wear"], ["MP", "some wear"], ["HP", "heavy wear"], ["DMG", "damaged"]];
function Edit({ row, busy, onDone, onCancel }: { row: PreviewRow; busy: boolean; onDone: (e: LineEdit) => void; onCancel: () => void }) {
  const [e, setE] = useState({ name: row.name, year: String(row.year ?? ""), set: row.set_name, condition: row.condition }), [wrong, setWrong] = useState("");
  const words = (row.year ?? 9999) < 1996 || OLD.some(([v]) => v === row.condition && v !== "NM") ? OLD : row.category === "Pokemon" ? GAME : [...OLD, ...GAME.slice(1)];
  const done = () => {
    const yy = e.year.trim().replace(/^['’]/, ""), year = /^\d\d$/.test(yy) ? String(Number(yy) > (new Date().getFullYear() + 1) % 100 ? 1900 + Number(yy) : 2000 + Number(yy)) : yy;
    if (!e.name.trim()) return setWrong("Write who is on the card.");
    if (year && !/^(18|19|20)\d\d$/.test(year)) return setWrong("Write the year with four numbers, 1967 for example.");
    onDone({ ...e, name: e.name.trim(), set: e.set.trim(), year });
  };
  return (
    <form className="w-full space-y-3 pt-2 pb-1" onSubmit={(x) => { x.preventDefault(); done(); }}>
      <Input label="Name" value={e.name} onChange={(x) => setE({ ...e, name: x.target.value })} maxLength={200} autoComplete="off" autoFocus />
      <Input label="Year" value={e.year} onChange={(x) => setE({ ...e, year: x.target.value })} inputMode="numeric" maxLength={5} autoComplete="off" />
      <Input label="Brand or set" value={e.set} onChange={(x) => setE({ ...e, set: x.target.value })} maxLength={100} autoComplete="off" />
      {!row.grade && <Select label="Condition" value={e.condition} onChange={(x) => setE({ ...e, condition: x.target.value })} options={[{ value: "", label: "Not said" }, ...(e.condition && !words.some(([v]) => v === e.condition) ? [{ value: e.condition, label: e.condition }] : []), ...words.map(([value, says]) => ({ value, label: says ? `${value}, ${says}` : value }))]} />}
      {wrong && <p role="alert" className="font-bold text-danger-text">{wrong}</p>}
      <div className="flex flex-wrap gap-2"><Button type="submit" disabled={busy}>{busy ? "One moment…" : "Done"}</Button><Button variant="secondary" onClick={onCancel}>Cancel</Button></div>
    </form>
  );
}

/** The cards of the list as they will be saved, each with "Change". */
export function OwnRows({ rows, lines, busy, onEdit }: { rows: readonly PreviewRow[]; lines: readonly FixedLine[]; busy: boolean; /** Resolves to true once it is read again. */ onEdit: (said: string, e: LineEdit) => Promise<boolean> }) {
  const [open, setOpen] = useState<number | null>(null), by = new Map(lines.map((l) => [l.at, l]));
  return (
    <ul className="divide-y divide-line">
      {rows.map((r, i) => {
        const l = by.get(r.at ?? -1), about = [cardSetLine(r), cardGradeLine(r), r.cert_number && `cert ${r.cert_number}`, r.category].filter(Boolean).join(" · ");
        return (
          <li key={r.at ?? i} className="flex flex-wrap items-center gap-x-3 px-4 py-2">
            <div className="min-w-[min(9rem,100%)] flex-1 leading-snug wrap-anywhere">
              <b>{r.name}</b>{r.quantity > 1 && ` × ${r.quantity}`}{" "}
              {r.handedOver ? <Badge tone="sold">Handed over</Badge> : r.asked ? <Badge>Same card?</Badge> : (r.same || !r.isNew) && <Badge>Already here</Badge>}
              {about && <span className="block text-sm text-muted">{about}</span>}
              {l?.hard && <span className="block text-sm font-bold">No year and no brand or set</span>}
            </div>
            {l && open !== l.at && <Button size="sm" variant="secondary" disabled={busy} onClick={() => setOpen(l.at)}>Change<span className="sr-only"> {r.name}</span></Button>}
            {l && open === l.at && <Edit row={r} busy={busy} onCancel={() => setOpen(null)} onDone={(e) => void onEdit(l.said, e).then((ok) => { if (ok) setOpen(null); })} />}
          </li>
        );
      })}
    </ul>
  );
}
