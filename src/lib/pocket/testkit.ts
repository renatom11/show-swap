// Test helper (not used by the app): as much of Cache Storage as src/lib/pocket and src/components/pocket use.
export type FakeCaches = CacheStorage & { dump(): Record<string, string[]> };

export function fakeCaches(origin: string): FakeCaches {
  const all = new Map<string, Map<string, Response>>();
  const key = (r: RequestInfo | URL) => {
    const url = new URL(typeof r === "string" ? r : r instanceof URL ? r.href : r.url, origin);
    return url.pathname + url.search;
  };
  const open = async (name: string) => {
    if (!all.has(name)) all.set(name, new Map());
    const store = all.get(name)!;
    return {
      match: async (r: RequestInfo) => store.get(key(r))?.clone(),
      put: async (r: RequestInfo, res: Response) => void store.set(key(r), res.clone()),
      delete: async (r: RequestInfo) => store.delete(key(r)),
      keys: async () => [...store.keys()].map((k) => ({ url: origin + k })),
    } as unknown as Cache;
  };
  return {
    open, has: async (name: string) => all.has(name), delete: async (name: string) => all.delete(name), keys: async () => [...all.keys()],
    dump: () => Object.fromEntries([...all].map(([name, s]) => [name, [...s.keys()].sort()])),
  } as unknown as FakeCaches;
}
