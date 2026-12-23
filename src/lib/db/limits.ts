// Limits of the SQLite inside a Cloudflare Durable Object that local SQLite does not have. Only tests use this: every test
// database checks each statement against them, so a query that would fail on Cloudflare fails here first.
const MAX_BOUND = 100;
const MAX_LIKE = 50;
const MAX_COMPOUND = 5; // SELECTs joined by UNION, EXCEPT or INTERSECT. Counted over the whole statement, which is stricter.

export function checkDurableLimits(query: string, bindings: readonly unknown[]): void {
  const named = bindings.length === 1 && bindings[0] !== null && typeof bindings[0] === "object";
  const values = named ? Object.values(bindings[0] as object) : bindings;
  const count = named ? (query.match(/@[a-z_]+/gi)?.length ?? 0) : values.length;
  if (count > MAX_BOUND) throw new Error("too many SQL variables");
  if (/\bBEGIN\b|journal_mode/i.test(query)) throw new Error("not authorized");
  if (/\b(LIKE|GLOB)\b/i.test(query) && values.some((v) => typeof v === "string" && v.length > MAX_LIKE)) throw new Error("LIKE or GLOB pattern too complex");
  if ((query.match(/\b(UNION|EXCEPT|INTERSECT)\b/gi)?.length ?? 0) >= MAX_COMPOUND) throw new Error("too many terms in compound SELECT");
}
