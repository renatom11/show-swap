// The file somebody chose, as text. Runs in the browser: the file itself never leaves the device. Loaded when a file is chosen, and
// nothing here is needed to read the text (index.ts), so the server has no use for it.

/** `notes`: what the vendor should know about how the file was read. */
export type ReadFile = { text: string; notes: string[]; error?: undefined } | { error: string };

export const MAX_FILE_BYTES = 2_000_000;
const TOO_BIG = "That file is too big (over 2 MB). Split it into smaller files and import them one at a time.";
const AS_CSV = "In Excel: File, Save As, choose CSV. In Google Sheets: File, Download, CSV. On an iPhone: open it in Numbers, tap Share, Export, CSV.";

/** The text of a CSV file, whoever wrote it: Excel's "Unicode text" is UTF-16, and its plain CSV is in the old alphabet of the computer. */
export function decode(bytes: Uint8Array): string {
  const as = (name: string, fatal = false) => new TextDecoder(name, { fatal }).decode(bytes);
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return as("utf-16le");
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return as("utf-16be");
  if (bytes.length > 3 && !bytes[1] && !bytes[3]) return as("utf-16le");
  if (bytes.length > 3 && !bytes[0] && !bytes[2]) return as("utf-16be");
  try { return as("utf-8", true); } catch { /* not UTF-8 */ }
  try { const japanese = as("shift_jis", true); if (/[\u3041-\u30ff]/.test(japanese)) return japanese; } catch { /* not Japanese */ }
  // é is 8E in Excel for Mac and E9 in Excel for Windows, where 8E is a letter that no card name has.
  return as(bytes.includes(0x8e) && !bytes.includes(0xe9) ? "macintosh" : "windows-1252");
}

const starts = (b: Uint8Array, ...head: number[]) => head.every((x, i) => b[i] === x);

export async function readFile(file: Blob): Promise<ReadFile> {
  if (file.size > MAX_FILE_BYTES) return { error: TOO_BIG };
  const b = new Uint8Array(await file.arrayBuffer());
  const box = String.fromCharCode(...b.slice(4, 8));
  if (starts(b, 0xff, 0xd8) || starts(b, 0x89, 0x50, 0x4e, 0x47) || starts(b, 0x47, 0x49, 0x46) || box === "ftyp" || starts(b, 0x52, 0x49, 0x46, 0x46)) {
    return { error: "That is a photo. We need the list itself: the CSV file that your app exports, or a spreadsheet." };
  }
  if (starts(b, 0x25, 0x50, 0x44, 0x46)) return { error: "That is a PDF, and we cannot read cards out of one. Export the list as CSV from the app or spreadsheet it was made in." };
  if (starts(b, 0xd0, 0xcf, 0x11, 0xe0)) return { error: `That is an old Excel file (.xls), which we cannot read. ${AS_CSV}` };
  if (starts(b, 0x50, 0x4b)) {
    try { return await readWorkbook(b); } catch { return { error: `We could not open that file. Save it as CSV. ${AS_CSV}` }; }
  }
  return { text: decode(b), notes: [] };
}

// ---- Excel workbooks: a zip with a few XML files. ----

const MAX_XML = 60_000_000;

async function unzip(b: Uint8Array): Promise<(name: string) => Promise<string | null>> {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let end = b.length - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error("not a zip");
  const files = new Map<string, { at: number; size: number; packed: boolean }>();
  for (let i = 0, p = v.getUint32(end + 16, true); i < v.getUint16(end + 10, true); i++) {
    const name = v.getUint16(p + 28, true);
    files.set(new TextDecoder().decode(b.subarray(p + 46, p + 46 + name)), { at: v.getUint32(p + 42, true), size: v.getUint32(p + 20, true), packed: v.getUint16(p + 10, true) === 8 });
    p += 46 + name + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  let total = 0;
  return async (name) => {
    const f = files.get(name);
    if (!f) return null;
    const from = f.at + 30 + v.getUint16(f.at + 26, true) + v.getUint16(f.at + 28, true);
    const raw = new Blob([b.slice(from, from + f.size)]).stream();
    const reader = (f.packed ? raw.pipeThrough(new DecompressionStream("deflate-raw")) : raw).getReader();
    const decoder = new TextDecoder();
    let text = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return text + decoder.decode();
      if ((total += value.length) > MAX_XML) throw new Error("too big"); // a small zip can hold any amount of text
      text += decoder.decode(value, { stream: true });
    }
  };
}

