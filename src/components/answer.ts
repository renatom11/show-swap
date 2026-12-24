/**
 * What our own server answered, or null. The Wi-Fi of a hall, or Cloudflare on a busy day, answers with a page of its own, with status 200 as
 * well as 403 or 511. Whoever keeps taps until they are sent asks here: without an answer of ours, the tap waits.
 * `keys`: an answer that is not an error has one of these.
 */
export async function ourAnswer<T extends object>(res: Response, ...keys: (keyof T & string)[]): Promise<T | null> {
  const told: unknown = await res.json().catch(() => null);
  if (!told || typeof told !== "object" || Array.isArray(told)) return null;
  return "error" in told ? (typeof told.error === "string" && told.error ? (told as T) : null) : keys.some((k) => k in told) ? (told as T) : null;
}
