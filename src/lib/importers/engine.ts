import type { Answers, ImportedCard, ImportResult } from "./types";
import { isCostHeader, isPriceHeader, mapColumns, normalizeHeader, type Aliases, type Field } from "./columns";
import {
  splitTitle,
  certInNote, clean, datePairs, gradeFromTitle, gradeQualifier, normalizeKeyPart, parseBool, parseCategory, parseCondition, parseGrade, parseIntent,
  isDivider, noYear, parseMoney, parseQuantity, parseYear, rawCondition, set151, stableHash, tellsCost, yearIn,
} from "./normalize";
import { placeName } from "@/lib/search/sku";
import { layoutOf, readPriceCharting } from "./layouts";

type Row = Record<string, string>;

export interface ParseOptions {
  /** Platform-specific column names; each field given here replaces the shared synonym list. */
  aliases?: Aliases;
  /** What this app calls its own value, e.g. "alt value". */
  appValue?: readonly string[];
  answers?: Answers;
  /** Look for "PSA 10" and a year in the card title when there is no such column. */
  readTitle?: boolean;
  /** Columns that `refine` reads. */
  alsoRead?: readonly string[];
  /** Last word on a row: adjust the card, or return a reason to skip the row. */
  refine?(card: ImportedCard, row: Row): string | void;
}

// Spreadsheet row numbers, recorded by the CSV reader so warnings stay right when blank lines were dropped.
const rowNumbers = new WeakMap<Row, number>();
export const setRowNumber = (row: Row, n: number) => void rowNumbers.set(row, n);
/** The row a card was read from: the page puts a wrong line right where it stands. */
const cardRows = new WeakMap<ImportedCard, number>();
export const rowOfCard = (card: ImportedCard) => cardRows.get(card);
/** Where the file has its headings once more: no cards, and said together with the dividers. */
const headingRows = new WeakMap<Row[], number[]>();
export const setHeadingRows = (rows: Row[], at: number[]) => void headingRows.set(rows, at);

/**
 * Cert number first (one physical slab). Platform ids usually name the card, not the copy, so
 * variant and grade stay in the key: a PSA 9 and a PSA 10 of one card must not overwrite each other.
 * Without either, a raw card's condition is part of the key, so an NM and an LP copy keep their own keys
 * whatever the row order and whichever of them is in the file.
 */
export function dedupeKey(c: Omit<ImportedCard, "dedupe_key">, withoutCert = false): string {
  if (c.cert_number && !withoutCert) return `cert:${normalizeKeyPart(c.cert_number)}`;
  const tail = [c.variant, c.grader, c.grade];
  const parts = c.external_id
    ? ["id", c.external_id, ...tail]
    : ["card", c.name, `${c.year ?? ""} ${c.set_name}`, c.card_number, ...tail, c.grader || c.grade ? "" : c.condition];
  return `${parts[0]}:${stableHash(parts.map(normalizeKeyPart).join("|"))}`;
}

const list = (rows: number[]) => (rows.length === 1 ? `row ${rows[0]}` : rows.length > 4 ? `rows ${rows.slice(0, 3).join(", ")} and ${(rows.length - 3).toLocaleString("en-US")} more` : `rows ${rows.join(", ")}`);
const count = (n: number) => n.toLocaleString("en-US");

/** So many cards are named in one sentence, and so many different cells. */
const NAMED = 60, CELLS = 12;

