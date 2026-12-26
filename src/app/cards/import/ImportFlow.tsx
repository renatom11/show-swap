"use client";

import Link from "@/components/Link";
import { useEffect, useRef, useState } from "react";
import { IntentBadge } from "@/components/badges";
import { cx } from "@/components/cx";
import { cardGradeLine, cardSetLine, formatPrice, plural } from "@/components/format";
import { Badge, Button, Input, Notice, Panel, Select, Stat, SubmitButton, Textarea } from "@/components/ui";
import { MissingNote } from "@/components/missing/MissingNote";
import type { SalesSaid } from "@/lib/data";
import { ASKED_NOT_SOLD } from "@/lib/pricing/types";
import type { Intent } from "@/lib/types";
import { addCardsAction } from "../../my-shows/actions";
import { addCardsAction as sellCardsAction } from "../../shows/[slug]/sell/actions";
import { ActionForm } from "../_components/ActionForm";
import { INTENT_OPTIONS } from "../_lib/options";
import { useTyped } from "@/components/typed";
import type { Fixes, OwnList, SaidBox, withFixes } from "@/lib/importers/own-list";
import type { PlainList } from "@/lib/importers/plain-list";
import { TICK_OFF } from "@/lib/tables/none";
import { NO_FIXES, ROWS_STEP, type ImportPreview, type ImportSaved, type MoreRows } from "./types";
import { Changes, CountThese } from "./Changes";
import { AskOnce } from "./AskOnce";
import { LeftOutCards } from "./LeftOutCards";
import { KnownLines, ListAsks, OwnRows, askedAbout } from "./OwnList";

export interface SourceChoice {
  /** "auto" or a CardSource */
  key: string;
  label: string;
  help: string[];
  caution?: string;
  /** Cards already imported from this source. */
  have?: number;
}
export interface ImportFlowProps {
  /** Whose phone it is, for what was not finished on it. */
  who: number;
  choices: SourceChoice[];
  lists: { id: number; name: string }[];
  /** The show whose empty case sent them here. */
  forShow?: { id: number; slug: string; name: string; /** They had no card before this: the file is all there is to bring. */ all: boolean };
  /** They have no table: the shows to sell these cards at. `from`: they came from the sell page of that one. */
  sell?: { from: boolean; shows: { id: number; slug: string; name: string }[] };
  /** On the demo: a file for somebody who has none at hand. It can be read, not saved. */
  sample?: string;
  /** They come to type, not with a file: where the phone keeps what they typed until it is saved. */
  typing?: string;
}

const notHere = (n: number) => `${plural(n, "card")} ${n === 1 ? "is" : "are"} not in this file.`, ONLY_A_PART = "Is this file only a part of your cards? Then leave them as they are.";
const OFFLINE = "Could not reach ShowSwap. Check your connection and try again.";

async function post<T>(url: string, body: unknown): Promise<{ data?: T; error?: string }> {
  try {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => null);
    if (!res.ok) return { error: (data && typeof data.error === "string" && data.error) || "The import did not go through. Try again." };
    return { data: data as T };
  } catch {
    return { error: OFFLINE };
  }
}

