// Shared by the two import route handlers. Route handlers, not server actions, because a collection export can be
// larger than the 1 MB server action body limit, and that limit can only be raised app-wide in next.config.ts.
import { getCurrentUser } from "@/lib/auth";
import { SOURCES, listMyCards } from "@/lib/data";
import { IMPORTERS, importCsv, type ImportResult } from "@/lib/importers";
import type { CardSource, User } from "@/lib/types";
import { oneOf } from "../_lib/options";

/** Largest CSV we accept, in characters. About 40,000 cards. */
export const MAX_CSV_CHARS = 8_000_000;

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

  if (Number(request.headers.get("content-length") ?? 0) > MAX_CSV_CHARS * 4) {
    return json({ error: "That file is too big. Split it into smaller files and import them one at a time." }, 413);
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: "The upload did not arrive in one piece. Try again." }, 400);
  }
  if (!body || typeof body !== "object") return json({ error: "The upload did not arrive in one piece. Try again." }, 400);
  const b = body as Record<string, unknown>;
  const csv = typeof b.csv === "string" ? b.csv : "";
  if (!csv.trim()) return json({ error: "That file is empty. Choose the CSV your app exported, or paste its text." }, 400);
  if (csv.length > MAX_CSV_CHARS) {
    return json({ error: "That file is too big. Split it into smaller files and import them one at a time." }, 413);
  }
  const wanted = oneOf(b.source, SOURCES);
  return { user, body: b, csv, source: wanted && wanted !== "manual" ? wanted : undefined };
}

/** Parse only. Nothing is written. */
export function parse(csv: string, source: CardSource | undefined): ImportResult | Response {
  try {
    return importCsv(csv, source);
  } catch (e) {
    console.error(e);
    return json({ error: "We could not read that file. Make sure it is a CSV, not an Excel or Numbers file." }, 400);
  }
}

/** Dedupe keys the user already has for a source: tells the preview which rows are new. */
export function existingKeys(userId: number, source: CardSource): Set<string> {
  const keys = new Set<string>();
  for (let offset = 0; ; offset += 2000) {
    const rows = listMyCards(userId, { source, limit: 2000, offset });
    for (const r of rows) keys.add(r.dedupe_key);
    if (rows.length < 2000) break;
  }
  return keys;
}
