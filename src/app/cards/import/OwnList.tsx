"use client";
// A pasted list of their own, before it is saved: what a line can mean twice, and every line where a wrong one is put right. One finger, large text.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { cx } from "@/components/cx";
import { cardGradeLine, cardSetLine, plural } from "@/components/format";
import { SportAsk, sportCount, type SportLine } from "@/components/SportAsk";
import { Badge, Button, Checkbox, Input, Select } from "@/components/ui";
import { LINE_GRADERS } from "@/lib/tables/line";
import type { FixedLine, Fixes, LineEdit, OwnLine, SaidBox, SameBox } from "@/lib/importers/own-list";
import { MAX_DIG_NAME, MIXED, boxOfLine, saysPrice } from "@/lib/dig/boxes";
import type { HadBox, KnownRow, PreviewRow } from "./types";

const Ask = ({ title, children, busy }: { title: string; children: ReactNode; busy: boolean }) => (
  <fieldset className="rounded-xl border-2 border-ink bg-surface p-4" aria-busy={busy}>
    <legend className="type-title float-left mb-1 w-full text-lg wrap-break-word">{title}</legend>
    <div className="clear-both">{children}</div>
  </fieldset>
);
const Tap = ({ on, busy, onTap, children }: { on?: boolean; busy: boolean; onTap: () => void; children: ReactNode }) => (
  <button type="button" aria-pressed={on} onClick={() => { if (!busy && !on) onTap(); }} className={cx("min-h-12 max-w-full rounded-lg border-2 px-4 py-2 text-left font-bold wrap-anywhere", busy && "opacity-60", on ? "border-primary ring-2 ring-primary" : "border-line-strong hover:border-ink")}>{children}</button>
);

/** The boxes on their page that this line can be: of its kind, and no other line's. */
const canBe = (a: Pick<About, "had" | "boxes">, b: SaidBox): HadBox[] => a.had.filter((h) => h.kind === b.kind && !a.boxes.some((o) => o.said !== b.said && (o.same?.key === h.key || boxOfLine(a.had, o)?.key === h.key)));
const sayBox = (b: Pick<HadBox, "name" | "says" | "kind">) => [b.name || `A ${b.kind}`, b.says.join(", ") !== MIXED && b.says.join(", ")].filter(Boolean).join(": ");

/** The questions about a list, one after the other: `key` says which are answered. */
interface About { lines: readonly OwnLine[]; bare: readonly FixedLine[]; sports: readonly SportLine[]; counts: readonly KnownRow[]; /** Their boxes: a line that is one of them for sure is not asked about. */ had: readonly HadBox[]; boxes: readonly SaidBox[] }
export const askedAbout = (a: About): string[] => [
  ...a.lines.filter((l) => l.kind === "box" && !a.boxes.some((b) => b.said === l.said && boxOfLine(a.had, b))).map((l) => `box ${l.said}`),
  ...(a.counts.length ? ["count"] : []), ...(a.lines.some((l) => l.ask) ? ["year"] : []), ...(a.lines.some((l) => l.grade) ? ["grade"] : []), ...(a.sports.length ? ["sport"] : []), ...(a.bare.length ? ["brand"] : []),
];

