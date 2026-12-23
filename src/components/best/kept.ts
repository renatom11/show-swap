// What this phone keeps of the copies somebody has held: their remarks (localStorage) and their photos (IndexedDB, and only there: no code
// sends one anywhere). Both belong to one account, or to 0 while nobody is signed in, and go two weeks after they were last touched, at
// sign-out, or when somebody else signs in. What was noted before signing in moves to the account that signs in.
import { cleanLooks, mergeLooks, type Looks } from "@/lib/best/look";

const PREFIX = "showswap:copies:";
const HAS_PHOTOS = "showswap:copy-photos";
const KEEP_MS = 14 * 86_400_000;

export interface Kept { looks: Looks; /** Not yet with the server. */ unsent: number[]; until: number }
const keyFor = (who: number, slug: string) => `${PREFIX}${who}:${slug}`;

export function readKept(who: number, slug: string): Kept {
  try {
    const k = JSON.parse(localStorage.getItem(keyFor(who, slug)) ?? "null") as Kept | null;
    if (k && k.until > Date.now()) {
      const looks = cleanLooks(k.looks, Date.now());
      return { looks, unsent: Array.isArray(k.unsent) ? k.unsent.filter((id) => looks[id]) : [], until: k.until };
    }
  } catch {}
  return { looks: {}, unsent: [], until: 0 };
}
/** False: the phone keeps nothing (a private window, or no room). */
export function writeKept(who: number, slug: string, k: Omit<Kept, "until">): boolean {
  try {
    localStorage.setItem(keyFor(who, slug), JSON.stringify({ ...k, until: Date.now() + KEEP_MS }));
    return true;
  } catch {
    return false;
  }
}

// ---- Photos ----

export type PhotoSide = "front" | "back";
interface Photo { key: string; who: number; slug: string; id: number; side: PhotoSide; blob: Blob; until: number }
const photoKey = (who: number, slug: string, id: number, side: PhotoSide) => `${who}:${slug}:${id}:${side}`;
const done = <T>(r: IDBRequest<T>) => new Promise<T>((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
async function store<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => Promise<T>): Promise<T> {
  const open = indexedDB.open("showswap-copies", 1);
  open.onupgradeneeded = () => open.result.createObjectStore("photos", { keyPath: "key" });
  const db = await done(open);
  try {
    const t = db.transaction("photos", mode);
    const end = new Promise<void>((ok, no) => { t.oncomplete = () => ok(); t.onabort = t.onerror = () => no(t.error); });
    const out = await work(t.objectStore("photos"));
    await end;
    return out;
  } finally {
    db.close();
  }
}
export async function savePhoto(who: number, slug: string, id: number, side: PhotoSide, blob: Blob): Promise<void> {
  localStorage.setItem(HAS_PHOTOS, "1");
  await store("readwrite", (s) => done(s.put({ key: photoKey(who, slug, id, side), who, slug, id, side, blob, until: Date.now() + KEEP_MS } satisfies Photo)));
}
export async function readPhoto(who: number, slug: string, id: number, side: PhotoSide): Promise<Blob | null> {
  try {
    if (!localStorage.getItem(HAS_PHOTOS)) return null;
    return (await store("readonly", (s) => done(s.get(photoKey(who, slug, id, side)) as IDBRequest<Photo | undefined>)))?.blob ?? null;
  } catch {
    return null;
  }
}
export async function dropPhoto(who: number, slug: string, id: number, side?: PhotoSide): Promise<void> {
  try {
    if (localStorage.getItem(HAS_PHOTOS)) await store("readwrite", (s) => Promise.all((side ? [side] : ["front", "back"] as const).map((x) => done(s.delete(photoKey(who, slug, id, x))))));
  } catch {}
}

/** Leaves only what belongs to `who` (null: nobody is signed in). Runs on every page, so it does nothing when there is nothing. */
export async function dropCopiesOfOthers(who: number | null): Promise<void> {
  try {
    for (const key of Object.keys(localStorage)) {
      const m = key.startsWith(PREFIX) ? /^(\d+):(.+)$/.exec(key.slice(PREFIX.length)) : null;
      if (!m) continue;
      const owner = Number(m[1]), slug = m[2], k = readKept(owner, slug);
      if (owner === 0 && who !== null && k.until) {
        const have = readKept(who, slug);
        writeKept(who, slug, { looks: mergeLooks(have.looks, k.looks), unsent: [...new Set([...have.unsent, ...Object.keys(k.looks).map(Number)])] });
        moved.dispatchEvent(new Event("moved"));
      }
      if (!k.until || owner !== (who ?? 0)) localStorage.removeItem(key);
    }
    if (!localStorage.getItem(HAS_PHOTOS)) return;
    await store("readwrite", async (s) => {
      const all = await done(s.getAll() as IDBRequest<Photo[]>);
      let left = 0;
      for (const p of all) {
        const mine = p.until > Date.now() && (p.who === (who ?? 0) || p.who === 0);
        if (mine && p.who === (who ?? 0)) { left++; continue; }
        s.delete(p.key);
        if (mine) { left++; s.put({ ...p, who: who!, key: photoKey(who!, p.slug, p.id, p.side) }); }
      }
      if (!left) localStorage.removeItem(HAS_PHOTOS);
    });
  } catch {
    // Storage is blocked: then nothing was kept either.
  }
}
export const moved = new EventTarget();
