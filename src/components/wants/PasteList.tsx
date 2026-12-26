"use client";
// "Have a list? Paste it": the text, then what we read, one line for each want, and only then on the want list. What cannot be saved stays
// in the field, named, with the reason. The reading is that of the import (src/lib/wants/paste.ts).
import { useActionState, useEffect, useMemo, useRef, useState } from "react";
import { changeWantAction, saveListAction, type ListState } from "@/app/wants/actions";
import { aloud } from "@/components/aloud";
import { ourAnswer } from "@/components/answer";
import { cx } from "@/components/cx";
import { plural } from "@/components/format";
import { Button, Input, Notice, Radio, Select, SubmitButton, Textarea } from "@/components/ui";
import { properLabel } from "@/lib/search/label";
import { kindLabel } from "@/lib/sell/kinds";
import { oneForEach, unsureSet } from "@/lib/sets/said";
import { readWants } from "@/lib/wants/paste";
import type { OnList } from "@/lib/data";
import { BASICS } from "@/lib/wants/deck";
import { haveOf, type Own } from "@/lib/wants/own";
import { besideOf, copiesAfter, fuller, type Again as Rule } from "@/lib/wants/same";
import type { WantForm } from "@/lib/types";
import type { PastedWant } from "@/lib/wants/words";

export interface PasteListProps { text: string; /** Names that are on the list already. */ whoms: readonly string[]; /** Wants that still fit, of how many. */ room: number; limit: number; /** Characters of one want. */ longest: number; onClose: () => void }
/** "All of them", or only what is not in My cards. */
type LookFor = "all" | "missing";
interface Row extends PastedWant { id: number; /** They said that it is the same card as this want of theirs. */ is?: number }
const linesOf = (r: PastedWant) => r.parts?.length ?? 1;
const LINK = "inline-flex min-h-11 items-center text-left font-bold underline decoration-2 underline-offset-4";
const CHIP = "min-h-11 rounded-lg border-2 border-line-strong bg-surface px-3 text-sm font-bold hover:border-ink wrap-anywhere";

const rowsOf = (wants: readonly PastedWant[]): Row[] | null => (wants.length ? wants.map((w, id) => ({ ...w, id })) : null);