/** Warnings in the order they came up. More than three rows with the same problem are one sentence. */
class Problems {
  private readonly all: { kind: string; row: number; text: string; card?: string; cell?: string }[] = [];
  /** `kind`: the problem in words that go after "12 rows", or "" for one that always stands alone. `card`: named one by one in that sentence too. `cell`: what stood there, each with its rows. */
  add(row: number, kind: string, text: string, card?: string, cell?: string) { this.all.push({ kind, row, text, card, cell: cell?.slice(0, 40) }); }
  get flagged() { return this.all.length; }
  sentences(): string[] {
    const by = new Map<string, number[]>();
    for (const { kind, row } of this.all) if (kind) { const at = by.get(kind); if (at) at.push(row); else by.set(kind, [row]); }
    const said = new Set<string>();
    return this.all.flatMap(({ kind, row, text }) => {
      const rows = by.get(kind);
      if (!rows || rows.length <= 3) return `Row ${row}${text}`;
      if (said.has(kind)) return [];
      said.add(kind);
      const cells = [...Map.groupBy(this.all.filter((p) => p.kind === kind && p.cell), (p) => p.cell!)].sort((a, b) => b[1].length - a[1].length);
      if (cells.length) return `${count(rows.length)} rows ${kind}: ${cells.slice(0, CELLS).map(([cell, at]) => `“${cell}” (${list(at.map((p) => p.row))})`).join(", ")}${cells.length > CELLS ? ` and ${count(cells.length - CELLS)} more` : ""}`;
      const names = [...new Set(this.all.flatMap((p) => (p.kind === kind && p.card ? [p.card] : [])))];
      if (names.length) return `${count(rows.length)} rows ${kind}: ${names.slice(0, NAMED).join(", ")}${names.length > NAMED ? ` and ${count(names.length - NAMED)} more` : ""} (${list(rows)})`;
      return `${count(rows.length)} rows ${kind} (${list(rows)})`;
    });
  }
}

const GRADED_BY = ["PSA", "BGS", "CGC", "SGC"];

