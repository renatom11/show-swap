"use client";

import { useMemo, useState } from "react";
import { plural } from "@/components/format";
import { Button, Checkbox, Input, Radio, Select } from "@/components/ui";
import { layOut } from "@/lib/boxes/layout";
import { MAX_ROWS, POCKETS, SORTS, cleanBox, gameName, partName } from "@/lib/boxes/plan";
import { ERAS, gameKey, isSport, placeOfSet } from "@/lib/boxes/sets";
import type { Box, BoxCard, Kind, Rule, Sort } from "@/lib/boxes/types";
import { Ends } from "./BoxDesk";

const KINDS = [{ value: "box", label: "Box" }, { value: "binder", label: "Binder" }, { value: "case", label: "Glass case" }];
const NAMES: Record<Kind, string> = { box: "White box", binder: "Binder", case: "Glass case" };
const count = (from: number, to: number, word: string) => Array.from({ length: to - from + 1 }, (_, i) => ({ value: String(i + from), label: plural(i + from, word, word === "shelf" ? "shelves" : undefined) }));
const dollars = (v: string) => { const n = Number(v.replace(/[$,\s]/g, "")); return v.trim() && Number.isFinite(n) && n > 0 ? Math.round(n * 100) : null; };
const shown = (c: number | null) => (c === null ? "" : String(c / 100));

interface Props { start: Box; boxes: readonly Box[]; cards: readonly BoxCard[]; isNew: boolean; onSave: (b: Box) => void; onCancel: () => void; onDrop: () => void }