export function PasteList({ text: given, whoms, room, limit, longest, onClose }: PasteListProps) {
  // Pasted into the one field: that was the paste already.
  const [begun] = useState(() => readWants(given));
  const [text, setText] = useState(given), [rows, setRows] = useState(() => rowsOf(begun.wants)), [skipped, setSkipped] = useState(begun.skipped), [lines, setLines] = useState(begun.lines), [notes, setNotes] = useState(begun.left);
  /** Basic lands of a deck, and its game. */
  const [basics, setBasics] = useState(begun.basics), [basic, setBasic] = useState(begun.basic), [game, setGame] = useState(begun.game);
  const [picked, setPicked] = useState<ReadonlySet<number>>(new Set()), [change, setChange] = useState<number | null>(null), [name, setName] = useState("");
  const [why, setWhy] = useState<{ saved: number; on: { row: Row; now: number }[]; had: { id: number; row: Row }[]; own: Row[]; left: { raw: string; why: string }[] } | null>(null), [none, setNone] = useState(given.trim() !== "" && !begun.wants.length);
  /** "Slabs too?", once for every line that does not say it itself. */
  const [slabs, setSlabs] = useState<WantForm>("any");
  /** What is on the want list, and what a line does that is there already. */
  const [have, setHave] = useState<readonly OnList[]>([]), [again, setAgain] = useState<Rule>("higher");
  /** What lies in My cards, by what is written in a line, and whether it is looked for all the same. */
  const [own, setOwn] = useState<Readonly<Record<string, readonly Own[]>>>({}), [lookFor, setLookFor] = useState<LookFor>("all"), [withSale, setWithSale] = useState(false);
  const sent = useRef<Row[]>([]), complete = useRef<Row[]>([]), seen = useRef<ListState | null>(null), head = useRef<HTMLHeadingElement>(null);
  /** By what is written in a line, so that changing it takes the question away. */
  const [slips, setSlips] = useState<Readonly<Record<string, string>>>({});
  const check = (wants: readonly Pick<PastedWant, "query">[]) => {
    const all = [...new Set(wants.map((w) => w.query))];
    // Only help: without an answer the list is saved as it is.
    if (all.length) void fetch("/wants/slips", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ lines: all }) }).then((r) => ourAnswer<{ slips?: Record<number, string>; have?: OnList[]; own?: Record<number, Own[]> }>(r, "slips"))
      .then((a) => { setHave(a?.have ?? []); setOwn((had) => ({ ...had, ...Object.fromEntries(all.map((q, i) => [q, a?.own?.[i] ?? []])) })); setSlips((had) => ({ ...had, ...Object.fromEntries(Object.entries(a?.slips ?? {}).map(([i, s]) => [all[Number(i)], properLabel(s)])) })); }, () => {});
  };
  useEffect(() => { check(begun.wants); }, [begun]);
  const [state, save] = useActionState(saveListAction, {});

  const read = (t: string) => {
    const r = readWants(t);
    setNone(!r.wants.length);
    setSkipped(r.skipped); setLines(r.lines); setNotes(r.left); setBasics(r.basics); setBasic(r.basic); setGame(r.game); setWithSale(false); setPicked(new Set()); setChange(null); setWhy(null); setLookFor("all");
    setRows(rowsOf(r.wants));
    check(r.wants);
    aloud(r.wants.length ? `${r.wants.reduce((n, w) => n + linesOf(w), 0)} of ${r.lines} read. Look through them, then save.` : "");
  };
  useEffect(() => { head.current?.focus({ preventScroll: true }); }, [rows === null]); // eslint-disable-line react-hooks/exhaustive-deps

  // An answer: what was saved is gone from here, the rest goes back in the field as it was.
  useEffect(() => {
    if (state === seen.current || state.saved === undefined) return;
    seen.current = state;
    const left = [...(state.left ?? []).map(([i, w]) => ({ raw: sent.current[i]?.raw ?? "", why: w }))];
    const had = (state.bought ?? []).flatMap(([id, i]) => (sent.current[i] ? [{ id, row: sent.current[i] }] : []));
    const on = (state.on ?? []).flatMap(([i, now]) => (sent.current[i] ? [{ row: sent.current[i], now }] : []));
    setWhy({ saved: state.saved, on, had, own: complete.current, left: [...left, ...skipped.map((raw) => ({ raw, why: "We could not read a card in this line." }))] });
    setText([...left.map((l) => l.raw), ...skipped].join("\n"));
    setRows(null); setSkipped([]);
    aloud(`${plural(state.saved, "want")} saved.${on.some((o) => o.now) ? ` ${on.filter((o) => o.now).length} on your list already.` : ""}${on.some((o) => !o.now) ? ` ${on.filter((o) => !o.now).length} off your list.` : ""}${had.length ? ` ${had.length} already bought.` : ""}${left.length ? ` ${left.length} not.` : ""}`);
  }, [state, skipped]);

  const names = useMemo(() => {
    const by = new Map<string, number>(whoms.map((w) => [w, 0]));
    for (const r of rows ?? []) if (r.whom) by.set(r.whom, (by.get(r.whom) ?? 0) + 1);
    return [...by];
  }, [rows, whoms]);
  const [free, all] = useMemo(() => { const l = (rows ?? []).map((r) => ({ ...r, form: r.form ?? slabs })); return [haveOf(l, own), haveOf(l, own, true)]; }, [rows, own, slabs]);
  const anySale = [...all].some(([id, n]) => n > (free.get(id) ?? 0)), mine = withSale ? all : free;
  const missing = all.size > 0 && lookFor === "missing";
  /** The lines as they are looked for. */
  const wanted = useMemo(() => (rows ?? []).map((r) => (missing && mine.has(r.id) ? { ...r, copies: r.copies - mine.get(r.id)! } : r)), [rows, mine, missing]);
  /** What each line has to do with the list, and with the lines before it here. */
  const beside = useMemo(() => {
    const out = new Map<number, { on: OnList; same: boolean; other?: true } | { row: Row }>(), before: (Row & { note: string; form: string })[] = [];
    for (const r of wanted) {
      const line = { query: r.query, note: r.whom, form: r.form ?? slabs }, told = have.find((w) => w.id === r.is), met = told ? null : besideOf(line, have);
      const here = met?.is === "same" || told ? null : besideOf(line, before);
      if (told) out.set(r.id, { on: told, same: true });
      else if (here && !here.other) out.set(r.id, { row: here.want });
      else if (met) out.set(r.id, { on: met.want, same: met.is === "same", ...(met.other && { other: true }) });
      before.push({ ...r, ...line, form: line.form });
    }
    return out;
  }, [wanted, have, slabs]);
  /** The want that a line is. */
  const isOn = (r: Row): OnList | null => { const b = beside.get(r.id); return b && "on" in b && b.same ? b.on : null; }, needs = (r: Row, on: OnList) => copiesAfter(again, on.copies, r.copies, missing && !r.whom ? on.out : on.got);
  // With the new number a line they have complete is sent too: its want goes off the list.
  const toSave = wanted.filter((r) => r.copies > 0 || (again === "new" && isOn(r))), twice = wanted.filter(isOn).length, fresh = toSave.filter((r) => !isOn(r)).length, off = again === "new" ? toSave.filter((r) => { const on = isOn(r); return on && needs(r, on) === 0; }).length : 0;
  /** Two lines of this list are one card after all: its copies are added up. */
  const join = (id: number, to: number) => setRows((l) => l && l.flatMap((r) => {
    const other = l.find((x) => x.id === (r.id === to ? id : to))!;
    return r.id === id ? [] : r.id !== to ? [r] : [{ ...r, query: fuller(r.query, other.query), copies: Math.min(99, r.copies + other.copies), parts: [...(r.parts ?? [r.copies]), ...(other.parts ?? [other.copies])], raw: `${r.raw}\n${other.raw}` }];
  }));
  const put = (id: number, to: Partial<Row>) => setRows((l) => l?.map((r) => (r.id === id ? { ...r, ...to } : r)) ?? null);
  const setWhom = (whom: string) => { setRows((l) => l?.map((r) => (picked.has(r.id) ? { ...r, whom } : r)) ?? null); setPicked(new Set()); setName(""); aloud(whom ? `Set to ${whom}.` : "Name taken off."); };
  /** Lines with the name of a set that may be none: one question for each such name. */
  const asked = useMemo(() => (rows ?? []).flatMap((r) => { const u = unsureSet(r.query, r.ofSet); return u ? [{ ...u, id: r.id }] : []; }), [rows]), unsure = [...Map.groupBy(asked, (u) => u.set)];
  /** One line becomes these. */
  const split = (to: ReadonlyMap<number, readonly string[]>) => {
    if (!rows) return;
    let next = Math.max(...rows.map((r) => r.id)) + 1;
    const now = rows.flatMap((r): Row[] => { const l = to.get(r.id); return l ? l.map((query, i) => ({ ...r, query, id: i ? next++ : r.id, ...((l.length > 1 || r.ofSet) && { ofSet: true as const }), ...(l.length > 1 && { parts: undefined }), is: undefined })) : [r]; });
    const read = (l: readonly Row[]) => l.reduce((n, r) => n + linesOf(r), 0);
    setLines((n) => n + read(now) - read(rows)); setRows(now); check(now.filter((r) => !(r.query in own)));
  };
  const tooLong = rows?.filter((r) => r.query.length > longest).length ?? 0, unnamed = rows?.filter((r) => !r.whom).length ?? 0;

  if (!rows) {
    const done = why && !why.left.length;
    return (
      <div data-paste-list-open>
        <h3 ref={head} tabIndex={-1} className="type-title text-xl outline-none">{why ? [`${plural(why.saved, "want")} saved`, why.on.some((o) => o.now) && `${why.on.filter((o) => o.now).length} on your list already`, why.on.some((o) => !o.now) && `${why.on.filter((o) => !o.now).length} off it`, why.had.length > 0 && `${why.had.length} already bought`, !done && `${why.left.length} not`].filter(Boolean).join(", ") : "Paste your list"}</h3>
        {why && why.on.length > 0 && <ul className="mt-2 space-y-1" data-on-list>{why.on.map(({ row, now }) => <li key={row.id} className="wrap-anywhere"><b>{row.query}</b>{row.whom && ` for ${row.whom}`}: {now ? `you need ${now} now` : "off your list, you have enough"}.</li>)}</ul>}
        {why && why.had.length > 0 && <Had list={why.had} />}
        {why && why.own.length > 0 && <div className="mt-2" data-own-left><p>You have {why.own.length === 1 ? "this one" : "these"}, so not looked for:</p><ul className="list-disc space-y-1 pl-5">{why.own.map((r) => <li key={r.id} className="wrap-anywhere">{r.query}</li>)}</ul></div>}
        {done ? <div className="mt-3 flex flex-wrap gap-3"><Button onClick={onClose}>Done</Button><Button variant="secondary" onClick={() => setWhy(null)}>Paste more</Button></div> : (
          <>
            {why ? (
              <Notice tone="error" className="mt-2">
                {why.left.length === 1 ? "This is" : "These are"} still in the field below:
                <ul className="mt-1 list-disc space-y-1 pl-5">{why.left.slice(0, 40).map((l, i) => <li key={i} className="wrap-anywhere"><b>{l.raw}</b>: {l.why}</li>)}{why.left.length > 40 && <li>{why.left.length - 40} more</li>}</ul>
              </Notice>
            ) : <p className="mt-1">One card on a line, or a set with the numbers you need under it. For whom can stand at the end (“Lugia 9/111 - Dana”) or above (“Dana:”). A want list holds {limit}, and {room < limit ? `you have room for ${room} more` : "yours is empty"}.</p>}
            <Textarea aria-label="Your list" value={text} onChange={(e) => { setText(e.target.value); setNone(false); }} rows={8} autoComplete="off" spellCheck={false} className="mt-3" placeholder={"2x Pikachu 58/102\nLugia 9/111 Neo Genesis - Dana\n71 Topps baseball: 5, 100, 250"} />
            {none && <p role="alert" className="mt-2 font-bold text-danger-text">We could not read a card in that. Write one card on a line, or a set with its numbers under it.</p>}
            <div className="mt-3 flex flex-wrap gap-3"><Button onClick={() => read(text)} disabled={!text.trim()}>See what we read</Button><Button variant="secondary" onClick={onClose}>{why ? "Done" : "Back"}</Button></div>
          </>
        )}
      </div>
    );
  }
  return (
    <div data-paste-list-open>
      <h3 ref={head} tabIndex={-1} className="type-title text-xl outline-none">{rows.reduce((n, r) => n + linesOf(r), 0)} of {lines} read</h3>
      <p className="mt-1">Nothing is saved yet. {names.some(([, n]) => n) ? `Only you ever see a name.${unnamed ? ` ${plural(unnamed, "line")} without one.` : ""}` : "For somebody else? Tick their lines and write a name."}</p>
      {rows.some((r) => r.ofSet) && <p className="mt-1" data-of-set>Building the whole set? <a href="/sets" target="_blank" className="font-bold underline decoration-2 underline-offset-4">My sets</a> takes the same numbers, and says which tables have the most of them.</p>}
      {unsure.map(([set, l]) => { const [{ meant }] = l, numbers = l.flatMap((u) => u.numbers), n = numbers.length; return (
        <Notice key={set} tone="info" className="mt-2">
          <span data-unsure-set>{meant ? <>We know no set called “{set}”.</> : <>Is “{set}” a set? Then this is {plural(n, "card")}.</>}</span>{" "}
          <button type="button" className={cx(LINK, "wrap-anywhere")} onClick={() => split(new Map(l.map((u) => [u.id, u.numbers.map((x) => `${meant || set} #${x}`)])))}>{meant ? `Make it ${meant}, ${n === 1 ? "number" : "numbers"} ${numbers.slice(0, 6).join(", ")}${n > 6 ? " and more" : ""}` : "Make it one line for each"}</button>
        </Notice>
      ); })}
      {fresh > room && <Notice tone="error" className="mt-2">A want list holds {limit}, and you have room for {room}. The last {fresh - room} will stay in the field.</Notice>}
      {tooLong > 0 && <Notice tone="error" className="mt-2">{tooLong === 1 ? "One line is" : `${tooLong} lines are`} longer than {longest} characters. Nothing is cut: tap “Change” and make it shorter, or it stays in the field.</Notice>}
      {skipped.length > 0 && (
        <details className="mt-2" open={skipped.length < 4}>
          <summary className="flex min-h-11 w-fit items-center font-bold underline decoration-2 underline-offset-4">{plural(skipped.length, "line")} we could not read</summary>
          <ul className="list-disc space-y-1 pl-5">{skipped.map((s, i) => <li key={i} className="wrap-anywhere">{s}</li>)}</ul>
        </details>
      )}
      {notes.length > 0 && (
        <details className="mt-2" data-left-out>
          <summary className="flex min-h-11 w-fit cursor-pointer items-center font-bold underline decoration-2 underline-offset-4">{plural(notes.length, "line")} skipped</summary>
          <p>Headings and notes, no cards:</p>
          <ul className="list-disc space-y-1 pl-5">{notes.map((s, i) => <li key={i} className="wrap-anywhere">{s}</li>)}</ul>
        </details>
      )}
      {basics.length > 0 && basic && (
        <p className="mt-2" data-basics>
          {BASICS[basic]} left out: {basics.reduce((n, b) => n + b.copies, 0)}.{" "}
          <button type="button" className={LINK} onClick={() => { const from = Math.max(...rows.map((r) => r.id)) + 1; setRows([...rows, ...basics.map((b, i) => ({ ...b, id: from + i }))]); setLines((n) => n + basics.reduce((k, b) => k + linesOf(b), 0)); setBasics([]); check(basics); aloud("They are at the end of the list."); }}>Put them back</button>
        </p>
      )}
      {game && (
        <p className="mt-2" data-of-game>
          This looks like a {kindLabel(game)} deck, so only {kindLabel(game)} cards count.{" "}
          <button type="button" className={LINK} onClick={() => { setRows(rows.map((r) => ({ ...r, game: undefined }))); setGame(""); aloud("Cards of any game count."); }}>Any game</button>
        </p>
      )}
      <Select label="Slabs too?" hint="A slab is a graded card in its hard case. What a line says itself comes first." value={slabs} onChange={(e) => setSlabs(e.target.value as WantForm)} className="mt-3" options={[{ value: "any", label: "Either" }, { value: "raw", label: "No slabs" }, { value: "graded", label: "Only slabs" }]} />
      {all.size > 0 && (
        <fieldset className="mt-3" data-look-for>
          <legend className="font-bold">Look for</legend>
          <Radio name="look-for" label="All of them" checked={lookFor === "all"} onChange={() => setLookFor("all")} />
          <Radio name="look-for" label="Only what I am missing" checked={lookFor === "missing"} onChange={() => setLookFor("missing")} />
          {missing && anySale && <label className="flex min-h-11 cursor-pointer items-center gap-3 py-1.5 pl-9"><input type="checkbox" checked={withSale} onChange={(e) => setWithSale(e.target.checked)} className="size-6 shrink-0 accent-ink" data-count-sale />Count mine for sale or trade too</label>}
        </fieldset>
      )}
      {twice > 0 && (
        <fieldset className="mt-3" data-again>
          <legend className="font-bold">{twice === 1 ? "One card is" : `${twice} cards are`} on your list already</legend>
          <Radio name="again-shown" label="Keep the higher number" checked={again === "higher"} onChange={() => setAgain("higher")} />
          <Radio name="again-shown" label="Use the new number" checked={again === "new"} onChange={() => setAgain("new")} />
          <Radio name="again-shown" label="Add them" checked={again === "add"} onChange={() => setAgain("add")} />
        </fieldset>
      )}
      <ul className="mt-3 divide-y divide-line border-y border-line">
        {rows.map((r, i) => (
          <li key={r.id} className="py-1.5" data-paste-row>
            {change === r.id ? (
              <div className="grid gap-3 py-2">
                <Input label="Card" value={r.query} onChange={(e) => put(r.id, { query: e.target.value, is: undefined })} autoComplete="off" error={r.query.length > longest && `${r.query.length} characters: ${longest} fit`} />
                <Input label="How many" type="number" min={1} max={99} inputMode="numeric" value={String(r.copies)} onChange={(e) => put(r.id, { copies: Math.min(99, Math.max(1, Math.round(Number(e.target.value)) || 1)) })} />
                <Input label="For whom" optional value={r.whom} maxLength={100} onChange={(e) => put(r.id, { whom: e.target.value })} autoComplete="off" />
                <p className="flex flex-wrap gap-x-5"><button type="button" className={LINK} onClick={() => { const l = oneForEach(r.query); setChange(null); if (l.length > 1) split(new Map([[r.id, l]])); else if (!(r.query in own)) check([r]); }}>Done</button><button type="button" className={LINK} onClick={() => { setRows((l) => l!.filter((x) => x.id !== r.id)); setLines((n) => n - linesOf(r)); setChange(null); }}>Leave it out</button></p>
              </div>
            ) : (
              <>
              <div className="flex items-start gap-1">
                <label className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-start gap-3 py-1.5">
                  <input type="checkbox" checked={picked.has(r.id)} onChange={() => setPicked((p) => { const n = new Set(p); if (!n.delete(r.id)) n.add(r.id); return n; })} className="mt-0.5 size-6 shrink-0 accent-ink" />
                  <span className="min-w-0 leading-snug wrap-anywhere">
                    <b className={cx(r.query.length > longest && "text-danger-text")}>{r.query}</b>
                    <span className="block text-sm text-muted">{[wanted[i].copies > 1 && `${wanted[i].copies} copies${r.parts && r.parts.reduce((a, b) => a + b, 0) === wanted[i].copies ? ` (${r.parts.join(" + ")})` : ""}`, r.shape, r.form === "raw" ? "no slabs" : r.form === "graded" && "only slabs", r.whom ? `for ${r.whom}` : names.some(([, n]) => n) && "no name"].filter(Boolean).join(" · ")}</span>
                  </span>
                </label>
                <button type="button" className={cx(LINK, "shrink-0 text-sm")} onClick={() => setChange(r.id)}>Change<span className="sr-only"> {r.query}</span></button>
              </div>
              {all.has(r.id) && <p className="pl-9 text-sm leading-snug" data-own>{ownWords(r.copies, free.get(r.id) ?? 0, all.get(r.id)!, missing, withSale)}</p>}
              {beside.has(r.id) && <Beside line={wanted[i]} elsewhere={missing && !r.whom} to={beside.get(r.id)!} again={again} onSame={(b) => ("on" in b ? put(r.id, { is: b.on.id }) : join(r.id, b.row.id))} />}
              {slips[r.query] && !asked.some((u) => u.id === r.id) && <p className="pl-9 leading-snug" data-slip>Did you mean <button type="button" className={cx(LINK, "wrap-anywhere")} onClick={() => { put(r.id, { query: slips[r.query] }); check([{ query: slips[r.query] }]); }}>{slips[r.query]}</button>?</p>}
              </>
            )}
          </li>
        ))}
      </ul>
      <div className="sticky bottom-[calc(var(--tabs-h)+env(safe-area-inset-bottom))] z-10 -mx-1 max-h-[50dvh] overflow-y-auto border-t border-line bg-surface px-1 py-3 md:bottom-0" data-paste-bar>
        {picked.size > 0 ? (
          <div role="group" aria-label={`For whom are these ${picked.size}?`}>
            <p className="mb-2 font-bold">For whom {picked.size === 1 ? "is this one" : `are these ${picked.size}`}?</p>
            <div className="flex flex-wrap gap-2">
              {names.map(([n]) => <button key={n} type="button" className={CHIP} onClick={() => setWhom(n)}>{n}</button>)}
              <button type="button" className={CHIP} onClick={() => setWhom("")}>No name</button>
            </div>
            <div className="mt-2 flex items-end gap-2">
              <Input aria-label="Another name" placeholder="Another name" value={name} maxLength={100} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && name.trim()) { e.preventDefault(); setWhom(name.trim()); } }} autoComplete="off" className="flex-1" />
              <Button variant="secondary" onClick={() => setWhom(name.trim())} disabled={!name.trim()}>Set</Button>
            </div>
            <button type="button" className={LINK} onClick={() => setPicked(new Set())}>Untick them</button>
          </div>
        ) : (
          <form action={save} onSubmit={() => { sent.current = toSave; complete.current = wanted.filter((r) => !r.copies && !toSave.includes(r)); }} className="flex flex-wrap items-center gap-3">
            {state.error && <Notice tone="error" className="w-full">{state.error}</Notice>}
            <input type="hidden" name="wants" value={JSON.stringify(toSave.map((r) => ({ q: r.query, whom: r.whom, n: r.copies, form: r.form ?? slabs, is: r.is, game: r.game, ...(missing && !r.whom.trim() && { missing }) })))} />
            <input type="hidden" name="again" value={again} />
            {toSave.length > 0 ? <SubmitButton pendingLabel="Saving…">{off === toSave.length ? `Take ${off} off your list` : `Save ${plural(toSave.length - off, "want")}${off ? `, take ${off} off` : ""}`}</SubmitButton> : <p className="w-full font-bold">You have them all. Nothing to look for.</p>}
            <button type="button" className={LINK} onClick={() => setRows(null)}>Back to the text</button>
          </form>
        )}
      </div>
    </div>
  );
}