/** What goes along with a list: the words of each line, so that the same line next week is the same card, and what was said about it. */
function sheetOf(sheet: OwnList, fixes: Fixes, sports?: [at: number, sport: string][]) {
  const cards = sheet.lines.filter((l) => l.kind !== "box" || fixes.boxes[l.said] === false), on = (of: Record<string, boolean>) => Object.keys(of).filter((k) => of[k]).map(Number);
  return { words: cards.map((l) => [l.at, l.words]), sports: sports ?? cards.flatMap((l) => (fixes.sports[l.said] === undefined ? [] : [[l.at, fixes.sports[l.said]]])), again: on(fixes.again), counts: on(fixes.counts), boxes: sheet.lines.filter((l) => l.kind === "box" && fixes.boxes[l.said] !== false).map((l) => l.bare) };
}
const roomy = () => innerHeight > 28 * parseFloat(getComputedStyle(document.documentElement).fontSize);
export function ImportFlow({ who, choices, lists: initialLists, forShow, sell, sample, typing }: ImportFlowProps) {
  const [lists, setLists] = useState(initialLists);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [choice, setChoice] = useState("auto");
  const [fileName, setFileName] = useState("");
  const [csv, setCsv] = useState("");
  const [here, setHere] = useState(""), [kept, setKept] = useTyped(typing ?? ""), [pasted, setPasted] = typing ? [kept, setKept] : [here, setHere];
  const [busy, setBusy] = useState(false);
  // "file" or "list" from the moment it was read until it is saved. Still there when this page opens: they stopped in between.
  const [stopped, setStopped] = useTyped(`${who}:import`), [started, setStarted] = useState(false);
  const [error, setError] = useState(""), [noMore, setNoMore] = useState("");
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  /** The file as it is sent: what was paid, and prices of their own, are taken out on this device. */
  const [sent, setSent] = useState<{ text: string; own: string[]; money: string[]; notes: number; warnings: string[]; /** It was a plain list, and this is what was no card. */ list?: PlainList; sheet?: OwnList; fixed?: ReturnType<typeof withFixes>; boxesOf?: (own: OwnList, fixes: Fixes) => SaidBox[] } | null>(null);
  /** What they said about single lines. It holds when they go back and change others. */
  const [fixes, setFixes] = useState(NO_FIXES), [done, setDone] = useState<string[]>([]);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [fileNotes, setFileNotes] = useState<string[]>([]);
  const [saved, setSaved] = useState<ImportSaved | null>(null);
  const [defaultIntent, setDefaultIntent] = useState<Intent>("for_sale");
  const [showNotes, setShowNotes] = useState(false);
  const [listChoice, setListChoice] = useState("none");
  const [listName, setListName] = useState("Show stock");
  const [sales, setSales] = useState<SalesSaid | null>(null), [zero, setZero] = useState(false);
  const heading = useRef<HTMLLegendElement & HTMLHeadingElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const lastStep = useRef(step);

  // Each step replaces the last, so move focus (and the screen reader) to its heading.
  useEffect(() => {
    if (lastStep.current === step) return;
    lastStep.current = step;
    // Back to the list: that field takes the focus itself, above the heading for a file.
    if (typing && step === 1) return;
    heading.current?.focus();
    heading.current?.scrollIntoView({ block: "start" });
  }, [step, typing]);

  // The list that was pasted on the sell page is read at once. What is typed here waits for the button.
  const typedHere = useRef(false), read = useRef<() => void>(() => {});
  useEffect(() => { read.current = () => void runPreview(kept); });
  useEffect(() => { if (!sell?.from || typedHere.current || !kept.trim()) return; typedHere.current = true; read.current(); }, [sell?.from, kept]);

  const active = choices.find((c) => c.key === choice) ?? choices[0];
  const text = pasted.trim() ? pasted : csv, isSample = sample !== undefined && text === sample;

  async function onFile(file: File | undefined) {
    setError("");
    setCsv(""); setFileName(""); setFileNotes([]);
    // Only ever in a browser: said out loud, so that the Worker does not carry the file reader.
    if (!file || typeof window === "undefined") return;
    setBusy(true);
    const read = await import("@/lib/importers/file").then((m) => m.readFile(file)).catch(() => ({ error: "We could not read that file. Check your connection and choose it again." }));
    setBusy(false);
    if (read.error !== undefined) {
      if (fileInput.current) fileInput.current.value = "";
      return setError(read.error);
    }
    setFileName(file.name);
    setCsv(read.text);
    setFileNotes(read.notes);
    // Nothing is saved yet, so there is nothing to wait for.
    if (!pasted.trim()) await runPreview(read.text);
  }

  async function readSample(file: string) {
    if (fileInput.current) fileInput.current.value = "";
    setPasted(""); setCsv(file); setFileName("collectr-sample.csv"); setFileNotes([]);
    await runPreview(file);
  }

  /** `said`: the answer to the question about the file. The file is read again with it, and the vendor stays where they are. */
  async function runPreview(input = text, said: Record<string, string> = {}, fix = fixes): Promise<boolean> {
    const stop = (why: string) => { setError(why); return false; };
    if (typeof window === "undefined") return false;
    if (!input.trim()) return stop("Choose the file your app exported, or paste its text below.");
    setBusy(true);
    setError("");
    const ready = await Promise.all([import("@/lib/importers"), import("@/lib/tables/whole")]).then(([m, { plainList, aboutLines, ownList, withFixes, boxesOf }]) => {
      const list = plainList(input, input === pasted || /\.txt$/i.test(fileName)) ?? undefined;
      const sheet = list && ownList(list), fixed = sheet && withFixes(sheet, fix);
      return { ...m.withoutPrices(fixed?.text ?? input), list, sheet, fixed, boxesOf, aboutLines };
    }).catch(() => null);
    const r = ready ? await post<ImportPreview>("/cards/import/preview", { csv: ready.text, source: ready.list ? "generic" : choice === "auto" ? undefined : choice, answers: said, lines: Boolean(ready.list), all: Boolean(ready.list), ...(ready.sheet && { sheet: sheetOf(ready.sheet, fix) }) }) : { error: OFFLINE };
    setBusy(false);
    if (r.error || !r.data) return stop(r.error ?? OFFLINE);
    if (ready?.list) r.data.warnings = r.data.warnings.map(ready.aboutLines);
    setSent(ready); setNoMore(""); setFixes(fix);
    setAnswers(said);
    setPreview(r.data);
    if (!Object.keys(said).length) setSales(null); // each file is asked about anew
    setZero(r.data.zero?.often === false);
    setStarted(true);
    if (!typing && r.data.count && input !== sample) setStopped(input === pasted ? "list" : "file");
    setStep(2);
    return true;
  }

  /** The next lines of the same file, read as the first ones were. Nothing else on the page changes. */
  async function showMore() {
    if (!preview || !sent) return;
    setBusy(true);
    setError(""); setNoMore("");
    const r = await post<MoreRows>("/cards/import/preview", { csv: sent.text, source: preview.source, answers, lines: Boolean(sent.list), from: preview.rows.length });
    setBusy(false);
    if (r.error || !r.data) return setNoMore(r.error ?? OFFLINE);
    setPreview({ ...preview, rows: [...preview.rows, ...r.data.rows] });
  }

  async function runSave(put = false) {
    if (!preview || !sent) return;
    if (listChoice === "new" && !listName.trim()) return setError("Give the new list a name, or choose “Do not add to a list”.");
    setBusy(true);
    setError("");
    const r = await post<ImportSaved>("/cards/import/save", {
      csv: sent.text,
      answers,
      source: preview.source,
      defaultIntent,
      showNotes, ...(preview.sales && sales !== null && { sales }), zero: zero && preview.zero !== null,
      listId: listChoice !== "none" && listChoice !== "new" ? Number(listChoice) : undefined,
      newListName: listChoice === "new" ? listName : undefined,
      typed, lines: Boolean(sent.list), ...(boxes.length && !sell && { boxes }), ...(sell && { sell: true }), ...(sent.sheet && { sheet: sheetOf(sent.sheet, fixes, preview.sports ?? []) }), ...(forShow && { show: forShow.id, put }),
    });
    setBusy(false);
    if (r.error || !r.data) return setError(r.error ?? OFFLINE);
    const list = r.data.list;
    if (list && !lists.some((l) => l.id === list.id)) setLists([...lists, { id: list.id, name: list.name }]);
    if (typing) setKept((!sell && sent.list?.skipped.join("\n")) || "");
    setStopped("");
    setSaved(r.data);
    setStep(3);
  }

  function reset() {
    setStep(1); setChoice("auto"); setShowNotes(false); setListChoice("none"); setCsv(""); setPasted(""); setFileName(""); setPreview(null); setSent(null); setAnswers({}); setFixes(NO_FIXES); setDone([]); setFileNotes([]); setSaved(null); setError("");
  }

  const warnings = [...fileNotes, ...(sent?.warnings ?? []), ...(preview?.warnings ?? [])];
  const unused = [...new Set([...(sent?.money ?? []), ...(preview?.unused ?? [])])];
  const flagged = Math.max(preview?.flagged ?? 0, warnings.length);
  const known = preview?.known ?? [], knownAt = new Set(known.map((k) => k.at)), stays = known.filter((k) => !k.gone), better = stays.filter((k) => k.old), oldAt = new Set(better.map((k) => k.at));
  /** Lines of their own: each of them is meant for the show. */
  const typed = Boolean(typing || sent?.list), toCase = preview && forShow && defaultIntent !== "pc" ? preview.forCase[typed ? "typed" : "fresh"] + stays.length : 0;
  const boxes = sent?.sheet && sent.boxesOf ? sent.boxesOf(sent.sheet, fixes) : [], lines = sent?.fixed?.lines.filter((l) => !knownAt.has(l.at)) ?? [], packs = lines.filter((l) => l.pack).length, hard = lines.filter((l) => l.hard), word = packs ? "line" : "card", priced = sent?.sheet?.lines.filter((l) => l.priced) ?? [];
  const refix = (next: Partial<Fixes>) => runPreview(text, answers, { ...fixes, ...next });
  const left = preview ? preview.lines - preview.rows.length : 0;
  /** Nothing is chosen for them, and nothing is saved before they have said. */
  const bySaid = new Map(sent?.fixed?.lines.map((l) => [l.at, l])), asks = sent?.sheet && {
    lines: sent.sheet.lines.filter((l) => !knownAt.has(l.at)), bare: sent.fixed!.bare.filter((l) => !knownAt.has(l.at) || oldAt.has(l.at)), boxes, had: preview?.boxes ?? [], counts: stays.filter((k) => k.says > 1 && k.says !== k.have),
    sports: (preview?.sports ?? []).flatMap(([at, sport]) => { const l = bySaid.get(at); return l ? [{ key: l.said, label: `${l.name}${l.year && ` ${l.year}`}`, sport }] : []; }),
  }, steps = asks ? askedAbout(asks) : [], unsaid = steps.some((k) => !done.includes(k));
  const waits = Boolean(preview?.question?.must && !answers.same), open = unsaid || Boolean(preview?.question && answers[preview.question.id] === undefined);
  /** The same for the copies sold at the table: the last answer was about another file. */
  const sold = preview && preview.count > 0 && !waits && !sent?.list ? preview.sales : null, asksSold = sold !== null && sales === null, may = preview !== null && (preview.count > 0 || stays.length > 0) && !isSample && !waits && !asksSold;
  const moves = preview?.changes.total[sales ?? ""].n ?? 0;
  // A line that says what is here already changes nothing. A file brings its cards up to date.
  const toSave = preview ? preview.newCount + (sent?.list ? 0 : preview.updateCount) : 0, toFill = (preview?.fillCount ?? 0) + better.length;
  const does = [toSave > 0 && `Save ${plural(toSave, word)}`, toFill > 0 && `${toSave ? "fill" : "Fill"} in ${plural(toFill, "card")}`].filter(Boolean).join(", ");
  const which = !does ? plural(toCase, "card") : toCase === (preview?.count ?? 0) + stays.length ? (toCase === 1 ? "it" : toCase > toSave + toFill ? `all ${toCase.toLocaleString("en-US")}` : "them") : toCase === preview?.newCount ? `the ${toCase.toLocaleString("en-US")} new` : toCase.toLocaleString("en-US");
  const both = `${does ? `${does} and put` : "Put"} ${which} in my case`;

  return (
    <div>
      <ol className="mb-6 flex flex-wrap gap-2 text-sm font-bold" aria-label="Steps">
        {[typing ? "Type" : "File", "Check", "Done"].map((label, i) => (
          <li
            key={label} aria-current={step === i + 1 ? "step" : undefined}
            className={cx("flex min-w-fit flex-1 items-center gap-2 rounded-lg border-2 px-2.5 py-2", step === i + 1 ? "border-ink bg-surface" : "border-line text-muted")}
          >
            <span className={cx("type-number flex size-6 shrink-0 items-center justify-center rounded-full", step === i + 1 ? "bg-primary text-on-primary" : "bg-sunken")}>{i + 1}</span>
            <span className="truncate">{label}</span>
          </li>
        ))}
      </ol>

      {step === 1 && (
        <form
          className="space-y-6"
          onSubmit={(e) => { e.preventDefault(); setDone([]); void runPreview(text, {}, { ...fixes, again: {}, counts: {} }); }}
        >
          {stopped && !started && !typing && (
            <Notice>
              You stopped before saving, nothing was brought in. {stopped === "list" ? "Paste the list again." : "Choose the file again."}{" "}
              <button type="button" onClick={() => setStopped("")} className="min-h-11 px-1 font-bold underline underline-offset-4">OK</button>
            </Notice>
          )}
          <div className="space-y-4">
            {typing && (
              <Textarea
                label="Your cards, one on a line" rows={10} value={pasted} onChange={(e) => { typedHere.current = true; setPasted(e.target.value); setError(""); }} autoFocus
                placeholder={"1986 fleer barkley #7 bgs 8.5\n1954 topps ernie banks #94 raw vg"} spellCheck={false} hint={`No prices. Next you see how each line was read, and then ${sell ? "the tables that buy them" : "they go in your case"}.`}
              />
            )}
            {typing && !busy && text.trim() && <Button type="submit" size="lg">See what we read</Button>}
            <h2 ref={heading} tabIndex={-1} className={cx("type-title text-xl outline-none", typing && "pt-4")}>{typing ? "Or bring a file" : "Choose the file from your app"}</h2>
            <Input
              ref={fileInput} label="Your file" type="file" accept=".csv,.tsv,.txt,.xlsx,text/csv,text/plain,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              onChange={(e) => void onFile(e.target.files?.[0])}
              hint={fileName ? `Ready: ${fileName}` : "A CSV or an Excel file (.xlsx). We read it as soon as you choose it, and nothing is saved until you say so."}
            />
            {sample !== undefined && <Button variant="secondary" disabled={busy} onClick={() => void readSample(sample)}>Use a sample file</Button>}
            {!typing && <details className="rounded-lg border border-line bg-surface px-4 py-3" open={pasted !== "" || undefined}>
              <summary className="font-bold">Or paste a list from your notes</summary>
              <Textarea
                className="mt-3" aria-label="Your list" rows={6} value={pasted} onChange={(e) => { setPasted(e.target.value); setError(""); }}
                placeholder={"umbreon vmax alt evolving skies nm\n2x greninja ex 214/167\ncharizard base set 4/102 psa 9"} spellCheck={false}
                hint="One card on a line, the way you write it in your notes. The text of a CSV works too. It is used instead of the file."
              />
            </details>}
          </div>

          {error && <Notice tone="error">{error}</Notice>}
          {/* A file is read as soon as it is chosen. */}
          {busy ? <p className="font-bold" role="status">{typing ? "Reading your list…" : "Reading the file…"}</p> : !typing && text.trim() && <Button type="submit" size="lg">See what we read</Button>}

          {/* Most files are recognized by their headings: this is for getting one, and for the few that are not. */}
          <div className="space-y-4 border-t border-line pt-6">
          <fieldset>
            <legend className="type-title mb-3 text-xl">Where do you keep your cards?</legend>
            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(9.5rem,100%),1fr))] gap-2 md:grid-cols-3">
              {choices.map((c) => (
                <label
                  key={c.key}
                  className={cx(
                    "flex min-h-14 cursor-pointer items-center gap-2.5 rounded-lg border-2 bg-surface px-3 py-2 font-bold has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus",
                    choice === c.key ? "border-primary ring-2 ring-primary" : "border-line-strong hover:border-ink",
                  )}
                >
                  <input type="radio" name="source" value={c.key} checked={choice === c.key} onChange={() => setChoice(c.key)} className="size-5 shrink-0 accent-primary outline-none" />
                  <span className="min-w-0 leading-tight">
                    {c.label}
                    {c.have ? <span className="block text-xs font-normal text-muted">{plural(c.have, "card")} imported</span> : null}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <Panel title={active.key === "auto" ? "How to get your file" : `Get your file out of ${active.label}`}>
            <ol className="list-decimal space-y-1.5 pl-5">
              {active.help.map((s) => <li key={s}>{s}</li>)}
            </ol>
            {active.caution && <Notice className="mt-4 text-sm">{active.caution}</Notice>}
            {active.have ? (
              <p className="mt-4 text-sm text-muted">
                You already have {plural(active.have, "card")} from {active.label}. Importing a newer file updates those cards and adds the new ones. It does not make duplicates.
              </p>
            ) : null}
            <p className="mt-4 text-sm text-muted">
              None of these apps lets another site read your collection directly, so a file is the way in. What you paid and your own prices stay with you: they are taken out on this device, before the file is sent. ShowSwap shows none.
            </p>
          </Panel>
          </div>
        </form>
      )}

      {step === 2 && preview && (
        <div className="space-y-6">
          <div>
            <h2 ref={heading} tabIndex={-1} className="type-title text-xl outline-none">
              {preview.count === 0 && known.length ? "Nothing new on this list" : preview.count === 0 ? "We found no cards in that file" : `${plural(preview.count, word)} ready to import`}
            </h2>
            <p className="mt-1 text-muted">
              Read as <strong className="text-ink">{sent?.list ? "a list, one card on a line" : preview.sourceLabel === "Any spreadsheet" ? "a spreadsheet" : preview.sourceLabel}</strong>
              {fileName && !pasted.trim() ? `, from ${fileName}` : ""}. Not right?{" "}
              <button type="button" className="font-bold text-ink underline underline-offset-4" onClick={() => { setStep(1); setError(""); }}>
                {sent?.list ? "Go back and change it" : "Go back and pick the app yourself"}
              </button>.
            </p>
          </div>

          {isSample && <Notice><b>This is the sample, so nothing is saved.</b> The file also says what was paid for each card. ShowSwap leaves that out.</Notice>}

          {preview.looksLike && (
            <Notice tone="error">
              This file looks like a {preview.looksLike} export, but you chose {preview.sourceLabel}. Reading it as the wrong app puts details in the wrong places. Go back and choose {preview.looksLike} or Auto-detect.
            </Notice>
          )}

          {sent?.list && sent.list.skipped.length > 0 && (
            <Notice>
              <b>{plural(sent.list.skipped.length, "line")} left out, because {sent.list.skipped.length === 1 ? "it does" : "they do"} not look like a card:</b>
              <ul className="mt-1 list-disc pl-5 wrap-anywhere">{sent.list.skipped.map((l, i) => <li key={i}>{l}</li>)}</ul>
            </Notice>
          )}

          {preview.missing.map((n) => <MissingNote key={n.id} notice={n} named />)}

          {preview.question && <AskOnce question={preview.question} answer={answers[preview.question.id] ?? (preview.question.must ? undefined : "")} busy={busy} typed={Boolean(sent?.list)} onAnswer={(id, value) => void runPreview(text, id === "name" ? { name: value } : { ...answers, [id]: value })} />}

          {preview.boxed && preview.boxed.length > 0 && <Notice><b>{preview.boxed.map((b) => b.name).join(", ")}</b> {preview.boxed.length === 1 ? "is a card in your cards. It is this box, so the card goes" : "are cards in your cards. They are these boxes, so the cards go"} when you save.</Notice>}
          {known.length > 0 && <KnownLines known={known} busy={busy} onAgain={(at) => void refix({ again: { ...fixes.again, [at]: true } })} />}

          {asks && steps.length > 0 && <ListAsks about={asks} steps={steps} done={done} onDone={setDone} fixes={fixes} maker={sent!.sheet!.maker} busy={busy} seller={sell !== undefined} onFix={refix} onSays={(said, says) => setFixes({ ...fixes, says: { ...fixes.says, [said]: says } })} onSame={(said, same) => setFixes({ ...fixes, same: { ...fixes.same, [said]: same } })} />}

          {preview.count === 0 && !stays.length && boxes.length > 0 && <Notice>Only a box, and no card: write it {sell ? <>under <Link href={`/shows/${sell.shows[0].slug}/sell?add=1`} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">What you have</Link></> : "with "}{sell ? null : forShow ? <Link href={`/my-shows/${forShow.slug}/boxes#nobody-lists`} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">your boxes</Link> : "the boxes on your table, under My shows"}.</Notice>}

          {sent?.list && hard.length > 0 && (
            <Notice>
              <b>People will hardly find {hard.length === 1 ? "this card" : `these ${hard.length} cards`}.</b> There is no year and no brand or set, so only the name finds {hard.length === 1 ? "it" : "them"}. Tap “Change” at a card to add what you know.
              <p className="mt-1 wrap-anywhere">{hard.slice(0, 10).map((l) => l.name).join(", ")}{hard.length > 10 && ` and ${hard.length - 10} more`}</p>
            </Notice>
          )}

          {preview.count > 0 && !waits && (
            <dl className="grid grid-cols-[repeat(auto-fit,minmax(min(6.5rem,100%),1fr))] gap-3">
              <Stat label={sent?.list ? "New" : "New to ShowSwap"} value={preview.newCount.toLocaleString("en-US")} />
              <Stat label="Already here" value={(preview.updateCount + preview.sameCount + stays.length).toLocaleString("en-US")} />
              <Stat label="Copies in all" value={preview.copies.toLocaleString("en-US")} />
            </dl>
          )}

          {preview.count > 0 && !waits && !sent?.list && <Changes preview={preview} said={sales} onSaid={setSales} zero={zero} onZero={setZero} />}

          {warnings.length > 0 && (
            <details className="rounded-xl border-2 border-reserved-fg bg-reserved-bg px-4 py-3 text-reserved-fg" open={warnings.length <= 10 || preview.count === 0}>
              <summary className="font-bold">{preview.count === 0 ? "What we found" : flagged > warnings.length ? `${plural(flagged, "row")} to know about` : "Good to know"}</summary>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm wrap-anywhere">
                {preview.look > 0 && <li><b>{plural(preview.look, "card")} {preview.look === 1 ? "needs" : "need"} a look.</b> After saving you find {preview.look === 1 ? "it" : "them"} in My cards, with what your file says.</li>}
                {warnings.map((w, i) => <li key={i}>{w}</li>)}
                {preview.warningCount > preview.warnings.length && <li>…and {preview.warningCount - preview.warnings.length} more.</li>}
              </ul>
            </details>
          )}

          {preview.count > 0 && (
            <>
              <ul className="list-disc space-y-2 pl-5 text-sm">
                {preview.copies > preview.count && <li>Where you have several copies of a card, visitors read “More than one”. Only you and whoever helps at your table see how many.</li>}
                {sent && (sent.own.length > 0 || sent.notes > 0) && (
                  <li>
                    {sent.own.length > 0 && <><strong>Your own prices stay with you: ShowSwap shows none.</strong> Left out: {sent.own.map((h) => `“${h}”`).join(", ")}. </>}
                    {sent.notes > 0 && `${plural(sent.notes, "note")} ${sent.notes === 1 ? "says" : "say"} what you paid, so ${sent.notes === 1 ? "it stays" : "they stay"} with you too.`}
                  </li>
                )}
                {preview.kept.length > 0 && <li><strong>Only you and whoever helps at your table see {preview.kept.map((h) => `“${h}”`).join(" and ")}.</strong>{preview.find && ` Search “${preview.find}” in My cards or at your table to see what lies there.`}</li>}
                {unused.length > 0 && <li className="wrap-anywhere">Not used: {unused.map((h) => `“${h}”`).join(", ")}.</li>}
                {sent?.list && sent.list.prices > 0 && <li><strong>Prices stay with you: ShowSwap shows none.</strong> Left out of: <span className="wrap-anywhere">{priced.slice(0, 20).map((l) => `“${l.said}”`).join(", ")}{priced.length > 20 && ` and ${priced.length - 20} more lines`}</span></li>}
                <li>
                  {preview.withMarket > 0 && preview.source !== "generic"
                    ? <><strong>{preview.withMarket === preview.count ? "Every card comes" : `${plural(preview.withMarket, "card")} of ${preview.count.toLocaleString("en-US")} ${preview.withMarket === 1 ? "comes" : "come"}`} with a market value.</strong> It is shown as a reference, credited to your collection app.</>
                    : <><strong>Market values are looked up for you</strong> at TCGplayer, eBay or Alt, where they have the card. {ASKED_NOT_SOLD}{preview.withMarket > 0 && " The ones in your file are not used: nobody can tell who they are from."}</>}
                </li>
                {preview.withNotes > 0 && (
                  <li>
                    <strong>{plural(preview.withNotes, "card")} {preview.withNotes === 1 ? "has a note" : "have notes"} {sent?.list ? "on the list" : "in the file"}.</strong> Only you see {preview.withNotes === 1 ? "it" : "them"}{preview.notes.length > 0 && ", unless you say otherwise below"}.
                  </li>
                )}
                {preview.handedOverCount > 0 && (
                  <li>
                    <strong>{plural(preview.handedOverCount, "card")} you handed over {preview.handedOverCount === 1 ? "is" : "are"} left out.</strong> Your other app still counts {preview.handedOverCount === 1 ? "it" : "them"}, but {preview.handedOverCount === 1 ? "it is" : "they are"} in the buyer’s collection here.
                  </li>
                )}
                {preview.updateCount > 0 && !sent?.list && (
                  <li>
                    <strong>{plural(preview.updateCount, "card")} already here {preview.updateCount === 1 ? "is" : "are"} updated, not doubled.</strong> Your notes stay, and so does what you said is for sale or not.
                  </li>
                )}
                {!typed && preview.notInFile.count > 0 && (
                  <li>
                    <strong>{notHere(preview.notInFile.count)}</strong> Nothing happens to {preview.notInFile.count === 1 ? "it" : "them"} by itself.{preview.notInFile.part && ` ${ONLY_A_PART}`}
                    <details>
                      <summary className="w-fit min-h-11 content-center font-bold underline decoration-2 underline-offset-4">Look at {preview.notInFile.count === 1 ? "it" : "them"}</summary>
                      <ul className="max-h-80 space-y-1 overflow-y-auto pb-2 text-sm wrap-anywhere">
                        {preview.notInFile.cards.map((c) => <li key={c.id}><b>{c.name}</b> {c.about}</li>)}
                        {preview.notInFile.count > preview.notInFile.cards.length && <li>And {plural(preview.notInFile.count - preview.notInFile.cards.length, "more card")}. After saving you see all of them in My cards.</li>}
                      </ul>
                    </details>
                  </li>
                )}
              </ul>

              <Panel padded={false} title={sent?.list ? "Each line, as it will be saved" : left > 0 ? `First ${preview.rows.length.toLocaleString("en-US")} cards, as they will be saved` : "The cards, as they will be saved"}>
                {sent?.list ? <OwnRows rows={preview.rows} lines={lines} busy={busy} onEdit={(said, e) => refix({ edits: { ...fixes.edits, [said]: e } })} /> : <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Preview of imported cards">
                  <table className="w-full min-w-[34rem] text-left text-sm">
                    <thead className="bg-sunken text-xs">
                      <tr>
                        {["Card", "Grade", "Qty", "Market value", "Marked as"].map((h) => <th key={h} scope="col" className="px-3 py-2 font-bold">{h}</th>)}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {preview.rows.map((r, i) => (
                        <tr key={i} className="align-top">
                          <th scope="row" className="max-w-64 px-3 py-2 font-normal">
                            <span className="font-bold wrap-break-word">{r.name}</span>{" "}
                            {r.handedOver ? <Badge tone="sold">Handed over</Badge> : r.asked ? <Badge>Same card?</Badge> : r.same ? <Badge>Already here</Badge> : !r.isNew && <Badge>Update</Badge>}
                            <span className="block text-muted">{[cardSetLine(r), r.category].filter(Boolean).join(" · ")}</span>
                            {r.notes && <span className="mt-0.5 block wrap-break-word">Note: {r.notes}</span>}
                          </th>
                          <td className="px-3 py-2 whitespace-nowrap">{cardGradeLine(r) || "–"}{r.cert_number && <span className="block text-xs text-muted">cert {r.cert_number}</span>}</td>
                          <td className="px-3 py-2 tabular-nums">{r.quantity}</td>
                          <td className="px-3 py-2 tabular-nums">{r.market_cents === null || preview.source === "generic" ? <span className="text-muted">{r.set_name || r.cert_number ? "Will be looked up" : "Will be looked up, but the set is missing"}</span> : formatPrice(r.market_cents)}</td>
                          <td className="px-3 py-2">
                            <IntentBadge intent={r.intent ?? defaultIntent} />
                            {r.intent && <span className="mt-0.5 block text-xs text-muted">from the file</span>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>}
                {left > 0 && (
                  <div className="space-y-3 border-t border-line p-4">
                    <Button variant="secondary" block className="h-auto! py-2 whitespace-normal" onClick={() => void showMore()} disabled={busy} aria-busy={busy}>
                      {left > ROWS_STEP ? `Show the next ${ROWS_STEP} (${left.toLocaleString("en-US")} left)` : left === 1 ? "Show the last one" : `Show the other ${left}`}
                    </Button>
                    {noMore && <Notice tone="error">{noMore}</Notice>}
                  </div>
                )}
              </Panel>

              <Panel title="For the whole import">
                <div className="grid gap-4 md:grid-cols-2">
                  <Select
                    label="Mark the cards as" value={defaultIntent} onChange={(e) => setDefaultIntent(e.target.value as Intent)}
                    options={INTENT_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
                    hint={
                      preview.withIntent > 0
                        ? `${plural(preview.withIntent, "card")} already ${preview.withIntent === 1 ? "says what it is" : "say what they are"} for in the file and ${preview.withIntent === 1 ? "keeps" : "keep"} that. Cards already in ShowSwap keep your choice too.`
                        : "Applies to new cards. You can change any card later. Cards already in ShowSwap keep your choice."
                    }
                  />
                  <div className="space-y-3">
                    <Select
                      label="Also add them to a list" value={listChoice} onChange={(e) => setListChoice(e.target.value)}
                      options={[{ value: "none", label: "Do not add to a list" }, ...lists.map((l) => ({ value: String(l.id), label: l.name })), { value: "new", label: "New list…" }]}
                      hint="A list is a set of cards you bring to shows. You can drop a whole list into a show’s case in one step."
                    />
                    {listChoice === "new" && (
                      <Input label="Name of the new list" value={listName} onChange={(e) => setListName(e.target.value)} maxLength={80} />
                    )}
                  </div>
                  {preview.notes.length > 0 && (
                    <div className="space-y-3">
                      <Select
                        label="Who reads the notes in the file" value={showNotes ? "all" : "me"} onChange={(e) => setShowNotes(e.target.value === "all")}
                        options={[{ value: "me", label: "Only me" }, { value: "all", label: "Buyers" }]}
                        hint="You can change this for each card later."
                      />
                      {showNotes && (
                        <details open={preview.notes.length <= 10}>
                          <summary className="font-bold">What buyers will read</summary>
                          <ul className="mt-2 max-h-80 list-disc space-y-1 overflow-y-auto pl-5 text-sm wrap-anywhere">{preview.notes.map((n, i) => <li key={i}><b>{n.name}:</b> {n.note}</li>)}</ul>
                        </details>
                      )}
                    </div>
                  )}
                </div>
              </Panel>
            </>
          )}

          {error && <Notice tone="error">{error}</Notice>}
          {/* It lies over the page only when there is nothing left to answer, not where large text would make it cover the answers, and never over the question about sold copies. */}
          <div className={cx("flex flex-wrap gap-3 rounded-xl border-2 border-ink bg-surface p-3", !open && !sold && roomy() && "sticky bottom-[calc(var(--tabs-h)+0.5rem+env(safe-area-inset-bottom))] z-30 shadow-case md:bottom-4")}>
            {sold && !isSample && (asksSold
              ? <p className="w-full">To save, first <a href="#sold-here" className="font-bold underline decoration-2 underline-offset-4">say whether the {sold.n === 1 ? "sold copy is" : `${sold.n.toLocaleString("en-US")} sold copies are`} already taken off</a> in this file.</p>
              : <p className="w-full"><b>{moves === 1 ? "1 quantity changes" : `${moves ? moves.toLocaleString("en-US") : "No"} ${moves ? "quantities change" : "quantity changes"}`}.</b> Sold {sold.n === 1 ? "copy" : "copies"} already taken off in this file: {sales === "yes" ? "Yes" : sales === "no" ? "No" : "Not sure"}.</p>)}
            {may && (
              <Button size="lg" onClick={() => void runSave(toCase > 0)} disabled={busy} aria-busy={busy} className={toCase ? "h-auto! py-2 whitespace-normal" : undefined}>
                {busy ? "Saving…" : toCase > 0 ? both : does || "Continue"}
              </Button>
            )}
            {toCase > 0 && does && may && <Button size="lg" variant="secondary" onClick={() => void runSave()} disabled={busy}>Only save</Button>}
            <Button size="lg" variant="secondary" onClick={() => { setStep(1); setError(""); }} disabled={busy}>
              {preview.count > 0 || known.length ? "Back" : "Choose another file"}
            </Button>
          </div>
        </div>
      )}

      {step === 3 && saved && (
        <div className="space-y-6">
          <div>
            <h2 ref={heading} tabIndex={-1} className="type-title scroll-mt-4 text-2xl outline-none">
              {!saved.created && known.length ? "Nothing new, and nothing twice" : `${plural(saved.created, word)} added`}{saved.updated > 0 && `, ${saved.updated.toLocaleString("en-US")} ${sent?.list ? "here already" : "updated"}`}{saved.filled > 0 && `, ${saved.filled.toLocaleString("en-US")} filled in`}
            </h2>
            <p className={cx("mt-2 max-w-2xl text-muted", (forShow || (sell && typed)) && "hidden")}>
              Re-import any time. When you export a fresh file from {saved.sourceLabel === "Any spreadsheet" ? "your spreadsheet" : saved.sourceLabel}, we update what changed and keep your notes and what you said is for sale or not.
            </p>
          </div>
          {saved.list && (
            <Notice tone="success">
              {saved.list.added > 0 ? `${plural(saved.list.added, "card")} added to` : "All of them were already in"} the list “{saved.list.name}”.
            </Notice>
          )}
          {sent?.list && sent.list.skipped.length > 0 && (
            <Notice tone="error">
              <b>Not added, because {sent.list.skipped.length === 1 ? "it does" : "they do"} not look like a card:</b>
              <ul className="mt-1 list-disc pl-5 wrap-anywhere">{sent.list.skipped.map((l, i) => <li key={i}>{l}</li>)}</ul>
            </Notice>
          )}
          {saved.boxError && <Notice tone="error">Your cards were saved, but not every box: {saved.boxError}</Notice>}
          {saved.boxes && saved.boxes.length > 0 && (
            <Notice tone="success">
              <span className="wrap-anywhere"><b>{saved.boxes.join(", ")}</b> {saved.boxes.length === 1 ? "is" : "are"} with the boxes people dig through.</span>
              {forShow && <> <Link href={`/my-shows/${forShow.slug}/boxes#nobody-lists`} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">Look at your boxes</Link></>}
            </Notice>
          )}
          {saved.notInFile.count > 0 && (
            <Notice>
              <b>{notHere(saved.notInFile.count)}</b> <Link href="/cards?only=missing" className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">Look at {saved.notInFile.count === 1 ? "it" : "them"}</Link>
              {saved.notInFile.part && <p>{ONLY_A_PART}</p>}
            </Notice>
          )}
          {saved.count.n > 0 && <CountThese {...saved.count} />}
          {saved.look > 0 && (
            <Notice>
              <b>{plural(saved.look, "card")} {saved.look === 1 ? "needs" : "need"} a look:</b> something in the file could not be read. <Link href="/cards?only=look" className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">Look at {saved.look === 1 ? "it" : "them"}</Link>
            </Notice>
          )}
          {saved.noTable.map((s) => (
            <Notice key={s.slug}>
              <b>{plural(s.cards, "card")} {s.cards === 1 ? "has" : "have"} no table yet</b> at {s.name}. <Link href={`/my-shows/${s.slug}/tables`} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">Say which table</Link>
            </Notice>
          ))}
          {saved.leftOut.length > 0 && <LeftOutCards cards={saved.leftOut} source={saved.sourceLabel} />}
          {saved.missing.map((n) => <MissingNote key={n.id} notice={n} named />)}
          {saved.listError && <Notice tone="error">Your cards were saved, but not added to a list: {saved.listError}</Notice>}
          {saved.putError && !(saved.same && saved.ids?.length) && <Notice tone="error">Your cards were saved, but they are not in your case: {saved.putError}</Notice>}
          {forShow && saved.put ? (
            <Panel title={`Your case at ${forShow.name}`}>
              <p className="mb-4 font-bold">
                {saved.put.added > 0 ? `${plural(saved.put.added, word)} put in. Visitors find ${saved.put.added === 1 ? "it" : "them"} there.` : "No new cards were put in."}
                {saved.put.alreadyInCase > 0 && ` ${plural(saved.put.alreadyInCase, "card")} ${saved.put.alreadyInCase === 1 ? "was" : "were"} in it already.`}
                {saved.put.skippedSold > 0 && ` ${plural(saved.put.skippedSold, "card")} left out: sold or traded before.`}
                {saved.put.notices.length > 0 && ` ${plural(saved.put.notices.length, "card")} left out: read the notice above first.`}
                {saved.put.tickOff && ` ${TICK_OFF}`}
              </p>
              {saved.put.added > 0 && hard.length > 0 && <p className="mb-4 wrap-anywhere">Only by the name, because there is no year and no brand or set: {hard.slice(0, 10).map((l) => l.name).join(", ")}{hard.length > 10 && ` and ${hard.length - 10} more`}.</p>}
              <Button size="lg" href={`/my-shows/${forShow.slug}`}>Go to my case</Button>
            </Panel>
          ) : sell && (!saved.ids || saved.ids.length > 0 || boxes.length > 0) ? (
            <Panel title={sell.from ? "Next: the tables that buy them" : "What do you want to do with them?"}>
              <div className="space-y-3">
                {sell.shows.map((s) => (
                  <ActionForm key={s.id} action={sellCardsAction.bind(null, s.id)}>
                    <input type="hidden" name="fresh" value="1" />
                    {saved.ids ? saved.ids.map((id) => <input key={id} type="hidden" name="card" value={id} />) : <input type="hidden" name="all" value="yes" />}
                    {boxes.map((b) => <input key={b.said} type="hidden" name="box" value={[b.name, b.says].filter(Boolean).join(", ").slice(0, 100)} />)}
                    <SubmitButton size="lg" block className="h-auto! min-h-12 py-2 whitespace-normal" pendingLabel="Finding tables…">{`Sell them at ${s.name}`}</SubmitButton>
                  </ActionForm>
                ))}
                <p className="text-muted">You see which tables are likely to want them, and nobody else sees your list.</p>
                <p><Link href={`/shows/${sell.shows[0].slug}/sell`} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">My list at {sell.shows[0].name}</Link></p>
                {!sell.from && <Button size="lg" variant="secondary" block href="/my-shows">I have a table</Button>}
              </div>
            </Panel>
          ) : <Panel title={`Next: put them in ${forShow ? `your case at ${forShow.name}` : "a case at a show"}`}>
            {forShow && saved.ids?.length ? (
              <ActionForm action={addCardsAction.bind(null, forShow.id)} first={saved.same && { error: saved.putError, same: saved.same }} className="space-y-3">
                {saved.ids.map((id) => <input key={id} type="hidden" name="card" value={id} />)}
                <input type="hidden" name="location" value="on_floor" />
                <p className="font-bold">Visitors do not see them yet.</p>
                <SubmitButton size="lg" block pendingLabel="Adding…">{saved.ids.length === 1 ? "Put it in my case" : `Put all ${saved.ids.length} in my case`}</SubmitButton>
                {!typed && <p><Link href={`/my-shows/${forShow.slug}/add`} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">Pick which ones I bring</Link></p>}
              </ActionForm>
            ) : forShow?.all && saved.created > 1 ? (
              <ActionForm action={addCardsAction.bind(null, forShow.id)} className="space-y-3">
                <input type="hidden" name="all" value="1" />
                <input type="hidden" name="location" value="on_floor" />
                <p className="text-muted">Visitors see them on the show’s page at once. What stays at home you take out later.</p>
                <SubmitButton size="lg" block pendingLabel="Adding…">Put all {saved.created.toLocaleString("en-US")} in my case</SubmitButton>
                <p><Link href={`/my-shows/${forShow.slug}/add`} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">Pick which ones I bring</Link></p>
              </ActionForm>
            ) : (
              <>
                <p className="mb-4 text-muted">{forShow ? "Choose" : "Pick the show, give your booth number, and choose"} which cards you are bringing.</p>
                <Button size="lg" href={forShow ? `/my-shows/${forShow.slug}/add` : "/my-shows"}>{forShow ? "Choose cards" : "Pick a show"}</Button>
              </>
            )}
          </Panel>}
          {!forShow && <p className="flex flex-wrap gap-x-5">
            {[[saved.list ? `/cards/lists/${saved.list.id}` : "/cards", saved.list ? "Open the list" : "Look them over"], ["/sets", "See which cards my sets miss"]].map(([to, label]) => <Link key={to} href={to} className="inline-flex min-h-11 items-center font-bold underline decoration-line-strong decoration-2 underline-offset-4 hover:decoration-ink">{label}</Link>)}
          </p>}
          {!forShow && <Button variant="ghost" onClick={reset}>Import another file</Button>}
        </div>
      )}
    </div>
  );
}