export function ListAsks({ about, steps, done, onDone, fixes, maker, busy, seller, onFix, onSays, onSame }: {
  about: About; steps: readonly string[]; done: readonly string[]; onDone: (done: string[]) => void; fixes: Fixes; maker: string; busy: boolean; /** They have no table: a box is a line on what they sell. */ seller: boolean; onFix: (next: Partial<Fixes>) => Promise<boolean>; onSays: (said: string, says: string) => void; onSame: (said: string, same: SameBox | null) => void;
}) {
  const [picks, setPicks] = useState<ReadonlySet<string> | null>(null), top = useRef<HTMLDivElement>(null);
  const { lines, boxes, bare, sports, counts } = about, now = steps.find((k) => !done.includes(k)), brand = fixes.brand;
  const graded = lines.filter((l) => l.grade), numbers = lines.filter((l) => l.ask), years = (yes: boolean, of: readonly OwnLine[]) => void onFix({ years: { ...fixes.years, ...Object.fromEntries(of.map((l) => [l.said, yes])) } });
  // The next one stands where this one was. Whoever reads it large, or hears it, is taken to its beginning.
  const step = useRef(now);
  useEffect(() => { if (step.current === now) return; step.current = now; top.current?.focus({ preventScroll: true }); top.current?.scrollIntoView({ block: now ? "start" : "nearest" }); }, [now]);
  const go = () => { if (now) onDone([...done, now]); }, fix = (next: Partial<Fixes>) => void onFix(next).then((ok) => { if (ok) go(); });
  const choose = (of: Iterable<string>) => { setPicks(null); fix({ brand: { name: maker, lines: [...of] } }); };
  const called = (l: FixedLine) => `${l.name}${l.year && ` ${l.year}`}`, one = bare.length === 1, box = lines.find((l) => now === `box ${l.said}`), as = box && boxes.find((b) => b.said === box.said);
  const can = as && !seller ? canBe(about, as) : [], same = as && can.length ? as.same : null, mine = same && can.find((h) => h.key === same.key), several = can.length > 1 || [as, ...can].some((h) => h && /^(?:\d+|two|three|four|five|six)\s|(?:boxes|bins|binders)$/i.test(h.name));
  const next = <Button size="lg" className="mt-4" disabled={busy} onClick={go}>Next</Button>;
  const told = (k: string) => {
    if (k === "count") return `Copies: ${counts.filter((c) => fixes.counts[String(c.at)]).length || "none"} changed`;
    if (k === "year") return `${plural(numbers.filter((l) => fixes.years[l.said]).length, "number")} read as the year`;
    if (k === "grade") return graded.map((l) => `${fixes.graders[l.said] || "Graded"} ${l.grade}`).join(", ");
    if (k === "sport") return sportCount(sports);
    if (k === "brand") return brand?.lines.length ? `${plural(brand.lines.length, "card")} ${brand.lines.length === 1 ? "is" : "are"} ${brand.name}` : "No brand is added";
    const l = lines.find((x) => k === `box ${x.said}`), b = l && boxes.find((x) => x.said === l.said);
    if (b?.same) return `${b.name || l?.bare}: a box on your page already, “${b.same.name || "without a name"}”`;
    return `${b?.name || l?.bare}: ${b ? seller ? "a box" : "a box people dig through" : "a card"}`;
  };
  return (
    <div className="space-y-3">
      {steps.some((k) => done.includes(k)) && (
        <ul className="divide-y divide-line rounded-xl border border-line-strong bg-surface px-4">
          {steps.filter((k) => done.includes(k)).map((k) => (
            <li key={k} className="flex flex-wrap items-center gap-x-3 py-1">
              <span className="min-w-[min(9rem,100%)] flex-1 wrap-anywhere">{told(k)}</span>
              <button type="button" disabled={busy} onClick={() => { onDone(done.filter((d) => d !== k)); if (k === "brand") void onFix({ brand: null }); }} className="min-h-11 font-bold underline underline-offset-4">Change<span className="sr-only"> this answer</span></button>
            </li>
          ))}
        </ul>
      )}
      <div ref={top} tabIndex={-1} className="scroll-mt-20 space-y-3 outline-none">
      {steps.length > 1 && now && <p className="text-sm font-bold text-muted">Question {steps.indexOf(now) + 1} of {steps.length}</p>}
      {box && (
        <Ask title={seller ? "Is this a whole box?" : "Is this a box people dig through?"} busy={busy}>
          <p className="wrap-anywhere">You wrote: <b>{box.said}</b></p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Tap on={Boolean(as)} busy={busy} onTap={() => void onFix({ boxes: { ...fixes.boxes, [box.said]: true } })}>Yes, a box</Tap>
            <Tap on={!as} busy={busy} onTap={() => void onFix({ boxes: { ...fixes.boxes, [box.said]: false } })}>No, a card</Tap>
          </div>
          {as && can.length > 0 && (
            <fieldset className="mt-4 border-t border-line pt-3" data-same-box>
              <legend className="type-title float-left mb-1 w-full text-lg">{several ? "Are these the same boxes?" : "Is this the same box?"}</legend>
              <p className="clear-both">On your page now:</p>
              <div className="mt-2 flex flex-col items-start gap-2">
                {can.map((h) => <Tap key={h.key} on={same?.key === h.key} busy={busy} onTap={() => onSame(as.said, { key: h.key, name: h.name, says: h.says.join(", ") === MIXED ? as.says : h.says.join(", ") })}>{`Yes, the same: ${sayBox(h)}`}</Tap>)}
                <Tap on={same === null} busy={busy} onTap={() => onSame(as.said, null)}>No, I have both</Tap>
              </div>
            </fieldset>
          )}
          {as && same && mine && (
            <div className="mt-4 space-y-3">
              <p><b>It stays on your page once.</b> What do visitors read?</p>
              {as.name && mine.name && <div className="flex flex-wrap gap-2">{[mine.name, as.name].map((n) => <Tap key={n} on={same.name === n} busy={busy} onTap={() => onSame(as.said, { ...same, name: n })}>{n}</Tap>)}</div>}
              <Input label="How many, and what you call them" value={same.name} onChange={(e) => onSame(as.said, { ...same, name: e.target.value })} maxLength={MAX_DIG_NAME} autoComplete="off" error={saysPrice(same.name) ? "No price here: you say it at the table. The old name stays." : undefined} />
              <Input label="What is in it?" value={same.says} onChange={(e) => onSame(as.said, { ...same, says: e.target.value })} maxLength={900} autoComplete="off" placeholder="1970s baseball, Tigers, commons" hint={as.says && as.says !== same.says ? `Your list says: ${as.says}` : `People search for this. Empty: it stays “${mine.says.join(", ")}”.`} />
            </div>
          )}
          {as && !same && same !== undefined && (
            <div className="mt-3 space-y-2">
              <Input label="What is in it?" value={fixes.says[box.said] ?? as.says} onChange={(e) => onSays(box.said, e.target.value)} maxLength={300} autoComplete="off" placeholder="1970s baseball, Tigers, commons" hint={seller ? "The tables that buy it are found by this." : "People search for this. Empty means “Mixed cards”."} />
              <p className="text-sm text-muted wrap-anywhere">{seller ? "It is one line on what you sell" : "It goes with the boxes on your table"}{as.name && <> as <b>{as.name}</b></>}, not with your cards.{box.priced || /\b(?:dollars?|quarters?|dimes?|nickels?|penny|bucks?|cents?)\b/i.test(box.said) ? " A price is left out." : ""}</p>
            </div>
          )}
          {same === undefined && as ? <p className="mt-3 text-sm text-muted">Tap one of them, then “Next” is here.</p> : next}
        </Ask>
      )}
      {now === "count" && (
        <Ask title="How many do you have now?" busy={busy}>
          <ul className="divide-y divide-line">
            {counts.map((c) => (
              <li key={c.at} className="flex flex-wrap items-center gap-2 py-2">
                <b className="min-w-[min(9rem,100%)] flex-1 wrap-anywhere">{c.name}{c.about && <span className="block text-sm font-normal text-muted">{c.about}</span>}</b>
                <Tap on={!fixes.counts[String(c.at)]} busy={busy} onTap={() => void onFix({ counts: { ...fixes.counts, [c.at]: false } })}>{c.have}, as here</Tap>
                <Tap on={Boolean(fixes.counts[String(c.at)])} busy={busy} onTap={() => void onFix({ counts: { ...fixes.counts, [c.at]: true } })}>{c.says}, as on the list</Tap>
              </li>
            ))}
          </ul>
          {next}
        </Ask>
      )}
      {now === "year" && (
        <Ask title={numbers.length === 1 ? "Is this number the year?" : "Are these numbers the year?"} busy={busy}>
          {numbers.length > 1 && <Tap busy={busy} on={numbers.every((l) => fixes.years[l.said])} onTap={() => years(true, numbers)}>Yes, all {numbers.length}</Tap>}
          <ul className="mt-2 divide-y divide-line">
            {numbers.map((l) => (
              <li key={l.at} className="flex flex-wrap items-center gap-2 py-2">
                <b className="min-w-[min(9rem,100%)] flex-1 wrap-anywhere">{l.said}</b>
                <Tap on={fixes.years[l.said] === true} busy={busy} onTap={() => years(true, [l])}>Yes, {l.ask!.year}</Tap>
                <Tap on={fixes.years[l.said] === false} busy={busy} onTap={() => years(false, [l])}>No</Tap>
              </li>
            ))}
          </ul>
          {next}
        </Ask>
      )}
      {now === "grade" && (
        <Ask title={`Who gave ${graded.length === 1 ? "this grade" : "these grades"}?`} busy={busy}>
          <p className="text-sm text-muted">The company stands on the label, beside the number.</p>
          <ul className="mt-1 divide-y divide-line">
            {graded.map((l) => (
              <li key={l.at} className="py-3">
                <b className="wrap-anywhere">{l.said}</b>
                <div className="mt-2 flex flex-wrap gap-2">{[...LINE_GRADERS, ""].map((g) => <Tap key={g} on={(fixes.graders[l.said] ?? "") === g} busy={busy} onTap={() => void onFix({ graders: { ...fixes.graders, [l.said]: g } })}>{g ? `${g} ${l.grade}` : "It does not say"}</Tap>)}</div>
              </li>
            ))}
          </ul>
          {next}
        </Ask>
      )}
      {now === "sport" && <Ask title={sports.length === 1 ? "What is this card?" : "What are these cards?"} busy={busy}><SportAsk lines={sports} busy={busy} onSay={(said) => fix({ sports: { ...fixes.sports, ...said } })} /></Ask>}
      {now === "brand" && (
        <Ask title={`No brand given on ${plural(bare.length, "line")}. ${one ? "Is this" : "Are these"} ${maker}?`} busy={busy}>
          {picks ? (
            <>
              <p className="text-sm text-muted">Take the tick off where it is not {maker}.</p>
              <ul className="mt-1 divide-y divide-line">
                {bare.map((l) => <li key={l.at} className="wrap-anywhere"><Checkbox label={called(l)} checked={picks.has(l.said)} onChange={(e) => { const all = new Set(picks); if (e.target.checked) all.add(l.said); else all.delete(l.said); setPicks(all); }} /></li>)}
              </ul>
              <Button size="lg" disabled={busy} className="mt-3 h-auto! min-h-12 py-2 whitespace-normal" onClick={() => choose(picks)}>{picks.size ? `${picks.size === 1 ? "1 is" : `${picks.size} are`} ${maker}` : "None of them"}</Button>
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
      </div>
    </div>
  );
}

/** Lines that are cards of theirs already, from an earlier list. */
export function KnownLines({ known, busy, onAgain }: { known: readonly KnownRow[]; busy: boolean; onAgain: (at: number) => void }) {
  const here = known.filter((k) => !k.gone), gone = known.filter((k) => k.gone), old = here.filter((k) => k.old).length;
  return (
    <>
      {here.length > 0 && (
        <details className="rounded-xl border border-line-strong bg-surface px-4">
          <summary className="min-h-12 content-center py-2"><b>{plural(here.length, "line")} {here.length === 1 ? "is" : "are"} in your cards already.</b> {here.length === 1 ? "It is" : "They are"} not added again.{old > 0 && ` ${old === here.length ? (old === 1 ? "It is" : "All are") : `${old} ${old === 1 ? "is" : "are"}`} read better when you save.`}</summary>
          <ul className="space-y-1 pb-3 text-sm wrap-anywhere">{here.map((k) => <li key={k.at}><b>{k.name}</b>{k.have > 1 && ` × ${k.have}`} <span className="text-muted">{k.about}</span></li>)}</ul>
        </details>
      )}
      {gone.length > 0 && (
        <div className="rounded-xl border border-line-strong bg-surface px-4 py-3">
          <p><b>{plural(gone.length, "line")} you had before and sold or gave away.</b> {gone.length === 1 ? "It is" : "They are"} not added again.</p>
          <ul className="mt-1 divide-y divide-line">
            {gone.map((k) => <li key={k.at} className="flex flex-wrap items-center gap-x-3 py-2"><span className="min-w-[min(9rem,100%)] flex-1 wrap-anywhere"><b>{k.name}</b> <span className="text-sm text-muted">{k.about}</span></span><Button size="sm" variant="secondary" disabled={busy} onClick={() => onAgain(k.at)}>I have one again<span className="sr-only">: {k.name}</span></Button></li>)}
          </ul>
        </div>
      )}
    </>
  );
}

const KINDS = ["Baseball", "Basketball", "Football", "Hockey", "Soccer", "Non-sport", "Pokemon", "Magic", "Yu-Gi-Oh!"];
const OLD = [["NM", "near mint"], ["EX-MT", ""], ["EX", "excellent"], ["VG-EX", ""], ["VG", "very good"], ["GD", "good"], ["FR", "fair"], ["PR", "poor"]], GAME = [["NM", "near mint"], ["LP", "light wear"], ["MP", "some wear"], ["HP", "heavy wear"], ["DMG", "damaged"]];
function Edit({ row, busy, onDone, onCancel }: { row: PreviewRow; busy: boolean; onDone: (e: LineEdit) => void; onCancel: () => void }) {
  const [e, setE] = useState({ name: row.name, year: String(row.year ?? ""), set: row.set_name, condition: row.condition, category: row.category }), [wrong, setWrong] = useState("");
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
      <Select label="Sport or game" value={e.category} onChange={(x) => setE({ ...e, category: x.target.value })} options={[{ value: "", label: "Not said" }, ...[...new Set([...(e.category ? [e.category] : []), ...KINDS])].map((k) => ({ value: k, label: k }))]} />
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
              {r.notes && <span className="block text-sm">Note: {r.notes}</span>}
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