export function BoxForm({ start, boxes, cards, isNew, onSave, onCancel, onDrop }: Props) {
  const [box, setBox] = useState(start);
  const [money, setMoney] = useState({ min: shown(start.rule.min), max: shown(start.rule.max) });
  const set = (patch: Partial<Box>) => setBox((b) => ({ ...b, ...patch }));
  const rule = (patch: Partial<Rule>) => set({ rule: { ...box.rule, ...patch } });
  const unit = box.kind === "case" ? "shelf" : "row";

  const games = useMemo(() => {
    const n = new Map<string, number>();
    for (const c of cards) if (gameKey(c.category)) n.set(gameKey(c.category), (n.get(gameKey(c.category)) ?? 0) + 1);
    return [...n].sort((a, b) => b[1] - a[1]).map(([value]) => ({ value, label: gameName(value, cards) }));
  }, [cards]);
  const parts = useMemo(() => {
    const eras = new Set<string>(), sets = new Map<string, number>();
    for (const c of cards) {
      if (gameKey(c.category) !== box.rule.game || !c.set_name.trim()) continue;
      const p = placeOfSet(c);
      if (p.era) eras.add(p.era);
      sets.set(p.key, p.at || 100_000 + (p.year ?? 9999));
    }
    return [
      ...ERAS.filter((e) => eras.has(e.key)).map((e) => ({ value: `era:${e.key}`, label: `Everything from ${e.name}` })),
      ...[...sets].sort((a, b) => a[1] - b[1]).map(([k]) => ({ value: `set:${k}`, label: partName(`set:${k}`, cards) })),
    ];
  }, [cards, box.rule.game]);

  /** As it would be with this box saved. */
  const now = useMemo(() => {
    const b = cleanBox({ ...box, name: box.name || NAMES[box.kind] })!;
    const old = boxes.some((x) => x.key === b.key);
    const layout = layOut(old ? boxes.map((x) => (x.key === b.key ? b : x)) : [...boxes, b], cards);
    return { box: b, sum: layout.boxes.find((x) => x.box.key === b.key)!, sections: b.rows > 1 && b.sort !== "none" ? layout.sections(b.key) : [] };
  }, [box, boxes, cards]);

  const sport = box.rule.game ? isSport(gameName(box.rule.game, cards)) : games.some((g) => isSport(g.label));
  const sorts = SORTS.filter((s) => s.value !== "last" || sport || box.sort === "last");
  const missing = box.rule.part && !parts.some((p) => p.value === box.rule.part) ? [{ value: box.rule.part, label: partName(box.rule.part, cards) }] : [];

  return (
    <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); onSave({ ...now.box, was: null }); }} data-box-form>
      <Input label="What do you call it?" value={box.name} placeholder={NAMES[box.kind]} maxLength={30} autoComplete="off" onChange={(e) => set({ name: e.target.value })} />
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] gap-3">
        <Select label="It is a" value={box.kind} options={KINDS} onChange={(e) => set({ kind: e.target.value as Kind, rows: 1, starts: [] })} />
        {box.kind === "binder"
          ? <Select label="Pockets on a page" value={box.pockets} options={POCKETS.map((p) => ({ value: String(p), label: String(p) }))} onChange={(e) => set({ pockets: Number(e.target.value) })} />
          : <Select label="How many?" value={box.rows} options={count(1, MAX_ROWS, unit)} onChange={(e) => set({ rows: Number(e.target.value) })} />}
      </div>

      <fieldset>
        <legend className="text-sm font-bold">How is it sorted?</legend>
        <div className="mt-1 divide-y divide-line rounded-lg border-2 border-line-strong bg-surface px-3">
          {sorts.map((s) => <Radio key={s.value} name="sort" value={s.value} label={s.label} hint={s.hint || undefined} checked={box.sort === s.value} onChange={() => set({ sort: s.value as Sort, starts: [] })} />)}
        </div>
      </fieldset>
      {box.sort === "set" && (
        <Select label="Which set is in front?" value={box.sets} onChange={(e) => set({ sets: e.target.value as Box["sets"], starts: [] })} options={[{ value: "old", label: "The oldest" }, { value: "new", label: "The newest" }, { value: "az", label: "A to Z by set name" }]} />
      )}

      <fieldset>
        <legend className="text-sm font-bold">Which cards are in it?</legend>
        <div className="mt-1.5 grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] gap-3">
          <Select aria-label="Raw or slabs" value={box.rule.form} options={[{ value: "raw", label: "Raw cards" }, { value: "slab", label: "Slabs" }, { value: "any", label: "Raw and slabs" }]} onChange={(e) => rule({ form: e.target.value as Rule["form"] })} />
          <Select aria-label="Game or sport" value={box.rule.game} options={[{ value: "", label: "Any game or sport" }, ...games]} onChange={(e) => rule({ game: e.target.value, part: "" })} />
        </div>
        {box.rule.game && parts.length > 1 && <Select className="mt-3" aria-label="Era or set" value={box.rule.part} options={[{ value: "", label: "All sets" }, ...missing, ...parts]} onChange={(e) => rule({ part: e.target.value })} />}
        <details className="mt-2" open={start.rule.min !== null || start.rule.max !== null || undefined}>
          <summary className="flex min-h-11 items-center font-bold underline decoration-line-strong decoration-2 underline-offset-4">Only cards of some value</summary>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,8rem),1fr))] gap-3">
            <Input label="From $" inputMode="decimal" value={money.min} onChange={(e) => { setMoney({ ...money, min: e.target.value }); rule({ min: dollars(e.target.value) }); }} />
            <Input label="Below $" inputMode="decimal" value={money.max} onChange={(e) => { setMoney({ ...money, max: e.target.value }); rule({ max: dollars(e.target.value) }); }} />
          </div>
          <p className="mt-1.5 text-sm text-muted">By market value. A card without one counts as a cheap card.</p>
        </details>
        <Checkbox label="Also cards marked as behind the case" checked={box.rule.behind} onChange={(e) => rule({ behind: e.target.checked })} />
      </fieldset>

      <section aria-live="polite" className="rounded-xl bg-sunken p-3" data-check>
        <p className="font-bold">{now.sum.cards ? `${plural(now.sum.cards, "card")} in it.${now.sum.front ? " Does it start and end like this?" : ""}` : "None of your cards fits that."}</p>
        <Ends of={now.sum} />
      </section>

      {now.sections.length > 1 && (
        <details open={box.starts.some(Boolean) || undefined}>
          <summary className="flex min-h-11 items-center font-bold underline decoration-line-strong decoration-2 underline-offset-4">Say what each {unit} starts with</summary>
          <p className="mb-2 text-sm text-muted">Without it, the {unit === "row" ? "rows" : "shelves"} are taken to be equally full.</p>
          <div className="space-y-3">
            {Array.from({ length: now.box.rows - 1 }, (_, i) => {
              const at = now.box.starts[i];
              const mine = at ? now.sections.findIndex((s) => JSON.stringify(s.anchor) === JSON.stringify(at)) : -1;
              return (
                <Select
                  key={i} label={`${unit === "row" ? "Row" : "Shelf"} ${i + 2} starts with`} value={at ? mine : ""}
                  options={[{ value: "", label: "Not sure" }, ...(at && mine < 0 ? [{ value: "-1", label: [at.name, at.set_name].filter(Boolean).join(", ") }] : []), ...now.sections.map((s, n) => ({ value: String(n), label: s.label }))]}
                  onChange={(e) => {
                    const starts = [...now.box.starts];
                    if (e.target.value !== "-1") starts[i] = e.target.value === "" ? null : now.sections[Number(e.target.value)].anchor;
                    set({ starts });
                  }}
                />
              );
            })}
          </div>
        </details>
      )}

      {box.kind !== "case" && (
        <Checkbox
          label="Tell buyers which box to ask for" checked={box.tell} onChange={(e) => set({ tell: e.target.checked })}
          hint={`They read “Ask for the white box${box.rows > 1 ? ", row 2" : ""}” on a card’s page, no more than that. Never for slabs, cards behind the case, or cards worth $100 or more or without a known value. Off unless you tick it, because it says where your cards are.`}
        />
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit">Save</Button>
        <Button variant="secondary" onClick={onCancel}>Cancel</Button>
        {!isNew && <Button variant="ghost" className="text-danger-text!" onClick={onDrop}>Remove this box</Button>}
      </div>
    </form>
  );
}
