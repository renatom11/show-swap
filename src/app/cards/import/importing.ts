// Shared by the two import route handlers. Route handlers, not server actions, because a collection export can be
// larger than the 1 MB server action body limit, and that limit can only be raised app-wide in next.config.ts.
import { getCurrentUser } from "@/lib/auth";
import { SOURCES, ValidationError } from "@/lib/data";
import { IMPORTERS, detectSource, importCsv, parseCsv, type Answers, type ImportResult } from "@/lib/importers";
import type { CardSource, User } from "@/lib/types";
import { oneOf } from "../_lib/options";

/** Largest CSV we accept, in characters. Tens of thousands of cards; a real collection export is far smaller. */
export const MAX_CSV_CHARS = 2_000_000;
/** Largest request body we read. The CSV travels inside JSON, where quotes and line breaks take two bytes each. */
const MAX_BODY_BYTES = MAX_CSV_CHARS * 2 + 65_536;
const TOO_BIG = "That file is too big (over 2 MB). Split it into smaller files and import them one at a time.";
const BROKEN = "The upload did not arrive in one piece. Try again.";

/**
 * Reads the body as text, stopping as soon as it passes `limit` bytes. Content-Length is not trusted: a chunked request
 * has none. Returns null when the body is too big.
 */
async function readCapped(request: Request, limit: number): Promise<string | null> {
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) { all.set(c, at); at += c.byteLength; }
  return new TextDecoder().decode(all);
}

export function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export function importerLabel(source: CardSource): string {
  return IMPORTERS.find((i) => i.source === source)?.label ?? "Any spreadsheet";
}

export interface ImportRequest {
  user: User;
  body: Record<string, unknown>;
  csv: string;
  /** undefined = auto-detect */
  source: CardSource | undefined;
  /** What the vendor said to the question about the file. */
  answers: Answers;
}

/** Signed-in user + same-origin + a JSON body with `csv`. Returns a Response when the request must be refused. */
export async function readImportRequest(request: Request): Promise<ImportRequest | Response> {
  // The session cookie is SameSite=Lax, so other sites cannot send it with a POST. This is a second lock.
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (origin) {
    let originHost = "";
    try { originHost = new URL(origin).host; } catch { /* malformed: refused below */ }
    if (!host || originHost !== host) return json({ error: "This request came from another site." }, 403);
  }
  const user = await getCurrentUser();
  if (!user) return json({ error: "You are signed out. Sign in again, then upload the file once more." }, 401);

  // A quick no for honest clients; the real cap is enforced while reading.
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) return json({ error: TOO_BIG }, 413);
  let body: unknown;
  try {
    const raw = await readCapped(request, MAX_BODY_BYTES);
    if (raw === null) return json({ error: TOO_BIG }, 413);
    body = JSON.parse(raw);
  } catch {
    return json({ error: BROKEN }, 400);
  }
  if (!body || typeof body !== "object") return json({ error: BROKEN }, 400);
  const b = body as Record<string, unknown>;
  const csv = typeof b.csv === "string" ? b.csv : "";
  if (!csv.trim()) return json({ error: "That file is empty. Choose the CSV your app exported, or paste its text." }, 400);
  if (csv.length > MAX_CSV_CHARS) return json({ error: TOO_BIG }, 413);
  const wanted = oneOf(b.source, SOURCES);
  const said = b.answers && typeof b.answers === "object" ? (b.answers as Record<string, unknown>) : {};
  const answers: Answers = {};
  for (const id of ["name", "dates", "grader", "same"] as const) if (typeof said[id] === "string") answers[id] = said[id].slice(0, 10);
  return { user, body: b, csv, source: wanted && wanted !== "manual" ? wanted : undefined, answers };
}


const UNREADABLE = "We could not read that file. Make sure it is a CSV, not an Excel or Numbers file.";

/** A message for anything the importer throws. Its own limit errors (too many rows or columns) are written for the vendor. */
function importFailure(e: unknown): Response {
  if (e instanceof ValidationError || (e instanceof Error && e.name !== "Error" && /import|csv|limit/i.test(e.name) && e.message.length < 300)) {
    return json({ error: e.message }, 400);
  }
  console.error(e);
  return json({ error: UNREADABLE }, 400);
}

/** Parse only. Nothing is written. Never throws: a file the importer refuses comes back as a 400 with a message. */
export function parse(csv: string, source: CardSource | undefined, answers: Answers): ImportResult | Response {
  try {
    return importCsv(csv, source, answers);
  } catch (e) {
    return importFailure(e);
  }
}

/** The app whose export these headings look like, or null when the file cannot be read that far. */
export function detectedSource(csv: string): CardSource | null {
  try {
    return detectSource(parseCsv(csv).headers);
  } catch {
    return null;
  }
}
