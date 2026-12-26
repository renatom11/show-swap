import { detectedSource, importerLabel, json, lineOf, parse, readCards, readImportRequest, readSheet } from "../importing";
import { SALES_SAID, asMeant, boughtToo, boughtWords, boxesAsCards, casesOf, countsIn, doubtsIn, handedOverKeys, myDigBoxes, salesSaid, shopMarksOf, noticesFor, notInFile, sameCards, sawMissing, settled, type Count } from "@/lib/data";
import { placeWays } from "@/lib/search/sku";
import type { ImportedCard } from "@/lib/importers/types";
import { ROWS_STEP, type ImportPreview, type MoreRows } from "../types";

const PREVIEW_ROWS = 25;
const MAX_WARNINGS = 200, MOST_CHANGES = 1000;
type AboutCard = Pick<ImportedCard, "name" | "year" | "set_name" | "card_number" | "variant" | "condition" | "grader" | "grade">;

/** Step 2 of the import: parse the file and describe what would be saved. Saves none of it. */
export async function POST(request: Request): Promise<Response> {
  const req = await readImportRequest(request);
  if (req instanceof Response) return req;
  const result = parse(req.csv, req.source, req.answers);
  if (result instanceof Response) return result;

  const sheet = readSheet(req, result, true);

  // Reading a file as the wrong app's export still "works", with columns landing in the wrong places. Say so.
  let looksLike: string | null = null;
  if (req.source && req.source !== "generic") {
    const detected = detectedSource(req.csv);
    if (detected && detected !== "generic" && detected !== result.source) looksLike = importerLabel(detected);
  }

  const { owned, keyed, none, zeros, often } = readCards(req.user.id, result, req.typed), inFile = keyed.filter((c) => c.quantity > 0); // as saving will
  const isNew = (key: string) => owned.get(key)?.handed !== 0;
  const handed = handedOverKeys(req.user.id, result.source, inFile);
  // From another app or by hand: those stay as they are, unless the vendor says that these are more copies.
  const found = sameCards(req.user.id, result.source, owned, inFile, req.typed), { from, pairs, asks } = found;
  // The file says more of a card than there is, and they bought some more of it at a show. The answer is about both, where both are asked.
  const bought = boughtToo(req.user.id, owned, req.typed ? [] : inFile, found.rows.values()), more = [...bought.asks], told = req.answers.same, yes = told === "same";
  const { rows: here, waits: open } = settled(found, more.length && !asks.size ? undefined : told), waits = open || (more.length > 0 && !yes && told !== "add"), cards = yes ? asMeant(inFile, bought) : inFile;
  const keys = new Set([...(asks.size ? asks : pairs.keys())].filter((k) => !handed.has(k))), twins = new Set([...here.keys()].filter((k) => !handed.has(k)));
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
  // A list has no row that says 0, so its cards stand as they were read.
  const at = req.typed ? new Map(keyed.map((c, i) => [c, lineOf(result.cards[i])])) : null;
  const line = (c: (typeof cards)[number]) => ({
    ...(at && { at: at.get(c) }),
    name: c.name, category: c.category, set_name: c.set_name, card_number: c.card_number, year: c.year, variant: c.variant,
    condition: c.condition, grader: c.grader, grade: c.grade, cert_number: c.cert_number, quantity: c.quantity,
    market_cents: c.market_cents, notes: c.notes, intent: c.intent ?? null, isNew: isNew(c.dedupe_key), handedOver: handed.has(c.dedupe_key), same: twins.has(c.dedupe_key), asked: waits && keys.has(c.dedupe_key),
  });
  // Lead with a few cards that carry a note, so the vendor sees that it was read. The others follow as in the file.
  const lead = new Set(cards.filter((c) => c.notes).slice(0, 5)), inOrder = [...lead, ...cards.filter((c) => !lead.has(c))];
  const start = Number(req.body.from);
  if (Number.isInteger(start) && start > 0) return json({ rows: inOrder.slice(start, start + ROWS_STEP).map(line) } satisfies MoreRows);
  const { rows: notHere, part } = notInFile(owned, keyed, here.values()), first = notHere.slice(0, MAX_WARNINGS), marks = shopMarksOf(req.user.id, first.map((r) => r.id));
  const example = cards.find((c) => keys.has(c.dedupe_key));
  const n = keys.size.toLocaleString("en-US");
  let question = result.question;
  const one = keys.size === 1, about = (c: AboutCard, name = false) => [name && c.name, [c.year && !c.set_name.includes(String(c.year)) && c.year, c.set_name, c.card_number && `#${c.card_number.replace(/^#/, "")}`].filter(Boolean).join(" "), c.variant, `${c.grader} ${c.grade}`.trim() || c.condition].filter(Boolean).join(", ");
  if (more.length) {
    const own = new Map(inFile.map((c) => [c.dedupe_key, c])), [[key, b]] = more, all = asks.size + more.length, n = b.here + b.sold, copies = (k: number) => `${k} ${k === 1 ? "copy" : "copies"}`;
    question = {
      id: "same", must: true, detail: "",
      text: all === 1 ? `${own.get(key)!.name}: the file says ${b.file}. You have ${boughtWords(b)}. ${n === 1 ? "Is that one" : `Are those ${n}`} of the ${b.file}?` : `Are these ${all.toLocaleString("en-US")} the same cards that you have here already?`,
      ...(all > 1 && { pairs: [...more.map(([k, x]) => ({ line: `${about(own.get(k)!, true)}: ${copies(x.file)}`, have: boughtWords(x) })), ...inFile.filter((c) => asks.has(c.dedupe_key)).map((c) => ({ line: about(c, true), have: about(pairs.get(c.dedupe_key)!.has, true) }))].slice(0, MAX_WARNINGS) }),
      options: all === 1 ? [{ value: "same", label: `Yes, there are ${b.file} in all` }, { value: "add", label: n === 1 ? "No, that is one more" : `No, those are ${n} more` }]
        : [{ value: "same", label: asks.size ? "Yes, all of them: the file is right, and fill in what is missing" : "Yes, the file counts all of them" }, { value: "add", label: "No, they are more cards: add them" }],
    };
  } else if (example && asks.size) {
    const adds = cards.filter((c) => keys.has(c.dedupe_key)).map((c) => pairs.get(c.dedupe_key)!.adds), fills = adds.some((a) => Object.keys(a).length), a = adds[0], told = about({ year: null, set_name: "", card_number: "", variant: "", condition: "", grader: "", grade: "", ...a, name: "" }) || (a.cert_number ? `cert ${a.cert_number}` : a.category);
    question = {
      id: "same", must: true,
      text: one ? `Is this the ${example.name} you have here already?` : `Are these ${n} the same cards that you have here already?`, detail: "",
      pairs: cards.filter((c) => keys.has(c.dedupe_key)).slice(0, MAX_WARNINGS).map((c) => ({ line: about(c, true), have: about(pairs.get(c.dedupe_key)!.has, true) })),
      options: [
        { value: "same", label: one ? (a.name ? `Yes: call it ${a.name}${told ? ` and fill in ${told}` : ""}` : fills ? `Yes: fill in ${told || "what is missing"} on my card` : "Yes: leave my card as it is") : adds.some((x) => x.name) ? "Yes, all of them: correct the names and fill in what is missing": fills ? "Yes, all of them: fill in what is missing" : "Yes, all of them: leave my cards as they are" },
        { value: "add", label: one ? "No, it is another card: add it" : "No, they are other cards: add them" },
      ],
    };
  } else if (example && question?.id !== "name" && ("same" in req.answers || !Object.keys(req.answers).length)) question = {
    id: "same",
    text: one ? `Is this the ${example.name} you have here already?` : `Are these the ${n} cards you have here already?`,
    detail: `${one ? "You have it" : `${example.name}, for example: you have it`} ${from && from !== "manual" ? `from ${from === "generic" ? "a spreadsheet" : importerLabel(from)}` : "on ShowSwap"}.`,
    options: [{ value: "", label: one ? "Yes, the same card" : "Yes, the same cards" }, { value: "add", label: one ? "No, another copy: add it" : "No, more copies: add them" }],
  };
  const headings = result.marks ?? { sku: [], place: [] };
  // What saving does to the numbers, by what they say about the sales at their table. A typed list says nothing about those.
  const counts = countsIn(req.user.id, result.source, owned, cards), moves = [...counts.values()].filter((c) => SALES_SAID.some((s) => c.now[s] !== c.was));
  const asked = req.typed ? [] : moves.filter((c) => c.asks), inCase = casesOf(req.user.id, [...moves, ...zeros].map((c) => c.id));
  const byId = new Map([...counts, ...countsIn(req.user.id, result.source, owned, none)].map(([key, c]) => [c.id, key])), said = new Map(keyed.map((c) => [c.dedupe_key, c]));
  const called = (c: Count) => { const x = said.get(byId.get(c.id)!)!; return [x.name, `${x.grader} ${x.grade}`.trim() || x.condition, x.sku || (x.card_number && `#${x.card_number.replace(/^#/, "")}`)].filter(Boolean).join(", "); };
  const order = (c: Count) => (inCase.has(c.id) ? 0 : 2) + (c.asks ? 0 : 1);
  const changed = moves.toSorted((a, b) => order(a) - order(b)), unknown = none.filter((c) => { const r = owned.get(c.dedupe_key); return !r || r.handed; });
  const warnings = [...result.warnings, ...(unknown.length ? [`${unknown.length === 1 ? `${unknown[0].name} has` : `${unknown.length.toLocaleString("en-US")} cards have`} quantity 0 and ${unknown.length === 1 ? "is not here, so it was" : "are not here, so they were"} skipped${unknown.length === 1 ? "" : `: ${unknown.slice(0, 5).map((c) => c.name).join(", ")}${unknown.length > 5 ? "…" : ""}`}`] : [])];
  const preview: ImportPreview = {
    ...(sheet && { known: [...sheet.known].map(([at, { id, name, about, have, gone, says, old }]) => ({ at, id, name, about, have, gone, says, old })), boxed: boxesAsCards(req.user.id, sheet.sheet.boxes), boxes: myDigBoxes(req.user.id).map(({ key, name, kind, says, lines }) => ({ key, name, kind, says, lines })), ...(sheet.asks && { sports: [...sheet.sports] }) }),
    changes: {
      rows: changed.slice(0, MOST_CHANGES).map((c) => ({ id: c.id, name: called(c), was: c.was, now: c.now, inCase: inCase.has(c.id), promised: c.promised })),
      total: Object.fromEntries(SALES_SAID.map((s) => { const on = moves.filter((c) => c.now[s] !== c.was); return [s, { n: on.length, inCase: on.filter((c) => inCase.has(c.id)).length }]; })) as ImportPreview["changes"]["total"],
    },
    sales: asked.length ? { n: asked.reduce((n, c) => n + c.sold, 0), said: salesSaid(req.user.id), example: (([c]) => `${said.get(byId.get(c.id)!)!.name}: ${c.was + c.sold} before, ${c.sold} sold here, file says ${c.file}.`)(changed.filter((c) => c.asks)) } : null,
    zero: zeros.length ? { n: zeros.length, inCase: zeros.filter((c) => inCase.has(c.id)).length, often, names: zeros.filter((c) => !c.promised).slice(0, MAX_WARNINGS).map(called), promised: zeros.filter((c) => c.promised).slice(0, MAX_WARNINGS).map((c) => ({ name: called(c), n: c.promised })) } : null,
    unused: result.unused ?? [], kept: [...headings.sku, ...headings.place], find: placeWays([...cards.slice(0, 50)].flatMap((c) => c.place ?? []))[0] ?? "",
    source: result.source,
    sourceLabel: result.app ?? importerLabel(result.source),
    autoDetected: req.source === undefined,
    looksLike,
    count: seen.size,
    copies: cards.reduce((n, c) => n + c.quantity, 0),
    newCount: fresh,
    updateCount: seen.size - fresh - handed.size - twins.size,
    sameCount: twins.size, fillCount: waits ? 0 : [...twins].filter((k) => Object.keys(pairs.get(k)!.adds).length).length,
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
    warnings: warnings.slice(0, MAX_WARNINGS),
    warningCount: warnings.length,
    flagged: result.flagged + unknown.length,
    rows: inOrder.slice(0, req.body.all === true ? ROWS_STEP : PREVIEW_ROWS).map(line), lines: cards.length,
  };
  sawMissing(req.user.id, preview.missing.map((n) => n.id));
  return json(preview);
}