/** Card numbers that Excel turned into dates, by row: what they were, or "" when that cannot be told. */
function undoDates(rows: Row[], number: string[] = [], set: string[] = []): Map<Row, { was: string; now: string }> {
  const first = (row: Row, headers: string[]) => { for (const h of headers) { const v = clean(row[h]); if (v) return v; } return ""; };
  const sizes = new Map<string, Map<number, number>>(); // set -> its total as the rows that survived give it -> how often
  const dates: [Row, string, [number, number][]][] = [];
  for (const row of rows) {
    const v = first(row, number);
    if (!v || v.length > 24) continue;
    const pairs = datePairs(v);
    if (pairs) { dates.push([row, v, pairs]); continue; }
    const total = Number(/^#?\d{1,3}\s?\/\s?0*(\d{1,3})$/.exec(v)?.[1]);
    const key = normalizeKeyPart(first(row, set));
    if (!total || !key) continue;
    const at = sizes.get(key) ?? new Map<number, number>();
    sizes.set(key, at.set(total, (at.get(total) ?? 0) + 1));
  }
  return new Map(dates.map(([row, was, pairs]) => {
    const known = [...(sizes.get(normalizeKeyPart(first(row, set))) ?? [])].sort((a, b) => b[1] - a[1]);
    for (const [size] of known) for (const [n, of] of pairs) if (size % 100 === of) return [row, { was, now: `${n}/${size}` }];
    // Nothing else in the set to go by: only what can be read one way.
    const [[n, of]] = pairs;
    return [row, { was, now: !known.length && of > 12 ? `${n}/${of}` : "" }];
  }));
}

/** As long as the form for one card takes it. Longer is no card, and the patterns below are slow on a text of a million letters. */
const brief = (v: unknown, f: Field) => clean(v).slice(0, f === "notes" ? 2000 : f === "image" ? 1000 : 200).trim();

export function parseRows(rows: Row[], options: ParseOptions = {}): Omit<ImportResult, "source" | "app"> {
  const cards: ImportedCard[] = [];
  const answers = options.answers ?? {};
  if (rows.length === 0) return { cards, warnings: ["The file has no card rows."], flagged: 0 };

  const headers = Object.keys(rows[0]);
  const columns = mapColumns(headers, options.aliases, options.appValue);
  if (!columns.name) {
    return { cards, warnings: [`No card name column found. Columns in this file: ${headers.join(", ")}`], flagged: 0 };
  }
  // A file of titles and nothing else: a spreadsheet with one column, or eBay's list of what is for sale.
  const onlyTitles = Boolean(options.readTitle) && !columns.set && !columns.number;
  const unpriced = !columns.market && headers.some((h) => isPriceHeader(h) && !isCostHeader(h));
  const layout = layoutOf(headers);

  const problems = new Problems();
  const copies = new Map<string, number>(); // dedupe key -> how many cards in this file share it
  const seen = new Map<string, ImportedCard>(); // the same plus intent, condition and what the card is called
  // "1.055" alone could be a thousand and more in Europe. In a column that also says "7.16" the point is a decimal one.
  const cents = columns.market?.some((h) => rows.some((r) => /^\$?\d+\.\d\d?$/.test(clean(r[h]))));
  const amount = (v: string) => parseMoney(cents && /^\$?\d+\.\d{3,}$/.test(v) ? Number(v.replace("$", "")).toFixed(2) : v);
  const dates = undoDates(rows, columns.number, columns.set);
  const given = (h: string) => rows.map((r) => clean(r[h])).filter(Boolean);
  // "YR" was not read before, and nor was "'89": a card that was saved without its year is known by the key it had then.
  const longYear = (columns.year ?? []).filter((h) => !/\byrs?\b|^years$/.test(normalizeHeader(h)));
  const lone = (columns.year ?? []).some((h) => given(h).some((v) => parseYear(v) !== null || /^['’]?\d\d$/.test(v)));
  // A column "BIN" with "$40" or "40.00" in it is what the cards cost to Buy It Now. Then "40" is no bin either.
  const isMoney = (v: string) => /^[$€£]|^\d[\d,]*\.\d\d$/.test(v);
  const priced = new Set((columns.place ?? []).filter((h) => { const all = given(h); return all.filter(isMoney).length * 10 > all.length; }));
  // Lines between the cards say nothing but their name, in a sheet where most rows say more.
  const says = (row: Row) => headers.some((h) => !columns.name!.includes(h) && row[h]?.trim());
  const sheet = rows.filter(says).length * 2 > rows.length, dividers: { at: number; text: string }[] = (headingRows.get(rows) ?? []).map((at) => ({ at, text: "" }));
  const none: ImportedCard[] = [], bare: ImportedCard[] = []; // "10", and nobody says who graded it

  rows.forEach((row, i) => {
    const at = rowNumbers.get(row) ?? i + 2;
    const all = (f: Field) => (columns[f] ?? []).map((h) => brief(row[h], f)).filter(Boolean);
    const get = (f: Field) => all(f)[0] ?? "";
    const money = (f: Field) => all(f).map(amount).find((m) => m !== null) ?? null;

    let name = get("name").replace(/\s+/g, " ");
    if (!name) return problems.add(at, "skipped: no card name", " skipped: no card name");
    if (name.length < 60 && /^(grand |sub ?)?totals?\b[^a-z]*(\d+ (cards?|items?))?$/i.test(name)) return; // the sum at the bottom is no card
    if (sheet && !says(row) && isDivider(name)) return void dividers.push({ at, text: name });
    if (parseBool(get("watchlist"))) return problems.add(at, "skipped: on a watchlist, not owned", ` skipped: ${name} is on a watchlist, not owned`);
    // A sold column holds a yes/no, a price or a date; "no" and "$0.00" mean unsold.
    const isSold = all("sold").some((v) => parseBool(v) ?? (parseMoney(v) !== null || /[1-9]/.test(v)));
    if (isSold || /^sold$/i.test(get("status"))) return problems.add(at, "skipped: marked as sold", ` skipped: ${name} is marked as sold`);

    // What nobody could read is said again on the card itself, in the words of the file (src/lib/data/file-lists.ts).
    const doubts: string[] = [], doubt = (f: Field, cell: string, saved: string) => doubts.push(`Your file: ${columns[f]?.find((h) => brief(row[h], f)) ?? ""} “${cell.slice(0, 40)}”. Saved ${saved}.`);
    let quantity = parseQuantity(get("quantity"));
    const unsure = quantity === null;
    if (quantity === null) {
      doubt("quantity", get("quantity"), "as 1");
      problems.add(at, "have a quantity we could not read, so they count as 1", `: could not read quantity "${get("quantity")}" for ${name}, using 1`, undefined, get("quantity"));
      quantity = 1;
    }
    if (quantity < 0) return problems.add(at, "skipped: quantity below 0", ` skipped: ${name} has quantity ${quantity}`);

    // Some exports put "PSA 10" in the condition column rather than a grade column.
    let grading = parseGrade(get("grade"), get("grader"));
    let flaw = grading.grade ? gradeQualifier(get("grade")) : "";
    if (!grading.grade) {
      const fromCondition = parseGrade(get("condition"), grading.grader);
      if (fromCondition.grader && fromCondition.grade) { grading = fromCondition; flaw = gradeQualifier(get("condition")); }
    }
    // "NM" in a column called Grade: the card is raw, and that is the shape it is in.
    const raw = grading.grader || grading.grade || get("condition") ? "" : rawCondition(get("grade"));
    if (options.readTitle && !grading.grader && !grading.grade) grading = gradeFromTitle(name);
    const nobody = !grading.grader && grading.grade !== "" && !/[a-z]/i.test(get("grader"));
    if (nobody && GRADED_BY.includes(answers.grader ?? "")) grading.grader = answers.grader ?? "";

    let cert = get("cert").replace(/^['#\s]+/, "").replace(/\.0+$/, "");
    const power = /^(\d)(?:[.,](\d+))?e\+?(\d+)$/i.exec(cert);
    if (power && (power[2] ?? "").length === Number(power[3])) cert = power[1] + (power[2] ?? ""); // every digit is still there
    else if (power) {
      problems.add(at, "came without a cert number, because a spreadsheet app rounded it",
        `: the cert number for ${name} was rounded by a spreadsheet app (${cert}) and was left out`);
      doubt("cert", cert, "without a cert number");
      cert = "";
    }

    // The length check comes first: the pattern is slow on very long digit runs.
    // "Yes", "pending" or a print run is not a cert; using one as an identity would merge different cards.
    if (cert.length < 5 || cert.length > 40 || !/^[a-z\d-]*\d[a-z\d-]*$/i.test(cert)) cert = "";

    let setName = get("set").replace(/\s+/g, " ");
    let category = parseCategory(get("category")) || layout?.category || "";
    let number = get("number").replace(/^['#\s]+/, "").replace(/^(\w+) \/ (\w+)$/, "$1/$2");
    const date = dates.get(row);
    if (date) number = answers.dates ? date.now : "";
    if (date && !number) doubt("number", date.was, "without a number");
    const image = get("image");
    let variant = /^(normal|base|none|false|no|n|0)$/i.test(get("variant")) ? "" : get("variant");
    if (parseBool(variant)) variant = "Foil"; // a column "Foil" that says yes
    const extra = [columns.variant?.filter((h) => /edition/i.test(h)).map((h) => brief(row[h], "variant")).find((v) => /^(1st|first|unlimited|shadowless)\b/i.test(v)) ?? "",
      /^(en(g(lish)?)?|us|)$/i.test(get("language")) ? "" : /^(jp|ja|jpn)$/i.test(get("language")) ? "Japanese" : get("language"), flaw && `(${flaw})`];
    const elsewhere = parseYear(setName) ?? (options.readTitle ? parseYear(name) : null);
    let year = yearIn(get("year"), lone) ?? elsewhere;
    const noSuchYear = year === null && !noYear(get("year"));
    if (noSuchYear) doubt("year", get("year"), "without a year");
    if (noSuchYear) problems.add(at, "have a year we could not read, so those cards have no year", `: could not read the year “${get("year").slice(0, 40)}” for ${name}, so it has no year`, `${name} “${get("year").slice(0, 20)}”`);
    const yearBefore = parseYear(longYear.map((h) => brief(row[h], "year")).find(Boolean) ?? "") ?? elsewhere;

    if (layout?.app === "PriceCharting") {
      const p = readPriceCharting(name, setName);
      name = p.name; setName = p.set; number ||= p.number; variant ||= p.variant; category ||= parseCategory(p.category);
      year = parseYear(setName);
    } else if (onlyTitles) {
      const t = splitTitle(name);
      name = t.name; number = t.number;
      const rest = setName ? null : set151(name, number);
      if (rest) [name, setName, category] = [rest, "151", category || "Pokemon"];
      category ||= /\bpok[eé]mon\b/i.test(name) ? "Pokemon" : "";
    }
    for (const x of extra) if (x && !variant.toLowerCase().includes(x.toLowerCase())) variant = `${variant} ${x}`.trim();

    let notes = get("notes");
    if (tellsCost(notes)) {
      problems.add(at, "have a note about what you paid, so those stay with you", `: the note for ${name} says what you paid, so it was left out`);
      notes = "";
    }
    // Collectr has no column for a cert, so people write it into the note. Of a raw card's note no number is taken.
    if (!cert && grading.grader && grading.grade) ({ cert, rest: notes } = certInNote(notes));
    const forSale = parseBool(get("forSale")), forTrade = parseBool(get("forTrade")), pc = parseBool(get("pc"));
    const intent = pc ? "pc"
      : forSale && forTrade ? "sale_or_trade"
      : forSale ? "for_sale"
      : forTrade ? "for_trade"
      : forSale === false ? "pc"
      : parseIntent(get("intent"));

    const card: ImportedCard = {
      name,
      category,
      set_name: setName,
      card_number: number,
      year,
      variant,
      condition: grading.grader || grading.grade ? "" : raw || parseCondition(get("condition")),
      ...grading,
      cert_number: cert,
      quantity,
      market_cents: money("market"),
      ...(unpriced ? { unpriced } : {}),
      image_url: /^https?:\/\//i.test(image) ? image : "",
      notes,
      ...(intent ? { intent } : {}),
      external_id: get("externalId"),
      dedupe_key: "",
    };
    const sku = get("sku");
    // "$40" under "BIN" is a Buy It Now, and no place.
    const place = [...new Set((columns.place ?? []).flatMap((h) => { const v = brief(row[h], "place"); return !v || isMoney(v) || (priced.has(h) && /^[\d,.]+$/.test(v)) ? [] : [placeName(normalizeHeader(h), v)]; }))].join(", ");
    if (sku) card.sku = sku.slice(0, 60);
    if (place) card.place = place.slice(0, 60);
    const skip = options.refine?.(card, row);
    if (skip) return problems.add(at, "", ` skipped: ${name} ${skip}`);

    if (card.market_cents === null) {
      const unread = all("market").find((v) => /[1-9]/.test(v));
      if (unread) doubt("market", unread, "without a value");
      if (unread) problems.add(at, "have a value we could not read, so those cards have no market value", `: could not read the value "${unread.slice(0, 40)}" for ${name}, so it has no market value`, undefined, unread);
    }

    if (doubts.length) card.doubt = doubts.join(" ");
    if (unsure) card.unsure = true;

    // Two rows can share a key (same card in two portfolios). Never lose one.
    const base = dedupeKey(card);
    if (!card.cert_number && yearBefore !== card.year) { const old = dedupeKey({ ...card, year: yearBefore }); if (old !== base) card.old_key = old; }
    if (card.cert_number) card.bare_key = dedupeKey(card, true);
    // None left of it. It says so once the others have their keys, which it must not take from them.
    if (!quantity) return void none.push(card);
    const said = () => `${card.name} ${`${card.grader} ${card.grade}`.trim() || card.condition}`.trim();
    const n = (copies.get(base) ?? 0) + 1;
    if (n > 1 && card.cert_number) {
      return problems.add(at, "have a cert that is in this file already. A cert is one slab, so each counts once", `: cert ${card.cert_number} (${said()}) is in this file already. It is one slab, so it counts once`, `${said()}, cert ${card.cert_number}`);
    }
    // The name is in it because a platform's id can stand for more than one card.
    const identity = identityOf(base, card);
    const other = seen.get(identity);
    if (other) {
      other.quantity += card.quantity;
      other.market_cents ??= card.market_cents;
      if (card.doubt && !((other.doubt ??= "").includes(card.doubt) || other.doubt.length > 200)) other.doubt = `${other.doubt} ${card.doubt}`.trim();
      if (!card.unsure) delete other.unsure;
      // Copies in two bins are one entry, and both bins are on it.
      if (card.place && card.place !== other.place) {
        const both = [...new Set([other.place, card.place].flatMap((p) => p?.split(", ") ?? []))].join(", ");
        if (both.length <= 60) other.place = both;
      }
      return problems.add(at, "match an earlier row, so their quantities were added together", `: ${name} matches an earlier row, quantities were added together`, said());
    }
    card.dedupe_key = n === 1 ? base : `${base}#${n}`;
    copies.set(base, n);
    seen.set(identity, card);
    cardRows.set(card, at);
    if (nobody) bare.push(card);
    cards.push(card);
  });

  const zero = none.flatMap((card) => {
    const base = dedupeKey(card), identity = identityOf(base, card), n = (copies.get(base) ?? 0) + 1;
    if (seen.has(identity) || (n > 1 && card.cert_number)) return [];
    copies.set(base, n); seen.set(identity, card);
    return [{ ...card, dedupe_key: n === 1 ? base : `${base}#${n}` }];
  });
  const warnings = problems.sentences();
  if (dividers.length) {
    const said = [...new Set(dividers.map((d) => d.text && `“${d.text}”`))].sort((a, b) => Number(!a) - Number(!b)).map((t) => t || "the headings again"), at = dividers.map((d) => d.at).sort((a, b) => a - b);
    warnings.push(`${dividers.length === 1 ? "One row is a heading" : `${count(dividers.length)} rows are headings or dividers`} and not saved as ${dividers.length === 1 ? "a card" : "cards"}: ${said.slice(0, CELLS).join(", ")}${said.length > CELLS ? ` and ${count(said.length - CELLS)} more` : ""} (${list(at)})`);
  }
  const lost = [...dates.values()].filter((d) => !d.now || !answers.dates).length;
  const fixable = [...dates.values()].filter((d) => d.now);
  if (lost) {
    const was = [...dates.values()].find((d) => !d.now || !answers.dates)!.was;
    warnings.unshift(`Excel turned ${lost === 1 ? "one card number into a date" : `${count(lost)} card numbers into dates`} (${was}). ${lost === 1 ? "That card comes" : "Those cards come"} in without a number.`);
  }
  let question: ImportResult["question"];
  const dateName = clean([...dates].find(([, d]) => d.now)?.[0][columns.name[0]]) || "One card";
  if (fixable.length) {
    question = {
      id: "dates", text: `${dateName}: is “${fixable[0].was}” the card number ${fixable[0].now}?`,
      detail: `Excel turned ${dates.size === 1 ? "this card number into a date" : `${count(dates.size)} card numbers into dates`}.${fixable.length < dates.size ? ` We can put back ${count(fixable.length)} of them.` : ""}`,
      options: [{ value: "fix", label: fixable.length === 1 ? "Yes, put it back" : `Yes, put back ${count(fixable.length)}` }, { value: "", label: "No, leave the numbers out" }],
    };
  } else if (bare.length) {
    question = {
      id: "grader", text: `Who graded these? The file only says “${bare[0].grade}”.`,
      detail: `${bare.length === 1 ? `${bare[0].name} has` : `${bare[0].name} and ${count(bare.length - 1)} more have`} a grade and no company.`,
      options: [...GRADED_BY.map((g) => ({ value: g, label: g })), { value: "", label: "Leave it open" }],
    };
  }
  const filled = headers.filter((h) => rows.some((r) => r[h] && clean(r[h]))), used = new Set([...Object.values(columns).flat().filter((h) => !priced.has(h)), ...(options.alsoRead ?? [])]);
  const unused = filled.filter((h) => !used.has(h) && !isCostHeader(h) && !isPriceHeader(h)), marks = (f: Field) => filled.filter((h) => columns[f]?.includes(h));
  return {
    cards, ...(zero.length ? { zero } : {}), warnings, flagged: problems.flagged + dividers.length + lost, ...(question ? { question } : {}),
    ...(unused.length ? { unused } : {}), ...(columns.sku || columns.place ? { marks: { sku: marks("sku"), place: marks("place").filter((h) => !priced.has(h)) } } : {}),
  };
}

const identityOf = (base: string, c: ImportedCard) => [base, c.intent, c.condition, ...[c.name, c.set_name, c.card_number].map(normalizeKeyPart)].join("|");

/** Adds up the weight of every signature header present, capped at 1. Keys are normalized headers. */
export function scoreHeaders(headers: string[], weights: Record<string, number>): number {
  const present = new Set(headers.map(normalizeHeader));
  return Math.min(1, Object.entries(weights).reduce((sum, [h, w]) => sum + (present.has(h) ? w : 0), 0));
}
