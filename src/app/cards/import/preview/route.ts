import { detectedSource, importerLabel, json, parse, readImportRequest } from "../importing";
import { handedOverKeys, matchImport, noticesFor, rowsByKey, sawMissing } from "@/lib/data";
import type { ImportPreview } from "../types";

const PREVIEW_ROWS = 25;
const MAX_WARNINGS = 200;

/** Step 2 of the import: parse the file and describe what would be saved. Saves none of it. */
export async function POST(request: Request): Promise<Response> {
  const req = await readImportRequest(request);
  if (req instanceof Response) return req;
  const result = parse(req.csv, req.source);
  if (result instanceof Response) return result;

  // Reading a file as the wrong app's export still "works", with columns landing in the wrong places. Say so.
  let looksLike: string | null = null;
  if (req.source && req.source !== "generic") {
    const detected = detectedSource(req.csv);
    if (detected && detected !== "generic" && detected !== result.source) looksLike = importerLabel(detected);
  }

  const owned = rowsByKey(req.user.id, result.source);
  const cards = matchImport(owned, result.cards); // as saving will
  const isNew = (key: string) => owned.get(key)?.handed !== 0;
  const handed = handedOverKeys(req.user.id, result.source, cards);
  const seen = new Set<string>();
  let fresh = 0;
  for (const c of cards) {
    if (seen.has(c.dedupe_key)) continue;
    seen.add(c.dedupe_key);
    if (isNew(c.dedupe_key) && !handed.has(c.dedupe_key)) fresh++;
  }
  const preview: ImportPreview = {
    source: result.source,
    sourceLabel: importerLabel(result.source),
    autoDetected: req.source === undefined,
    looksLike,
    count: seen.size,
    copies: cards.reduce((n, c) => n + c.quantity, 0),
    newCount: fresh,
    updateCount: seen.size - fresh - handed.size,
    handedOverCount: handed.size,
    withNotes: cards.filter((c) => c.notes).length,
    withMarket: cards.filter((c) => c.market_cents !== null).length,
    withIntent: cards.filter((c) => c.intent).length,
    missing: [...noticesFor(req.user.id, cards.map((c) => ({ grader: c.grader, cert: c.cert_number }))).values()],
    warnings: result.warnings.slice(0, MAX_WARNINGS),
    warningCount: result.warnings.length,
    rows: [
      // Lead with cards that carry a note, so the vendor sees what will be public.
      ...cards.filter((c) => c.notes).slice(0, 5),
      ...cards.filter((c) => !c.notes),
    ].slice(0, PREVIEW_ROWS).map((c) => ({
      name: c.name, category: c.category, set_name: c.set_name, card_number: c.card_number, year: c.year, variant: c.variant,
      condition: c.condition, grader: c.grader, grade: c.grade, quantity: c.quantity,
      market_cents: c.market_cents, notes: c.notes, intent: c.intent ?? null, isNew: isNew(c.dedupe_key), handedOver: handed.has(c.dedupe_key),
    })),
  };
  sawMissing(req.user.id, preview.missing.map((n) => n.id));
  return json(preview);
}