const plain = (xml: string) => xml.replace(/&(#x?[\da-f]+|\w+);/gi, (all, e: string) =>
  e[0] === "#" ? String.fromCodePoint(e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ({ amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" }[e] ?? all));
/** Every <name> in turn: what is in the tag, and what is between it and its end. One pass, also over a file that never closes any. */
function* parts(xml: string, name: string): Generator<[tag: string, inner: string]> {
  const open = new RegExp(`<(?:\\w+:)?${name}(?=[\\s/>])([^<>]*)>`, "g"), close = new RegExp(`</(?:\\w+:)?${name}>`, "g");
  for (let m; (m = open.exec(xml)); ) {
    if (m[1].endsWith("/")) { yield [m[1].slice(0, -1), ""]; continue; }
    close.lastIndex = open.lastIndex;
    const end = close.exec(xml);
    if (!end) return;
    yield [m[1], xml.slice(open.lastIndex, end.index)];
    open.lastIndex = close.lastIndex;
  }
}
/** All the text in a cell or an entry of the shared table, without the readings (rPh) that Japanese Excel keeps beside it. */
const textOf = (xml: string) => plain([...xml.split(/<\/(?:\w+:)?rPh>/).map((s, i, all) => (i < all.length - 1 ? s.replace(/<(?:\w+:)?rPh\b[^]*$/, "") : s)).join("").matchAll(/<(?:\w+:)?t(?:\s[^<>]*)?>([^<]*)<\/(?:\w+:)?t>/g)].map((m) => m[1]).join(""));
const attr = (tag: string, name: string) => plain(new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(tag)?.[1] ?? "");

async function readWorkbook(b: Uint8Array): Promise<ReadFile> {
  const open = await unzip(b);
  const book = await open("xl/workbook.xml");
  if (book === null) return { error: `That is not a file with a list of cards. If it is from Numbers, tap Share, Export, CSV there. ${AS_CSV}` };
  const links = new Map([...(await open("xl/_rels/workbook.xml.rels") ?? "").matchAll(/<(?:\w+:)?Relationship\s([^<>]*)>/g)].map((m) => [attr(m[1], "Id"), attr(m[1], "Target")]));
  const shared = [...parts(await open("xl/sharedStrings.xml") ?? "", "si")].map(([, inner]) => textOf(inner));
  const styles = await open("xl/styles.xml") ?? "";
  const formats = new Map([...styles.matchAll(/<(?:\w+:)?numFmt\s([^<>]*)>/g)].map((m) => [Number(attr(m[1], "numFmtId")), attr(m[1], "formatCode")]));
  /** How a cell style shows a day: "4-Feb", "Jan-64" or in full. "" when it is not for days. */
  const dayStyle = [...(parts(styles, "cellXfs").next().value?.[1] ?? "").matchAll(/<(?:\w+:)?xf\s([^<>]*)>/g)].map((m) => {
    const id = Number(attr(m[1], "numFmtId"));
    const code = (formats.get(id) ?? "").slice(0, 200).replace(/"[^"]*"|\[[^\]]*\]|\\./g, "");
    return id === 16 || /^d+\W*m+$|^m+\W*d+$/i.test(code) ? "day" : id === 17 || /^m+\W*y+$/i.test(code) ? "month" : (id >= 14 && id <= 15) || id === 22 || /[dy]/i.test(code) ? "full" : "";
  });
  const zero = /date1904="(1|true)"/.test(book) ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30);
  const day = (value: number, style: string) => {
    const [, d, m, y] = /^\w+, (\d+) (\w+) (\d+)/.exec(new Date(zero + Math.floor(value) * 864e5).toUTCString())!;
    return style === "day" ? `${Number(d)}-${m}` : style === "month" ? `${m}-${y.slice(2)}` : new Date(zero + Math.floor(value) * 864e5).toISOString().slice(0, 10);
  };

  const rowsOf = (xml: string): string[][] => {
    const rows: string[][] = [];
    for (const [tag, body] of parts(xml, "row")) {
      const cells: string[] = [];
      for (const [at, inner] of parts(body, "c")) {
        const col = [.../^[A-Z]+/.exec(attr(at, "r"))?.[0] ?? ""].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
        const type = attr(at, "t"), value = plain(/<(?:\w+:)?v(?:\s[^<>]*)?>([^<]*)</.exec(inner)?.[1] ?? "");
        const text = type === "s" ? shared[Number(value)] ?? "" : type === "inlineStr" ? textOf(inner) : type === "e" ? "" : type === "b" ? (value === "1" ? "yes" : "no")
          : type === "" || type === "n" ? (value && dayStyle[Number(attr(at, "s"))] ? day(Number(value), dayStyle[Number(attr(at, "s"))]) : value && String(Number(value))) : value;
        if (col < 0 || col < 1000) cells[col < 0 ? cells.length : col] = text;
      }
      const at = Number(attr(tag, "r"));
      if (at > rows.length + 1 && at < rows.length + 1000) while (rows.length < at - 1) rows.push([]);
      rows.push(Array.from(cells, (c) => c ?? ""));
    }
    return rows;
  };
  const csv = (rows: string[][]) => rows.map((r) => r.map((c) => (/[",\r\n]|^\s|\s$/.test(c) ? `"${c.replaceAll('"', '""')}"` : c)).join(",")).join("\n");

  const { looksLikeCards } = await import("./index");
  const sheets: { name: string; rows: string[][] }[] = [];
  for (const [, tag] of book.matchAll(/<(?:\w+:)?sheet\s([^<>]*)>/g)) {
    if (/hidden/i.test(attr(tag, "state"))) continue;
    const target = links.get(/(?:^|\s)\w+:id="([^"]*)"/.exec(tag)?.[1] ?? "") ?? "";
    const rows = rowsOf(await open(target.startsWith("/") ? target.slice(1) : `xl/${target}`) ?? "");
    if (rows.some((r) => r.some(Boolean))) sheets.push({ name: attr(tag, "name"), rows });
  }
  if (!sheets.length) return { error: "That spreadsheet is empty." };
  // The first sheet that has cards in it. A sheet called "Sold" would bring back what is gone, so the others are only named.
  const sheet = sheets.find((s) => looksLikeCards(s.rows)) ?? sheets[0];
  const others = sheets.filter((s) => s !== sheet).map((s) => `“${s.name}”`);
  return {
    text: csv(sheet.rows),
    notes: others.length ? [`We read the sheet “${sheet.name}”. ${others.slice(0, 3).join(", ")}${others.length > 3 ? ` and ${others.length - 3} more` : ""} ${others.length === 1 ? "is" : "are"} not in this import. Cards there? Save that sheet as a file of its own.`] : [],
  };
}