/** "You have 1 in My cards. Missing: 3" */
const ownWords = (copies: number, free: number, all: number, missing: boolean, withSale: boolean): string => {
  const sale = all - free;
  if (sale <= 0) return freeWords(copies, free, missing);
  const say = free ? `You have ${free} in My cards, and ${sale} more for sale or trade.` : `You have ${sale} in My cards, for sale or trade.`;
  return !missing ? say : !withSale ? `${say} Not counted.` : all < copies ? `${say} Missing: ${copies - all}` : `${say} Not looked for`;
};
const freeWords = (copies: number, have: number, missing: boolean): string =>
  have < copies ? `You have ${have} in My cards. Missing: ${copies - have}` : missing ? "You have it, not looked for" : copies > 1 ? `You have all ${copies} in My cards` : "You have it in My cards";

/** That a card is on the list already, and how many they need after this. One that may be another printing on purpose stays a line of its own until they say that it is the same. `elsewhere`: what lies in My cards is taken off the line already. */
function Beside({ line, to, again, elsewhere, onSame }: { line: Row; elsewhere: boolean; to: { on: OnList; same: boolean; other?: true } | { row: Row }; again: Rule; onSame: (to: { on: OnList } | { row: Row }) => void }) {
  const same = <button type="button" className={cx(LINK, "text-sm")} onClick={() => onSame(to)}>It is the same card<span className="sr-only">: {line.query}</span></button>;
  if ("row" in to) return line.copies > 0 && <p className="pl-9 text-sm leading-snug wrap-anywhere" data-near>“{to.row.query}” is in this list too. One of them may mean a certain printing, so both stay. {same}</p>;
  const { on } = to;
  // Complete with what they have: nothing is saved for this line, and what is on the list stays.
  if (!line.copies && !(to.same && again === "new")) return <p className="pl-9 text-sm leading-snug wrap-anywhere" data-near>“{on.query}” stays on your list: you need {on.copies}.</p>;
  const name = on.query === line.query ? "Already on your list" : `Already on your list as “${on.query}”`, now = copiesAfter(again, on.copies, line.copies, elsewhere ? on.out : on.got);
  if (to.same) return <p className="pl-9 text-sm leading-snug wrap-anywhere" data-same>{name}: you need {on.copies}{on.got > 0 && `, and have bought ${on.got}`}. {!now ? "You have enough: it goes off your list." : now === on.copies ? "It stays like that." : `Then you need ${now}.`}</p>;
  return <p className="pl-9 text-sm leading-snug wrap-anywhere" data-near>“{on.query}” is on your list too: you need {on.copies}. {to.other ? "That one is for other slabs, a grade or one show only, so both stay." : <>One of them may mean a certain printing, so both stay. {same}</>}</p>;
}

