/**
 * Reads the body as text, stopping as soon as it passes `limit` bytes. Content-Length is not trusted: a chunked request
 * has none. Returns null when the body is too big.
 */
export async function readCapped(request: Request, limit: number): Promise<string | null> {
  const all = await readBytes(request, limit);
  return all && new TextDecoder().decode(all);
}
/** What JSON.parse makes of it, {} when that is not an object. Null: too big. */
export async function readJson(request: Request, limit: number): Promise<Record<string, unknown> | null> {
  const sent = await readCapped(request, limit).catch(() => "");
  if (sent === null) return null;
  try {
    const b: unknown = JSON.parse(sent);
    return b && typeof b === "object" ? (b as Record<string, unknown>) : {};
  } catch { return {}; }
}
export const TOO_MUCH = { error: "That was too much at once" };
/** The same for a picture. */
export async function readBytes(request: Request, limit: number): Promise<Uint8Array | null> {
  if (!request.body) return new Uint8Array();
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
  return all;
}
