import { detectedSource, importerLabel, json, parse, readImportRequest } from "../importing";
import { asBefore, doubtsIn, handedOverKeys, shopMarksOf, matchImport, noticesFor, notInFile, rowsByKey, sameCards, sawMissing } from "@/lib/data";
import { placeWays } from "@/lib/search/sku";
import type { ImportPreview } from "../types";

const PREVIEW_ROWS = 25;
const MAX_WARNINGS = 200;

/** Step 2 of the import: parse the file and describe what would be saved. Saves none of it. */
export async function POST(request: Request): Promise<Response> {
  const req = await readImportRequest(request);
  if (req instanceof Response) return req;
  const result = parse(req.csv, req.source, req.answers);
  if (result instanceof Response) return result;

  // Reading a file as the wrong app's export still "works", with columns landing in the wrong places. Say so.
  let looksLike: string | null = null;
  if (req.source && req.source !== "generic") {
    const detected = detectedSource(req.csv);
    if (detected && detected !== "generic" && detected !== result.source) looksLike = importerLabel(detected);
  }

  const owned = rowsByKey(req.user.id, result.source);
  const cards = matchImport(owned, asBefore(req.user.id, result.source, result.cards)); // as saving will
  const isNew = (key: string) => owned.get(key)?.handed !== 0;
  const handed = handedOverKeys(req.user.id, result.source, cards);
  // From another app or by hand: those stay as they are, unless the vendor says that these are more copies.
  const { keys, from, rows: here } = sameCards(req.user.id, result.source, owned, cards);
  for (const k of handed) keys.delete(k);
  const twins = req.answers.same === "add" ? new Set<string>() : keys;
  const seen = new Set<string>();
  let fresh = 0;
  const forCase = { typed: 0, fresh: 0 };
  for (const c of cards) {
    if (seen.has(c.dedupe_key)) continue;
    seen.add(c.dedupe_key);
    const added = isNew(c.dedupe_key) && !handed.has(c.dedupe_key) && !twins.has(c.dedupe_key);
    if (added) fresh++;
    if (c.intent !== "pc" && !handed.has(c.dedupe_key)) { forCase.typed++; if (added) forCase.fresh++; }
  }
  const { rows: notHere, part } = notInFile(owned, cards, req.answers.same === "add" ? [] : here.values()), first = notHere.slice(0, MAX_WARNINGS), marks = shopMarksOf(req.user.id, first.map((r) => r.id));
  const example = cards.find((c) => keys.has(c.dedupe_key));
  const n = keys.size.toLocaleString("en-US");
  let question = result.question;
  if (example && question?.id !== "name" && ("same" in req.answers || !Object.keys(req.answers).length)) question = {
    id: "same",
    text: keys.size === 1 ? `Is this the ${example.name} you have here already?` : `Are these the ${n} cards you have here already?`,
    detail: `${keys.size === 1 ? "You have it" : `${example.name}, for example: you have it`} ${from && from !== "manual" ? `from ${from === "generic" ? "a spreadsheet" : importerLabel(from)}` : "on ShowSwap"}.`,
    options: [{ value: "", label: keys.size === 1 ? "Yes, the same card" : "Yes, the same cards" }, { value: "add", label: keys.size === 1 ? "No, another copy: add it" : "No, more copies: add them" }],
  };
  const headings = result.marks ?? { sku: [], place: [] };
  const preview: ImportPreview = {
    unused: result.unused ?? [], kept: [...headings.sku, ...headings.place], find: placeWays([...cards.slice(0, 50)].flatMap((c) => c.place ?? []))[0] ?? "",
    source: result.source,
    sourceLabel: result.app ?? importerLabel(result.source),
    autoDetected: req.source === undefined,
    looksLike,
    count: seen.size,
    copies: cards.reduce((n, c) => n + c.quantity, 0),
    newCount: fresh,
    updateCount: seen.size - fresh - handed.size - twins.size,
    sameCount: twins.size,
    forCase,
    question: question ?? null,
    notInFile: { count: notHere.length, part, cards: first.map((r) => ({ id: r.id, name: r.name, about: [r.year, r.set_name, r.card_number && `#${r.card_number.replace(/^#/, "")}`, `${r.grader} ${r.grade}`.trim(), marks.get(r.id)?.place].filter(Boolean).join(" · ") })) },
    look: [...doubtsIn(req.user.id, result.source, owned, cards).keys()].filter((k) => !handed.has(k) && !twins.has(k)).length,
    handedOverCount: handed.size,
    withNotes: cards.filter((c) => c.notes).length,
    notes: cards.filter((c) => c.notes && isNew(c.dedupe_key) && !handed.has(c.dedupe_key) && !twins.has(c.dedupe_key)).slice(0, 1000).map((c) => ({ name: c.name, note: c.notes.slice(0, 300) })),
    withMarket: cards.filter((c) => c.market_cents !== null).length,
    withIntent: cards.filter((c) => c.intent).length,
    missing: [...noticesFor(req.user.id, cards.map((c) => ({ grader: c.grader, cert: c.cert_number }))).values()],
    warnings: result.warnings.slice(0, MAX_WARNINGS),
    warningCount: result.warnings.length,
    flagged: result.flagged,
    rows: [
      // Lead with cards that carry a note, so the vendor sees that it was read.
      ...cards.filter((c) => c.notes).slice(0, 5),
      ...cards.filter((c) => !c.notes),
    ].slice(0, PREVIEW_ROWS).map((c) => ({
      name: c.name, category: c.category, set_name: c.set_name, card_number: c.card_number, year: c.year, variant: c.variant,
      condition: c.condition, grader: c.grader, grade: c.grade, cert_number: c.cert_number, quantity: c.quantity,
      market_cents: c.market_cents, notes: c.notes, intent: c.intent ?? null, isNew: isNew(c.dedupe_key), handedOver: handed.has(c.dedupe_key), same: twins.has(c.dedupe_key),
    })),
  };
  sawMissing(req.user.id, preview.missing.map((n) => n.id));
  return json(preview);
}