/** Lines of a card they have already. It stays bought, and is looked for again only when they say so. */
function Had({ list }: { list: readonly { id: number; row: Row }[] }) {
  const rows = <ul className="divide-y divide-line">{list.map(({ id, row }) => <Again key={id} id={id} row={row} />)}</ul>;
  return (
    <div className="mt-2" data-had>
      <p>{list.length === 1 ? "You bought this one, so it stays" : "You bought these, so they stay"} off your list. Need another copy? Tap “Look for it again”.</p>
      {list.length > 8 ? <details><summary className="flex min-h-11 w-fit cursor-pointer items-center font-bold underline decoration-2 underline-offset-4">Show the {list.length}</summary>{rows}</details> : rows}
    </div>
  );
}
function Again({ id, row }: { id: number; row: Row }) {
  const [state, act] = useActionState(changeWantAction.bind(null, id), {});
  useEffect(() => { if (state.said) aloud(`On your list again: ${row.query}.`); }, [state, row]);
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 py-1.5" data-had-row>
      <span className="min-w-0 wrap-anywhere"><b>{row.query}</b>{row.whom && <span className="block text-sm text-muted">for {row.whom}</span>}</span>
      {state.said ? <b className="flex min-h-11 items-center">✓ On your list again</b> : (
        <form action={act}><SubmitButton name="op" value="resume" variant="secondary" size="sm" pendingLabel="One moment…">Look for it again<span className="sr-only">: {row.query}</span></SubmitButton></form>
      )}
      {state.error && <p role="alert" className="w-full font-bold text-danger-text">{state.error}</p>}
    </li>
  );
}
