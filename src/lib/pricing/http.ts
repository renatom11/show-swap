// The one door to the network for market prices. Everything outbound goes through requestJson, so tests can
// replace it, limits are per host, and a host that is down is left alone instead of being asked 500 times.

/** Every host this module may call. requestJson refuses any other. */
export const OUTBOUND_HOSTS = ["api.tcgdex.net", "tcgcsv.com", "api.ebay.com"] as const;
type Host = (typeof OUTBOUND_HOSTS)[number];

interface HostPolicy {
  /** Smallest gap between two request starts. */
  gapMs: number;
  /** Requests per rolling 24 hours, kept under the documented (or usual) limit. */
  perDay: number;
}
const POLICY: Record<Host, HostPolicy> = {
  "api.tcgdex.net": { gapMs: 100, perDay: 20_000 }, // no published limit; this is our own courtesy limit
  "tcgcsv.com": { gapMs: 150, perDay: 2_000 }, // documented: pause 100 ms, over 10,000 a day may be banned
  "api.ebay.com": { gapMs: 100, perDay: 4_500 }, // default Browse API allowance is 5,000 a day
};

const USER_AGENT = "ShowSwap/0.1";
const TIMEOUT_MS = 10_000;
const DAY_MS = 24 * 3600_000;
/** This many failures in a row and the host is skipped for a while. */
const BREAK_AFTER = 5;
const BREAK_MS = 5 * 60_000;

export type Fetcher = (url: string, init: RequestInit) => Promise<Response>;

interface HostState { nextAt: number; dayStart: number; count: number; failures: number; closedUntil: number }
let hosts = new Map<Host, HostState>();
let fetcher: Fetcher | null = null;
let timeoutMs = TIMEOUT_MS;

/** Replace the network (tests, or a custom agent) and reset all limits. Null restores the real one. */
export function setPricingFetch(fn: Fetcher | null, opts: { timeoutMs?: number } = {}): void {
  fetcher = fn;
  timeoutMs = opts.timeoutMs ?? TIMEOUT_MS;
  hosts = new Map();
}

export class HttpError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "HttpError";
  }
}

/** The host was left alone, so nothing was learned about the card. */
export class NotAskedError extends HttpError {}

function stateOf(host: Host): HostState {
  let s = hosts.get(host);
  if (!s) hosts.set(host, (s = { nextAt: 0, dayStart: 0, count: 0, failures: 0, closedUntil: 0 }));
  return s;
}

/** Wait for this host's turn. Throws when the host is resting or today's allowance is used up. */
async function takeTurn(host: Host): Promise<HostState> {
  const s = stateOf(host);
  const policy = POLICY[host];
  const check = () => {
    if (Date.now() < s.closedUntil) throw new NotAskedError(`${host} is resting after repeated failures`, 0);
  };
  check();
  const now = Date.now();
  if (now - s.dayStart >= DAY_MS) { s.dayStart = now; s.count = 0; }
  if (s.count >= policy.perDay) throw new NotAskedError(`${host} daily allowance used up`, 0);
  s.count += 1;
  if (fetcher) return s; // no pacing against a replaced network
  const at = Math.max(now, s.nextAt);
  s.nextAt = at + policy.gapMs;
  if (at > now) await new Promise((r) => setTimeout(r, at - now));
  check(); // it may have closed while this request queued
  return s;
}

export interface RequestOptions { method?: "GET" | "POST"; headers?: Record<string, string>; body?: string }

/** Parsed JSON, or null for 404 (which these APIs use for "no such card"). Anything else that is not 2xx throws. */
export async function requestJson<T>(url: string, opts: RequestOptions = {}): Promise<T | null> {
  const { protocol, host } = new URL(url);
  if (protocol !== "https:" || !(OUTBOUND_HOSTS as readonly string[]).includes(host)) {
    throw new HttpError(`refusing to call ${host}`, 0);
  }
  const state = await takeTurn(host as Host);
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  // Raced as well as aborted, so a fetch that ignores its signal still cannot hang a refresh.
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new HttpError(`${host} timed out after ${timeoutMs} ms`, 0));
      controller.abort();
    }, timeoutMs);
  });
  const run = async (): Promise<T | null> => {
    const res = await (fetcher ?? fetch)(url, {
      method: opts.method ?? "GET",
      headers: { "User-Agent": USER_AGENT, Accept: "application/json", ...opts.headers },
      body: opts.body,
      signal: controller.signal,
      cache: "no-store",
    });
    if (res.status === 404) return null;
    if (res.status === 429) {
      const wait = Number(res.headers.get("retry-after"));
      state.closedUntil = Date.now() + (Number.isFinite(wait) && wait > 0 ? Math.min(wait, 3600) : 60) * 1000;
    }
    if (!res.ok) throw new HttpError(`${host} answered ${res.status}`, res.status);
    return (await res.json()) as T;
  };
  const work = run();
  work.catch(() => {}); // if the timeout wins, the late rejection is already accounted for
  try {
    const out = await Promise.race([work, timeout]);
    state.failures = 0;
    return out;
  } catch (err) {
    state.failures += 1;
    if (state.failures >= BREAK_AFTER) {
      state.closedUntil = Math.max(state.closedUntil, Date.now() + BREAK_MS);
      state.failures = 0;
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/** Remember the result of `load` for `ttlMs`. Callers at the same time share one load; a failed load is forgotten. */
export function memo<T>(ttlMs: number, maxEntries = 100) {
  const entries = new Map<string, { at: number; value: Promise<T> }>();
  return {
    get(key: string, load: () => Promise<T>): Promise<T> {
      const hit = entries.get(key);
      if (hit && Date.now() - hit.at < ttlMs) return hit.value;
      const value = load();
      entries.delete(key);
      entries.set(key, { at: Date.now(), value });
      value.catch(() => { if (entries.get(key)?.value === value) entries.delete(key); });
      while (entries.size > maxEntries) entries.delete(entries.keys().next().value as string);
      return value;
    },
    clear: () => entries.clear(),
  };
}
